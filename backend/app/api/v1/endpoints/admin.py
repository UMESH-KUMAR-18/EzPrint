"""Operations admin API: banners, pin-code zones, orders, services and users."""

from datetime import datetime, timedelta, timezone
import re
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import FileResponse
from jose import JWTError, jwt
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.v1.endpoints.auth import _auth_response
from app.api.v1.endpoints.uploads import create_upload, finalize_upload
from app.core.auth import normalize_email, verify_password
from app.core.catalog import DEFINITIONS_BY_SLUG
from app.core.commerce import (
    ORDER_STATUSES,
    PAYMENT_STATUSES,
    mark_paid,
    order_items,
    purge_delivered_files,
    push_status,
    service_out,
)
from app.core.config import settings
from app.core.db_setting import get_db
from app.core.deps import is_admin_user, require_admin
from app.core.documents import WORD_TYPES, printable_key
from app.core.payments import close_checkout, lock_order, verify_payment
from app.core.storage import (
    PUBLIC_PREFIX,
    local_path,
    presigned_download_url,
    public_url,
)
from app.models.catalog import Banner, Service
from app.models.order import Address, Order, Upload
from app.models.payment import Payment
from app.models.pincode import ServiceablePinCode
from app.models.user import User, utc_now
from app.models.zone import ServiceZone
from app.core.zones import get_delivery_settings
from app.schemas.auth import AuthResponse, CredentialsRequest, UserResponse
from app.schemas.commerce import OrderOut, PresignResponse, ServiceOut

router = APIRouter(prefix="/admin", tags=["Admin"])
PIN_RE = re.compile(r"^[1-9][0-9]{5}$")


# ============================================================================ auth
@router.post("/login", response_model=AuthResponse, summary="Admin sign-in")
def admin_login(payload: CredentialsRequest, db: Session = Depends(get_db)) -> AuthResponse:
    email = normalize_email(payload.email)
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    if not is_admin_user(user):
        raise HTTPException(status_code=403, detail="This account doesn't have admin access.")
    if not user.is_admin:
        user.is_admin = True  # bootstrap from ADMIN_EMAILS
        db.flush()
    return _auth_response(db, user)


@router.get("/me", response_model=UserResponse)
def admin_me(admin: User = Depends(require_admin)) -> UserResponse:
    return UserResponse.from_user(admin)


# ============================================================================ stats
@router.get("/stats", summary="Dashboard KPIs")
def stats(_: User = Depends(require_admin), db: Session = Depends(get_db)) -> dict[str, Any]:
    now = utc_now()
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    by_status = dict(db.execute(select(Order.status, func.count()).group_by(Order.status)).all())
    revenue = db.scalar(
        select(func.coalesce(func.sum(Order.total_paise), 0)).where(Order.payment_status == "paid")
    )
    revenue_today = db.scalar(
        select(func.coalesce(func.sum(Order.total_paise), 0)).where(
            Order.payment_status == "paid", Order.created_at >= day_start
        )
    )
    late = 0
    for deadline, in db.execute(
        select(Order.sla_deadline).where(
            Order.status.in_(["confirmed", "printing", "out_for_delivery"]),
            Order.sla_deadline.is_not(None),
        )
    ):
        aware = deadline if deadline.tzinfo else deadline.replace(tzinfo=timezone.utc)
        if aware < now:
            late += 1
    return {
        "orders_total": sum(by_status.values()),
        "orders_today": db.scalar(select(func.count()).where(Order.created_at >= day_start)),
        "orders_by_status": {s: by_status.get(s, 0) for s in ORDER_STATUSES},
        "payments_to_verify": db.scalar(
            select(func.count()).where(Order.payment_status == "verifying")
        ),
        "revenue_paise": int(revenue or 0),
        "revenue_today_paise": int(revenue_today or 0),
        "sla_breaches": late,
        "active_pincodes": db.scalar(
            select(func.count()).where(ServiceablePinCode.is_active.is_(True))
        ),
        "total_pincodes": db.scalar(select(func.count()).select_from(ServiceablePinCode)),
        "active_zones": db.scalar(select(func.count()).where(ServiceZone.is_active.is_(True))),
        "total_zones": db.scalar(select(func.count()).select_from(ServiceZone)),
        "deliveries_paused": get_delivery_settings(db).paused,
        "active_banners": db.scalar(select(func.count()).where(Banner.is_active.is_(True))),
        "users_total": db.scalar(select(func.count()).select_from(User)),
    }


