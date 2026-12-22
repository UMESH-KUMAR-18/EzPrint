"""Pre-signed direct-to-storage uploads for customer PDFs and photos."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db_setting import get_db
from app.core.deps import get_optional_user
from app.core.storage import (
    ALLOWED_TYPES,
    build_storage_key,
    count_pdf_pages,
    local_path,
    presign_put,
    read_local_upload_token,
    stored_size,
)
from app.models.order import Upload
from app.models.user import User
from app.schemas.commerce import PresignRequest, PresignResponse, UploadOut

router = APIRouter(prefix="/uploads", tags=["Uploads"])


def api_base(request: Request) -> str:
    return f"{str(request.base_url).rstrip('/')}{settings.API_V1_PREFIX}"


def create_upload(
    db: Session,
    request: Request,
    *,
    kind: str,
    filename: str,
    content_type: str,
    size_bytes: int,
    user: User | None,
) -> PresignResponse:
    content_type = content_type.lower().strip()
    if content_type == "image/jpg":
        content_type = "image/jpeg"
    if content_type not in ALLOWED_TYPES[kind]:
        allowed = "PDF files" if kind == "document" else "JPG, PNG, HEIC or WebP images"
        raise HTTPException(status_code=415, detail=f"Only {allowed} are supported here.")
    if size_bytes > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(
            status_code=413, detail=f"Files must be smaller than {settings.MAX_UPLOAD_MB} MB."
        )
    upload_id = str(uuid.uuid4())
    upload = Upload(
        id=upload_id,
        user_id=user.id if user else None,
        kind=kind,
        filename=filename.strip()[:255] or "file",
        content_type=content_type,
        storage_key=build_storage_key(kind, upload_id, content_type),
        size_bytes=size_bytes,
        status="pending",
    )
    db.add(upload)
    db.commit()
    target = presign_put(upload_id, upload.storage_key, content_type, api_base(request))
    return PresignResponse(
        upload=UploadOut.model_validate(upload),
        upload_url=target["url"],
        method=target["method"],
        headers=target["headers"],
    )


def finalize_upload(db: Session, upload: Upload) -> Upload:
    size = stored_size(upload.storage_key)
    if size is None:
        raise HTTPException(status_code=409, detail="We didn't receive that file. Try again.")
    upload.size_bytes = size
    upload.status = "uploaded"
    if upload.kind == "document" and upload.page_count is None:
        upload.page_count = count_pdf_pages(upload.storage_key)
    db.commit()
    db.refresh(upload)
    return upload


@router.post("/presign", response_model=PresignResponse, summary="Get a pre-signed upload URL")
def presign(
    payload: PresignRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> PresignResponse:
    return create_upload(
        db,
        request,
        kind=payload.kind,
        filename=payload.filename,
        content_type=payload.content_type,
        size_bytes=payload.size_bytes,
        user=user,
    )


@router.put(
    "/local/{token}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Development-only stand-in for a cloud pre-signed PUT URL",
    include_in_schema=False,
)
async def local_put(token: str, request: Request, db: Session = Depends(get_db)) -> None:
    if settings.uses_cloud_storage:
        raise HTTPException(status_code=404, detail="Not found")
    upload_id = read_local_upload_token(token)
    upload = db.get(Upload, upload_id) if upload_id else None
    if not upload or upload.status != "pending":
        raise HTTPException(status_code=403, detail="This upload link has expired.")

    limit = min((upload.size_bytes or 0) + 1024 * 1024, settings.MAX_UPLOAD_MB * 1024 * 1024)
    path = local_path(upload.storage_key)
    path.parent.mkdir(parents=True, exist_ok=True)
    written = 0
    try:
        with path.open("wb") as handle:
            async for chunk in request.stream():  # streamed to disk, never buffered whole
                written += len(chunk)
                if written > limit:
                    raise HTTPException(status_code=413, detail="File is larger than declared.")
                handle.write(chunk)
    except HTTPException:
        path.unlink(missing_ok=True)
        raise
    if written == 0:
        path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="The file was empty.")
    finalize_upload(db, upload)


@router.post("/{upload_id}/complete", response_model=UploadOut, summary="Confirm an upload landed")
def complete(
    upload_id: str,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> UploadOut:
    upload = db.get(Upload, upload_id)
    if not upload or upload.kind == "banner":
        raise HTTPException(status_code=404, detail="Upload not found.")
    if upload.user_id is not None and (user is None or user.id != upload.user_id):
        raise HTTPException(status_code=403, detail="Upload not found.")
    if upload.status != "uploaded":
        finalize_upload(db, upload)
    return UploadOut.model_validate(upload)
