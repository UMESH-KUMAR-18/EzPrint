"""Email OTP, password, and Google OAuth authentication endpoints."""

from datetime import datetime, timedelta, timezone
import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.auth import (
    codes_match,
    create_access_token,
    create_refresh_token,
    decode_token,
    generate_verification_code,
    hash_password,
    hash_verification_code,
    normalize_email,
    verify_password,
)
from app.core.config import settings
from app.core.db_setting import get_db
from app.core.deps import get_current_user
from app.models.user import AccountCode, EmailVerification, RefreshToken, User, utc_now
from app.schemas.auth import (
    AuthResponse,
    ChangeCodeRequest,
    ChangePasswordRequest,
    CredentialsRequest,
    EmailStatusRequest,
    EmailStatusResponse,
    ForgotPasswordRequest,
    GoogleAuthRequest,
    MessageResponse,
    RefreshRequest,
    RegisterRequest,
    ResetCodeRequest,
    ResetPasswordRequest,
    UserResponse,
    VerifyEmailRequest,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["Authentication"])
RESEND_COOLDOWN_SECONDS = 60
MAX_EMAILS_PER_HOUR = 5
MAX_VERIFICATION_ATTEMPTS = 5
MAX_PASSWORD_FAILURES = 5


def _as_utc(value: datetime) -> datetime:
    """Normalize database datetimes for consistent UTC comparisons."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _auth_response(db: Session, user: User) -> AuthResponse:
    refresh_token, refresh_record = create_refresh_token(user)
    db.add(refresh_record)
    db.commit()
    return AuthResponse(
        access_token=create_access_token(user),
        refresh_token=refresh_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        refresh_expires_in=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        user=UserResponse.from_user(user),
    )


def _email_html(title: str, intro: str, code: str | None = None, outro: str = "") -> str:
    """A small, branded, inline-styled email that renders well in Gmail and Outlook."""
    code_block = (
        '<div style="margin:24px 0;padding:18px 0;border-radius:14px;background:#EEF2FF;'
        'text-align:center;font-size:32px;font-weight:800;letter-spacing:10px;color:#1E1B4B">'
        f"{code}</div>"
        if code
        else ""
    )
    return (
        '<div style="background:#F4F6FB;padding:32px 16px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif">'
        '<div style="max-width:440px;margin:0 auto;background:#FFFFFF;border:1px solid #DCE3F5;border-radius:18px;padding:28px">'
        '<div style="font-size:20px;font-weight:800;color:#3730A3;margin-bottom:20px">EzPrint</div>'
        f'<div style="font-size:20px;font-weight:700;color:#1E1B4B;margin-bottom:8px">{title}</div>'
        f'<div style="font-size:15px;line-height:22px;color:#475569">{intro}</div>'
        f"{code_block}"
        f'<div style="font-size:13px;line-height:20px;color:#64748B">{outro}</div>'
        "</div></div>"
    )


def _send_email(email: str, subject: str, html: str, failure_detail: str) -> None:
    if not settings.RESEND_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email verification is not configured. Set RESEND_API_KEY on the backend.",
        )
    try:
        response = httpx.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {settings.RESEND_API_KEY}",
                "Content-Type": "application/json",
            },
            json={"from": settings.EMAIL_FROM, "to": [email], "subject": subject, "html": html},
            timeout=10,
        )
        response.raise_for_status()
    except httpx.HTTPError as exc:
        reason = exc.__class__.__name__
        if isinstance(exc, httpx.HTTPStatusError):
            try:
                reason = f"HTTP {exc.response.status_code}: {exc.response.json().get('message', '')}"
            except ValueError:
                reason = f"HTTP {exc.response.status_code}"
        logger.warning("Resend email delivery failed (%s).", reason)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=failure_detail) from exc


def _send_verification_email(email: str, code: str) -> None:
    _send_email(
        email,
        "Your EzPrint verification code",
        _email_html(
            "Verify your email",
            "Use this code to finish creating your EzPrint account:",
            code,
            f"This code expires in {settings.OTP_EXPIRE_MINUTES} minutes. If you didn't try to sign up, you can ignore this email.",
        ),
        "We couldn't send your verification email. Please try again.",
    )


@router.post(
    "/email-status",
    response_model=EmailStatusResponse,
    summary="Which sign-in step follows the email (identifier-first flow)",
)
def email_status(payload: EmailStatusRequest, db: Session = Depends(get_db)) -> EmailStatusResponse:
    # /register (409) and /login (Google-only message) already disclose whether an email is
    # registered; this only lets the app pick the right next screen without a failed attempt.
    email = normalize_email(payload.email)
    if "@" not in email:
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    user = db.scalar(select(User).where(User.email == email))
    return EmailStatusResponse(
        exists=user is not None,
        has_password=bool(user and user.password_hash),
        has_google=bool(user and user.google_sub),
    )


@router.post(
    "/register",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Send a signup verification code",
)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> MessageResponse:
    email = normalize_email(payload.email)
    if "@" not in email:
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please sign in.",
        )

    now = utc_now()
    challenge = db.get(EmailVerification, email)
    if challenge:
        window_start = _as_utc(challenge.window_started_at)
        if now - window_start >= timedelta(hours=1):
            challenge.window_started_at = now
            challenge.send_count = 0
        if (now - _as_utc(challenge.last_sent_at)).total_seconds() < RESEND_COOLDOWN_SECONDS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Please wait a minute before requesting another code.",
            )
        if challenge.send_count >= MAX_EMAILS_PER_HOUR:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many codes requested. Try again in an hour.",
            )

    code = generate_verification_code()
    password_digest = hash_password(payload.password)
    if challenge:
        challenge.code_hash = hash_verification_code(email, code)
        challenge.password_hash = password_digest
        challenge.full_name = payload.full_name.strip() if payload.full_name else None
        challenge.expires_at = now + timedelta(minutes=settings.OTP_EXPIRE_MINUTES)
        challenge.last_sent_at = now
        challenge.send_count += 1
        challenge.attempts = 0
    else:
        challenge = EmailVerification(
            email=email,
            code_hash=hash_verification_code(email, code),
            password_hash=password_digest,
            full_name=payload.full_name.strip() if payload.full_name else None,
            expires_at=now + timedelta(minutes=settings.OTP_EXPIRE_MINUTES),
            window_started_at=now,
            last_sent_at=now,
            send_count=1,
            attempts=0,
        )
        db.add(challenge)

    _send_verification_email(email, code)
    db.commit()
    return MessageResponse(
        message="Verification code sent.",
        expires_in=settings.OTP_EXPIRE_MINUTES * 60,
    )


@router.post("/verify-email", response_model=AuthResponse, summary="Verify signup email")
def verify_email(
    payload: VerifyEmailRequest, db: Session = Depends(get_db)
) -> AuthResponse:
    email = normalize_email(payload.email)
    challenge = db.get(EmailVerification, email)
    now = utc_now()
    if not challenge or _as_utc(challenge.expires_at) <= now:
        if challenge:
            db.delete(challenge)
            db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That code has expired. Request a new one to continue.",
        )
    if challenge.attempts >= MAX_VERIFICATION_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect codes. Request a new verification code.",
        )
    if not codes_match(email, payload.code, challenge.code_hash):
        challenge.attempts += 1
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That code doesn't match. Check it and try again.",
        )

    user = User(
        email=email,
        full_name=challenge.full_name,
        password_hash=challenge.password_hash,
    )
    db.add(user)
    db.delete(challenge)
    try:
        db.flush()
        result = _auth_response(db, user)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please sign in.",
        ) from exc
    return result


@router.post("/login", response_model=AuthResponse, summary="Sign in with email and password")
def login(payload: CredentialsRequest, db: Session = Depends(get_db)) -> AuthResponse:
    email = normalize_email(payload.email)
    user = db.scalar(select(User).where(User.email == email))
    if user and not user.password_hash and user.google_sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="This email signs in with Google. Tap “Continue with Google”.",
        )
    if not user or not user.password_hash or not verify_password(
        payload.password, user.password_hash
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email or password is incorrect.",
        )
    return _auth_response(db, user)


@router.post("/google", response_model=AuthResponse, summary="Sign in with Google")
def google_login(
    payload: GoogleAuthRequest, db: Session = Depends(get_db)
) -> AuthResponse:
    client_ids = {
        client_id
        for client_id in (
            settings.GOOGLE_WEB_CLIENT_ID,
            settings.GOOGLE_ANDROID_CLIENT_ID,
            settings.GOOGLE_IOS_CLIENT_ID,
        )
        if client_id
    }
    if not client_ids:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google sign-in is not configured on the backend.",
        )
    try:
        claims = id_token.verify_oauth2_token(payload.id_token, GoogleRequest())
    except (ValueError, GoogleAuthError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google couldn't verify your sign-in. Please try again.",
        ) from exc

    audience = claims.get("aud")
    audiences = set(audience) if isinstance(audience, list) else {audience}
    email = normalize_email(str(claims.get("email", "")))
    google_sub = claims.get("sub")
    if (
        not client_ids.intersection(audiences)
        or claims.get("email_verified") is not True
        or "@" not in email
        or not isinstance(google_sub, str)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="This Google account could not be verified for EzPrint.",
        )

    user = db.scalar(select(User).where(User.email == email))
    linked_user = db.scalar(select(User).where(User.google_sub == google_sub))
    if user and linked_user and user.id != linked_user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This Google account is linked to a different email.",
        )
    if not user:
        user = User(
            email=email,
            full_name=claims.get("name") if isinstance(claims.get("name"), str) else None,
            google_sub=google_sub,
        )
        db.add(user)
    else:
        user.google_sub = google_sub
        if not user.full_name and isinstance(claims.get("name"), str):
            user.full_name = claims["name"]
    try:
        db.flush()
        return _auth_response(db, user)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This Google account could not be linked. Please contact support.",
        ) from exc


@router.post("/refresh", response_model=AuthResponse, summary="Rotate a refresh token")
def refresh(payload: RefreshRequest, db: Session = Depends(get_db)) -> AuthResponse:
    claims = decode_token(payload.refresh_token)
    if not claims or claims.get("type") != "refresh":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token.")
    token_id = claims.get("jti")
    user_id = claims.get("sub")
    if not isinstance(token_id, str) or not isinstance(user_id, str):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token.")
    record = db.get(RefreshToken, token_id)
    user = db.get(User, int(user_id)) if user_id.isdigit() else None
    if (
        not record
        or record.revoked_at
        or _as_utc(record.expires_at) <= utc_now()
        or not user
        or str(record.user_id) != user_id
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired.")
    record.revoked_at = utc_now()
    return _auth_response(db, user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Revoke a refresh token")
def logout(payload: RefreshRequest, db: Session = Depends(get_db)) -> None:
    claims = decode_token(payload.refresh_token)
    token_id = claims.get("jti") if claims and claims.get("type") == "refresh" else None
    if isinstance(token_id, str):
        record = db.get(RefreshToken, token_id)
        if record and not record.revoked_at:
            record.revoked_at = utc_now()
            db.commit()


# ------------------------------------------------------------------ password reset & change
# Codes for existing accounts live in ``account_codes`` (one row per email + purpose) with the
# same limits as signup: 60 s resend cooldown, 5 emails an hour, 5 wrong guesses per code.

PURPOSE_RESET = "reset"
PURPOSE_CHANGE = "change"


def _code_key(email: str, purpose: str) -> str:
    # A reset code can never be replayed as a change code (or as a signup code).
    return f"{purpose}:{email}"


def _account_code_row(db: Session, email: str, purpose: str) -> AccountCode:
    """The (email, purpose) row with its hourly window rolled over when due."""
    now = utc_now()
    row = db.get(AccountCode, (email, purpose))
    if not row:
        row = AccountCode(email=email, purpose=purpose, window_started_at=now, send_count=0, attempts=0, failures=0)
        db.add(row)
    elif now - _as_utc(row.window_started_at) >= timedelta(hours=1):
        row.window_started_at = now
        row.send_count = 0
        row.failures = 0
    return row


def _issue_account_code(row: AccountCode) -> str:
    now = utc_now()
    if row.last_sent_at and (now - _as_utc(row.last_sent_at)).total_seconds() < RESEND_COOLDOWN_SECONDS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Please wait a minute before requesting another code.",
        )
    if row.send_count >= MAX_EMAILS_PER_HOUR:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many codes requested. Try again in an hour.",
        )
    code = generate_verification_code()
    row.code_hash = hash_verification_code(_code_key(row.email, row.purpose), code)
    row.expires_at = now + timedelta(minutes=settings.OTP_EXPIRE_MINUTES)
    row.last_sent_at = now
    row.send_count += 1
    row.attempts = 0
    return code


def _check_account_code(db: Session, email: str, purpose: str, code: str) -> AccountCode:
    row = db.get(AccountCode, (email, purpose))
    if not row or not row.code_hash or not row.expires_at or _as_utc(row.expires_at) <= utc_now():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That code has expired. Request a new one to continue.",
        )
    if row.attempts >= MAX_VERIFICATION_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect codes. Request a new code.",
        )
    if not codes_match(_code_key(email, purpose), code, row.code_hash):
        row.attempts += 1
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That code doesn't match. Check it and try again.",
        )
    return row


def _set_password(db: Session, user: User, new_password: str, row: AccountCode) -> AuthResponse:
    """Save the new password, sign every device out, and sign this one back in."""
    user.password_hash = hash_password(new_password)
    row.code_hash = None
    row.expires_at = None
    row.attempts = 0
    row.failures = 0
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=utc_now())
    )
    result = _auth_response(db, user)
    _notify_password_changed(user.email)
    return result


def _notify_password_changed(email: str) -> None:
    """Best-effort security notice; the password is already saved, so a failed email is only logged."""
    support = f" or contact us at {settings.SUPPORT_EMAIL}" if settings.SUPPORT_EMAIL else ""
    try:
        _send_email(
            email,
            "Your EzPrint password was changed",
            _email_html(
                "Your password was changed",
                "The password for your EzPrint account was just changed, and other devices were signed out.",
                None,
                f"If this wasn't you, reset your password from the login screen right away{support}.",
            ),
            "notice",
        )
    except HTTPException:
        logger.info("Password-changed notice was not sent.")


def _code_sent() -> MessageResponse:
    return MessageResponse(message="Code sent.", expires_in=settings.OTP_EXPIRE_MINUTES * 60)


@router.post(
    "/password/forgot",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Email a code to reset a forgotten password",
)
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)) -> MessageResponse:
    # /email-status already says whether an email is registered, so a clear message here
    # costs no privacy and saves the user from waiting for an email that will never come.
    email = normalize_email(payload.email)
    user = db.scalar(select(User).where(User.email == email))
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="There's no EzPrint account with this email. Check it, or create an account.",
        )
    row = _account_code_row(db, email, PURPOSE_RESET)
    code = _issue_account_code(row)
    _send_email(
        email,
        "Reset your EzPrint password",
        _email_html(
            "Reset your password",
            "Use this code in the EzPrint app to choose a new password:",
            code,
            f"This code expires in {settings.OTP_EXPIRE_MINUTES} minutes. If you didn't ask to reset your password, you can ignore this email. Your password won't change.",
        ),
        "We couldn't send the reset email. Please try again.",
    )
    db.commit()
    return _code_sent()


@router.post("/password/verify-code", response_model=MessageResponse, summary="Check a reset code before choosing a new password")
def verify_reset_code(payload: ResetCodeRequest, db: Session = Depends(get_db)) -> MessageResponse:
    email = normalize_email(payload.email)
    row = _check_account_code(db, email, PURPOSE_RESET, payload.code)
    remaining = int((_as_utc(row.expires_at) - utc_now()).total_seconds()) if row.expires_at else 0
    return MessageResponse(message="Code verified.", expires_in=max(remaining, 0))


@router.post("/password/reset", response_model=AuthResponse, summary="Choose a new password with a reset code")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)) -> AuthResponse:
    email = normalize_email(payload.email)
    row = _check_account_code(db, email, PURPOSE_RESET, payload.code)
    user = db.scalar(select(User).where(User.email == email))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This account no longer exists.")
    return _set_password(db, user, payload.new_password, row)


def _check_current_password(db: Session, user: User, current_password: str | None) -> AccountCode:
    """Verify the current password (if the account has one), counting wrong guesses."""
    row = _account_code_row(db, user.email, PURPOSE_CHANGE)
    if not user.password_hash:
        return row  # Google-only account: setting a first password needs only the email code.
    if row.failures >= MAX_PASSWORD_FAILURES:
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many wrong passwords. Try again in an hour, or log out and use “Forgot password”.",
        )
    if not current_password or not verify_password(current_password, user.password_hash):
        row.failures += 1
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Your current password is incorrect.",
        )
    return row


@router.post(
    "/password/change-code",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Signed in: check the current password and email a confirmation code",
)
def password_change_code(
    payload: ChangeCodeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    row = _check_current_password(db, user, payload.current_password)
    code = _issue_account_code(row)
    action = "change your password" if user.password_hash else "set a password for your account"
    _send_email(
        user.email,
        "Confirm your EzPrint password change",
        _email_html(
            "Confirm it's you",
            f"Use this code in the EzPrint app to {action}:",
            code,
            f"This code expires in {settings.OTP_EXPIRE_MINUTES} minutes. If you didn't ask for this, someone may know your password. Change it from the login screen.",
        ),
        "We couldn't send the confirmation email. Please try again.",
    )
    db.commit()
    return _code_sent()


@router.post("/password/change", response_model=AuthResponse, summary="Signed in: change (or set) the password")
def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuthResponse:
    _check_current_password(db, user, payload.current_password)
    if user.password_hash and verify_password(payload.new_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Choose a new password that's different from your current one.",
        )
    row = _check_account_code(db, user.email, PURPOSE_CHANGE, payload.code)
    return _set_password(db, user, payload.new_password, row)
