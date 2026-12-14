"""Password hashing, JWT creation, and email-verification helpers."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets
import uuid

from jose import JWTError, jwt
from pwdlib import PasswordHash

from app.core.config import settings
from app.models.user import RefreshToken, User

password_hash = PasswordHash.recommended()


def normalize_email(email: str) -> str:
    """Normalize email addresses before lookup or persistence."""
    return email.strip().lower()


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, hashed_password: str | None) -> bool:
    return bool(hashed_password) and password_hash.verify(password, hashed_password)


def hash_verification_code(email: str, code: str) -> str:
    message = f"{normalize_email(email)}:{code}".encode()
    return hmac.new(settings.JWT_SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()


def generate_verification_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def create_access_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "type": "access",
        "iat": now,
        "exp": now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_refresh_token(user: User) -> tuple[str, RefreshToken]:
    now = datetime.now(timezone.utc)
    token_id = str(uuid.uuid4())
    expires_at = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    payload = {
        "sub": str(user.id),
        "type": "refresh",
        "jti": token_id,
        "iat": now,
        "exp": expires_at,
    }
    token = jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return token, RefreshToken(jti=token_id, user_id=user.id, expires_at=expires_at)


def decode_token(token: str) -> dict[str, object] | None:
    try:
        return jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except JWTError:
        return None


def codes_match(email: str, supplied: str, expected_hash: str) -> bool:
    return hmac.compare_digest(hash_verification_code(email, supplied), expected_hash)
