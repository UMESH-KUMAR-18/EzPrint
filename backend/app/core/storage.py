"""Direct-to-storage uploads via pre-signed URLs.

Production: an S3-compatible bucket (AWS S3, Cloudflare R2, DigitalOcean Spaces). The app PUTs
bytes straight to the bucket, so PDFs never pass through FastAPI memory.

Development (CLOUD_STORAGE_BUCKET empty): a local disk store under ``backend/media`` that mimics
the same pre-signed PUT contract. Bodies are streamed to disk in chunks, never buffered whole.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from functools import lru_cache
import logging
from pathlib import Path
import shutil
import tempfile

from jose import JWTError, jwt

from app.core.config import BACKEND_DIR, settings

logger = logging.getLogger(__name__)

MEDIA_DIR = BACKEND_DIR / "media"
PUBLIC_PREFIX = "public/"
PRESIGN_EXPIRY_SECONDS = 15 * 60

ALLOWED_TYPES: dict[str, set[str]] = {
    "document": {
        "application/pdf",
        # Converted to PDF on our server (see documents.py); refused when LibreOffice is missing.
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    },
    "image": {"image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"},
    "banner": {"image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml"},
}

EXTENSIONS = {
    "application/pdf": "pdf",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/heic": "heic",
    "image/heif": "heif",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/svg+xml": "svg",
}


def build_storage_key(kind: str, upload_id: str, content_type: str) -> str:
    ext = EXTENSIONS.get(content_type, "bin")
    if kind == "banner":
        return f"{PUBLIC_PREFIX}banners/{upload_id}.{ext}"
    folder = "docs" if kind == "document" else "photos"
    return f"private/{folder}/{upload_id}.{ext}"


def bucket_for(storage_key: str) -> str:
    """Public banners live in their own bucket so customer files never sit in a public one."""
    public_bucket = settings.CLOUD_STORAGE_PUBLIC_BUCKET.strip()
    if public_bucket and storage_key.startswith(PUBLIC_PREFIX):
        return public_bucket
    return settings.CLOUD_STORAGE_BUCKET


@lru_cache
def _s3_client():
    import boto3  # imported lazily so local development does not need credentials
    from botocore.config import Config

    return boto3.client(
        "s3",
        endpoint_url=settings.CLOUD_STORAGE_ENDPOINT or None,
        region_name=settings.CLOUD_STORAGE_REGION or None,
        aws_access_key_id=settings.CLOUD_STORAGE_ACCESS_KEY or None,
        aws_secret_access_key=settings.CLOUD_STORAGE_SECRET_KEY or None,
        # SigV4 is what R2 accepts; only send/verify checksums when an operation needs them, so
        # pre-signed PUTs from phones and browsers don't need extra checksum headers.
        config=Config(
            signature_version="s3v4",
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        ),
    )


def create_local_upload_token(upload_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "type": "upload",
        "uid": upload_id,
        "iat": now,
        "exp": now + timedelta(seconds=PRESIGN_EXPIRY_SECONDS),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def read_local_upload_token(token: str) -> str | None:
    try:
        claims = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except JWTError:
        return None
    if claims.get("type") != "upload" or not isinstance(claims.get("uid"), str):
        return None
    return claims["uid"]


def presign_put(upload_id: str, storage_key: str, content_type: str, api_base: str) -> dict:
    """Return the URL, method and headers the client must use to upload the bytes."""
    if settings.uses_cloud_storage:
        url = _s3_client().generate_presigned_url(
            "put_object",
            Params={
                "Bucket": bucket_for(storage_key),
                "Key": storage_key,
                "ContentType": content_type,
            },
            ExpiresIn=PRESIGN_EXPIRY_SECONDS,
        )
        return {"url": url, "method": "PUT", "headers": {"Content-Type": content_type}}
    token = create_local_upload_token(upload_id)
    return {
        "url": f"{api_base.rstrip('/')}/uploads/local/{token}",
        "method": "PUT",
        "headers": {"Content-Type": content_type},
    }


def local_path(storage_key: str) -> Path:
    path = (MEDIA_DIR / storage_key).resolve()
    if MEDIA_DIR.resolve() not in path.parents:
        raise ValueError("Invalid storage key")
    return path


def stored_size(storage_key: str) -> int | None:
    """Return the stored object's size in bytes, or None if it does not exist."""
    if settings.uses_cloud_storage:
        try:
            head = _s3_client().head_object(Bucket=bucket_for(storage_key), Key=storage_key)
            return int(head["ContentLength"])
        except Exception:  # noqa: BLE001 - botocore raises a family of client errors
            return None
    path = local_path(storage_key)
    return path.stat().st_size if path.exists() else None


