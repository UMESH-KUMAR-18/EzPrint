"""Email OTP, password, and Google OAuth authentication endpoints."""

from datetime import datetime, timedelta, timezone
import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token
from sqlalchemy import select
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
from app.models.user import EmailVerification, RefreshToken, User, utc_now
from app.schemas.auth import (
    AuthResponse,
    CredentialsRequest,
    EmailStatusRequest,
    EmailStatusResponse,
    GoogleAuthRequest,
    MessageResponse,
    RefreshRequest,
    RegisterRequest,
    UserResponse,
    VerifyEmailRequest,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["Authentication"])
RESEND_COOLDOWN_SECONDS = 60
MAX_EMAILS_PER_HOUR = 5
MAX_VERIFICATION_ATTEMPTS = 5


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


def _send_verification_email(email: str, code: str) -> None:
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
            json={
                "from": settings.EMAIL_FROM,
                "to": [email],
                "subject": "Your EzPrint verification code",
                "html": (
                    "<p>Use this code to verify your EzPrint account:</p>"
                    f"<p style=\"font-size:28px;font-weight:bold;letter-spacing:8px\">{code}</p>"
                    f"<p>This code expires in {settings.OTP_EXPIRE_MINUTES} minutes.</p>"
                ),
            },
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
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="We couldn't send your verification email. Please try again.",
        ) from exc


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