# ============================================================================ banners
class BannerIn(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    subtitle: str | None = Field(default=None, max_length=200)
    image_url: str = Field(min_length=1, max_length=1024)
    cta_label: str | None = Field(default=None, max_length=40)
    action_type: Literal["none", "service", "url"] = "none"
    action_value: str | None = Field(default=None, max_length=1024)
    pin_codes: list[str] = Field(default_factory=list)
    sort_order: int = 0
    is_active: bool = True
    starts_at: datetime | None = None
    ends_at: datetime | None = None

    @field_validator("pin_codes")
    @classmethod
    def _pins(cls, value: list[str]) -> list[str]:
        clean = sorted({p.strip() for p in value if p.strip()})
        bad = [p for p in clean if not PIN_RE.match(p)]
        if bad:
            raise ValueError(f"Invalid pin code(s): {', '.join(bad)}")
        return clean

    @field_validator("title", "subtitle", "cta_label", "action_value")
    @classmethod
    def _blank_to_none(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None


def _banner_dict(row: Banner, server_base: str) -> dict[str, Any]:
    return {
        "id": row.id,
        "title": row.title,
        "subtitle": row.subtitle,
        "image_url": row.image_url,
        "image_preview_url": public_url(row.image_url, server_base),
        "cta_label": row.cta_label,
        "action_type": row.action_type,
        "action_value": row.action_value,
        "pin_codes": row.pin_codes or [],
        "sort_order": row.sort_order,
        "is_active": row.is_active,
        "starts_at": row.starts_at,
        "ends_at": row.ends_at,
        "created_at": row.created_at,
    }


def _validate_banner_action(payload: BannerIn) -> None:
    if payload.action_type == "service" and payload.action_value not in DEFINITIONS_BY_SLUG:
        raise HTTPException(status_code=422, detail="Pick which service the banner opens.")
    if payload.action_type == "url" and not (payload.action_value or "").startswith("https://"):
        raise HTTPException(status_code=422, detail="Banner links must start with https://")
    if payload.starts_at and payload.ends_at and payload.ends_at <= payload.starts_at:
        raise HTTPException(status_code=422, detail="The end date must be after the start date.")


@router.get("/banners")
def list_banners(
    request: Request, _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> list[dict[str, Any]]:
    rows = db.scalars(select(Banner).order_by(Banner.sort_order, Banner.id))
    return [_banner_dict(r, str(request.base_url)) for r in rows]


@router.post("/banners", status_code=status.HTTP_201_CREATED)
def create_banner(
    payload: BannerIn,
    request: Request,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _validate_banner_action(payload)
    banner = Banner(**payload.model_dump())
    if not payload.sort_order:
        banner.sort_order = (db.scalar(select(func.max(Banner.sort_order))) or 0) + 1
    db.add(banner)
    db.commit()
    db.refresh(banner)
    return _banner_dict(banner, str(request.base_url))


@router.put("/banners/{banner_id}")
def update_banner(
    banner_id: int,
    payload: BannerIn,
    request: Request,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    banner = db.get(Banner, banner_id)
    if not banner:
        raise HTTPException(status_code=404, detail="Banner not found.")
    _validate_banner_action(payload)
    for key, value in payload.model_dump().items():
        setattr(banner, key, value)
    db.commit()
    db.refresh(banner)
    return _banner_dict(banner, str(request.base_url))


class ReorderIn(BaseModel):
    ids: list[int]


@router.post("/banners/reorder", status_code=status.HTTP_204_NO_CONTENT)
def reorder_banners(
    payload: ReorderIn, _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> None:
    for index, banner_id in enumerate(payload.ids):
        banner = db.get(Banner, banner_id)
        if banner:
            banner.sort_order = index
    db.commit()


@router.delete("/banners/{banner_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_banner(
    banner_id: int, _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> None:
    banner = db.get(Banner, banner_id)
    if not banner:
        raise HTTPException(status_code=404, detail="Banner not found.")
    db.delete(banner)
    db.commit()


class BannerPresignIn(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    content_type: str
    size_bytes: int = Field(gt=0)


@router.post("/uploads/banner", response_model=PresignResponse, summary="Presign a banner image")
def presign_banner(
    payload: BannerPresignIn,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PresignResponse:
    return create_upload(
        db,
        request,
        kind="banner",
        filename=payload.filename,
        content_type=payload.content_type,
        size_bytes=payload.size_bytes,
        user=admin,
    )


@router.post("/uploads/{upload_id}/complete", summary="Confirm a banner image upload")
def complete_banner_upload(
    upload_id: str,
    request: Request,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    upload = db.get(Upload, upload_id)
    if not upload or upload.kind != "banner":
        raise HTTPException(status_code=404, detail="Upload not found.")
    if upload.status != "uploaded":
        finalize_upload(db, upload)
    if settings.uses_cloud_storage:
        image_url = public_url(upload.storage_key, str(request.base_url))
    else:
        image_url = f"/media/{upload.storage_key[len(PUBLIC_PREFIX):]}"
    return {"image_url": image_url, "preview_url": public_url(image_url, str(request.base_url))}


# ============================================================================ pin codes
class PinCodeIn(BaseModel):
    pin_code: str = Field(pattern=r"^[1-9][0-9]{5}$")
    city: str = Field(min_length=2, max_length=100)
    zone_name: str | None = Field(default=None, max_length=120)
    is_active: bool = True


def _pin_dict(row: ServiceablePinCode) -> dict[str, Any]:
    return {
        "id": row.id,
        "pin_code": row.pin_code,
        "city": row.city,
        "zone_name": row.zone_name,
        "is_active": row.is_active,
        "updated_at": row.updated_at,
    }


@router.get("/pincodes")
def list_pincodes(
    q: str | None = Query(default=None, max_length=60),
    active: bool | None = None,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = select(ServiceablePinCode).order_by(ServiceablePinCode.pin_code)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                ServiceablePinCode.pin_code.ilike(like),
                ServiceablePinCode.city.ilike(like),
                ServiceablePinCode.zone_name.ilike(like),
            )
        )
    if active is not None:
        stmt = stmt.where(ServiceablePinCode.is_active.is_(active))
    return [_pin_dict(r) for r in db.scalars(stmt)]


@router.post("/pincodes", status_code=status.HTTP_201_CREATED)
def create_pincode(
    payload: PinCodeIn, _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> dict[str, Any]:
    row = ServiceablePinCode(**payload.model_dump())
    db.add(row)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"{payload.pin_code} already exists.") from exc
    db.refresh(row)
    return _pin_dict(row)


@router.put("/pincodes/{pin_id}")
def update_pincode(
    pin_id: int,
    payload: PinCodeIn,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    row = db.get(ServiceablePinCode, pin_id)
    if not row:
        raise HTTPException(status_code=404, detail="Pin code not found.")
    for key, value in payload.model_dump().items():
        setattr(row, key, value)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"{payload.pin_code} already exists.") from exc
    db.refresh(row)
    return _pin_dict(row)


@router.delete("/pincodes/{pin_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_pincode(
    pin_id: int, _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> None:
    row = db.get(ServiceablePinCode, pin_id)
    if not row:
        raise HTTPException(status_code=404, detail="Pin code not found.")
    db.delete(row)
    db.commit()


class BulkPinIn(BaseModel):
    text: str = Field(max_length=200_000)
    activate: bool = True


@router.post("/pincodes/bulk", summary="Bulk add/update: one 'pin,city,zone' per line")
def bulk_pincodes(
    payload: BulkPinIn, _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> dict[str, Any]:
    created = updated = 0
    errors: list[str] = []
    for number, line in enumerate(payload.text.splitlines(), start=1):
        parts = [p.strip() for p in re.split(r"[,\t;]", line)]
        if not parts or not parts[0]:
            continue
        pin = parts[0]
        city = parts[1] if len(parts) > 1 and parts[1] else None
        zone = parts[2] if len(parts) > 2 and parts[2] else None
        if not PIN_RE.match(pin):
            errors.append(f"Line {number}: '{pin}' is not a 6-digit pin code")
            continue
        row = db.scalar(select(ServiceablePinCode).where(ServiceablePinCode.pin_code == pin))
        if row:
            row.city = city or row.city
            row.zone_name = zone or row.zone_name
            row.is_active = payload.activate
            updated += 1
        else:
            if not city:
                errors.append(f"Line {number}: city is required for new pin {pin}")
                continue
            db.add(ServiceablePinCode(pin_code=pin, city=city, zone_name=zone,
                                      is_active=payload.activate))
            created += 1
    db.commit()
    return {"created": created, "updated": updated, "errors": errors}


# ============================================================================ orders
class OrderPatch(BaseModel):
    status: str | None = None
    payment_status: str | None = None
    note: str | None = Field(default=None, max_length=200)


def _payment_rows(db: Session, order: Order) -> list[dict[str, Any]]:
    rows = db.scalars(
        select(Payment).where(Payment.order_id == order.id).order_by(Payment.attempt.desc())
    )
    keys = ("id", "gateway_order_id", "gateway_payment_id", "environment", "amount_paise",
            "currency", "method", "status", "review_note", "created_at", "verified_at")
    return [{key: getattr(row, key) for key in keys} for row in rows]


def _admin_order(order: Order, user: User | None) -> dict[str, Any]:
    data = OrderOut.model_validate(order).model_dump()
    data["items"] = [item.model_dump() for item in order_items(order)]
    data["customer"] = (
        {"id": user.id, "email": user.email, "full_name": user.full_name, "phone": user.phone}
        if user
        else None
    )
    return data


@router.get("/orders")
def list_orders(
    status_filter: str | None = Query(default=None, alias="status"),
    payment: str | None = None,
    q: str | None = Query(default=None, max_length=80),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    stmt = select(Order, User).join(User, User.id == Order.user_id, isouter=True)
    if status_filter:
        stmt = stmt.where(Order.status == status_filter)
    if payment:
        stmt = stmt.where(Order.payment_status == payment)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(Order.code.ilike(like), Order.pin_code.ilike(like), User.email.ilike(like),
                User.full_name.ilike(like))
        )
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.execute(
        stmt.order_by(Order.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return {"items": [_admin_order(o, u) for o, u in rows], "total": total, "page": page,
            "page_size": page_size}


@router.get("/orders/{order_id}")
def get_order(
    order_id: int, _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> dict[str, Any]:
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    return _admin_order(order, db.get(User, order.user_id)) | {"payments": _payment_rows(db, order)}


@router.post("/orders/{order_id}/payment/check")
def check_payment(
    order_id: int, _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> dict[str, Any]:
    """Ask Cashfree for the latest payment and refund status."""
    order, _payment = verify_payment(db, order_id, check_refunds=True)
    return _admin_order(order, db.get(User, order.user_id)) | {"payments": _payment_rows(db, order)}


@router.patch("/orders/{order_id}")
def patch_order(
    order_id: int,
    payload: OrderPatch,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    order = lock_order(db, order_id)
    if payload.payment_status:
        if payload.payment_status not in PAYMENT_STATUSES:
            raise HTTPException(status_code=422, detail="Unknown payment status.")
        if payload.payment_status == "paid":
            mark_paid(order, None, payload.note or "Payment verified by admin")
        else:
            order.payment_status = payload.payment_status
    if payload.status and payload.status != order.status:
        if payload.status not in ORDER_STATUSES:
            raise HTTPException(status_code=422, detail="Unknown order status.")
        if payload.status != "cancelled" and order.payment_status != "paid" and payload.status != "awaiting_payment":
            raise HTTPException(status_code=409, detail="Verify the payment before fulfilling.")
        if payload.status == "cancelled" and order.payment_status not in {"paid", "refunded"}:
            close_checkout(db, order)
        push_status(order, payload.status, payload.note)
        if payload.status == "confirmed" and not order.sla_deadline:
            order.sla_deadline = utc_now() + timedelta(hours=24)
        if payload.status == "delivered":
            purge_delivered_files(db, order)
    db.commit()
    db.refresh(order)
    return _admin_order(order, db.get(User, order.user_id)) | {"payments": _payment_rows(db, order)}


def _print_filename(upload: Upload) -> str:
    """Word files open as the converted PDF the customer previewed and paid for."""
    return f"{upload.filename}.pdf" if upload.content_type in WORD_TYPES else upload.filename


def _file_token(upload_id: str) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {"type": "file", "uid": upload_id, "iat": now, "exp": now + timedelta(minutes=10)},
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


@router.get("/uploads/{upload_id}/link", summary="Short-lived download link for a customer file")
def file_link(
    upload_id: str,
    request: Request,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    upload = db.get(Upload, upload_id)
    if upload and upload.status == "deleted":
        raise HTTPException(status_code=410, detail="This file was deleted after delivery.")
    if not upload or upload.status != "uploaded":
        raise HTTPException(status_code=404, detail="File not found.")
    url = presigned_download_url(printable_key(upload.storage_key, upload.content_type))
    if not url:
        base = f"{str(request.base_url).rstrip('/')}{settings.API_V1_PREFIX}"
        url = f"{base}/admin/files/{_file_token(upload.id)}"
    return {"url": url, "filename": _print_filename(upload)}


@router.get("/files/{token}", include_in_schema=False)
def serve_file(token: str, db: Session = Depends(get_db)) -> FileResponse:
    try:
        claims = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except JWTError as exc:
        raise HTTPException(status_code=403, detail="Link expired.") from exc
    if claims.get("type") != "file":
        raise HTTPException(status_code=403, detail="Link expired.")
    upload = db.get(Upload, claims.get("uid"))
    if not upload or upload.status == "deleted":
        raise HTTPException(status_code=404, detail="File not found.")
    path = local_path(printable_key(upload.storage_key, upload.content_type))
    if not path.exists():
        raise HTTPException(status_code=404, detail="File not found.")
    media_type = "application/pdf" if upload.content_type in WORD_TYPES else upload.content_type
    return FileResponse(path, media_type=media_type, filename=_print_filename(upload),
                        content_disposition_type="inline")


# ============================================================================ services
class ServicePatch(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    tagline: str = Field(min_length=2, max_length=160)
    badge: str | None = Field(default=None, max_length=24)
    is_active: bool = True
    sort_order: int = 0
    pricing: dict[str, float]


@router.get("/services", response_model=list[ServiceOut])
def admin_services(
    _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> list[ServiceOut]:
    rows = db.scalars(
        select(Service).where(Service.slug.in_(list(DEFINITIONS_BY_SLUG))).order_by(Service.sort_order)
    )
    return [service_out(r) for r in rows]


@router.put("/services/{slug}", response_model=ServiceOut)
def update_service(
    slug: str,
    payload: ServicePatch,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ServiceOut:
    row = db.get(Service, slug)
    if not row or slug not in DEFINITIONS_BY_SLUG:
        raise HTTPException(status_code=404, detail="Service not found.")
    allowed = set(DEFINITIONS_BY_SLUG[slug]["pricing"])
    unknown = set(payload.pricing) - allowed
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown rate(s): {', '.join(sorted(unknown))}")
    if any(v < 0 for v in payload.pricing.values()):
        raise HTTPException(status_code=422, detail="Rates can't be negative.")
    row.name = payload.name.strip()
    row.tagline = payload.tagline.strip()
    row.badge = (payload.badge or "").strip() or None
    row.is_active = payload.is_active
    row.sort_order = payload.sort_order
    row.pricing = {**DEFINITIONS_BY_SLUG[slug]["pricing"], **payload.pricing}
    db.commit()
    db.refresh(row)
    return service_out(row)


# ============================================================================ users
@router.get("/users")
def list_users(
    q: str | None = Query(default=None, max_length=80),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    order_counts = (
        select(Order.user_id, func.count().label("orders"))
        .group_by(Order.user_id)
        .subquery()
    )
    stmt = (
        select(User, func.coalesce(order_counts.c.orders, 0))
        .join(order_counts, order_counts.c.user_id == User.id, isouter=True)
        .order_by(User.created_at.desc())
        .limit(200)
    )
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.email.ilike(like), User.full_name.ilike(like),
                              User.phone.ilike(like)))
    result = []
    for user, orders in db.execute(stmt).all():
        result.append({
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "phone": user.phone,
            "is_admin": user.is_admin,
            "google": bool(user.google_sub),
            "orders": orders,
            "addresses": db.scalar(select(func.count()).where(Address.user_id == user.id)),
            "created_at": user.created_at,
        })
    return result


class UserAdminPatch(BaseModel):
    is_admin: bool


@router.patch("/users/{user_id}")
def patch_user(
    user_id: int,
    payload: UserAdminPatch,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.id == admin.id and not payload.is_admin:
        raise HTTPException(status_code=409, detail="You can't remove your own admin access.")
    user.is_admin = payload.is_admin
    db.commit()
    return {"id": user.id, "is_admin": user.is_admin}