def copy_to_file(storage_key: str, target: Path) -> None:
    """Copy a stored object to a file on this machine, streamed to disk."""
    if settings.uses_cloud_storage:
        with target.open("wb") as handle:
            _s3_client().download_fileobj(bucket_for(storage_key), storage_key, handle)
        return
    shutil.copyfile(local_path(storage_key), target)


def store_file(source: Path, storage_key: str, content_type: str) -> None:
    """Store a file the server made (e.g. a converted PDF) under a private key."""
    if settings.uses_cloud_storage:
        _s3_client().upload_file(
            str(source), bucket_for(storage_key), storage_key,
            ExtraArgs={"ContentType": content_type},
        )
        return
    path = local_path(storage_key)
    path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, path)


def count_pdf_pages(storage_key: str) -> int | None:
    """Best-effort page count so pricing never trusts a client-supplied number alone."""
    try:
        from pypdf import PdfReader
    except ImportError:  # pragma: no cover
        return None
    try:
        if settings.uses_cloud_storage:
            # Read from the open handle: re-opening a NamedTemporaryFile by name fails on Windows.
            with tempfile.TemporaryFile(suffix=".pdf") as handle:
                _s3_client().download_fileobj(bucket_for(storage_key), storage_key, handle)
                handle.seek(0)
                return len(PdfReader(handle, strict=False).pages)
        return len(PdfReader(str(local_path(storage_key)), strict=False).pages)
    except Exception as exc:  # noqa: BLE001 - malformed PDFs raise many error types
        logger.info("Could not count PDF pages for %s (%s)", storage_key, exc.__class__.__name__)
        return None


def public_url(storage_key_or_url: str, server_base: str) -> str:
    """Resolve a stored banner reference to an absolute URL the app can load."""
    value = storage_key_or_url.strip()
    if value.startswith(("http://", "https://", "data:")):
        return value
    if value.startswith("/"):
        return f"{server_base.rstrip('/')}{value}"
    if settings.uses_cloud_storage and settings.CLOUD_STORAGE_PUBLIC_URL:
        return f"{settings.CLOUD_STORAGE_PUBLIC_URL.rstrip('/')}/{value}"
    if value.startswith(PUBLIC_PREFIX):
        return f"{server_base.rstrip('/')}/media/{value[len(PUBLIC_PREFIX):]}"
    return f"{server_base.rstrip('/')}/{value}"


def presigned_download_url(storage_key: str) -> str | None:
    if not settings.uses_cloud_storage:
        return None
    return _s3_client().generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket_for(storage_key), "Key": storage_key},
        ExpiresIn=PRESIGN_EXPIRY_SECONDS,
    )


def delete_object(storage_key: str) -> bool:
    """Remove a stored file. Returns False (and logs) if storage refused, so callers can retry."""
    try:
        if settings.uses_cloud_storage:
            _s3_client().delete_object(Bucket=bucket_for(storage_key), Key=storage_key)
        else:
            path = local_path(storage_key)
            if path.exists():
                path.unlink()
        return True
    except Exception as exc:  # noqa: BLE001
        logger.warning("Could not delete %s (%s)", storage_key, exc.__class__.__name__)
        return False
