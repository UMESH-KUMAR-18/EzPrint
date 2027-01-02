"""Public storefront endpoints: services catalogue, dashboard banners and live price quotes."""

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.catalog import DEFINITIONS_BY_SLUG
from app.core.commerce import build_quote, get_active_service, quote_cart, service_out
from app.core.config import settings
from app.core.db_setting import get_db
from app.core.deps import get_optional_user
from app.core.documents import accepts_word
from app.core.storage import public_url
from app.core.zones import get_delivery_settings
from app.models.catalog import Banner, Service
from app.models.user import User, utc_now
from app.schemas.commerce import (
    AppConfigOut,
    BannerOut,
    CartQuoteOut,
    CartQuoteRequest,
    QuoteOut,
    QuoteRequest,
    ServiceOut,
)

router = APIRouter(tags=["Storefront"])


@router.get("/app-config", response_model=AppConfigOut, summary="Public app settings (support contacts, limits)")
def app_config(db: Session = Depends(get_db)) -> AppConfigOut:
    shop = get_delivery_settings(db)
    db.commit()
    return AppConfigOut(
        brand_name=settings.MERCHANT_NAME,
        support_email=settings.SUPPORT_EMAIL.strip() or None,
        support_phone=settings.SUPPORT_PHONE.strip() or None,
        support_hours=settings.SUPPORT_HOURS.strip() or None,
        max_upload_mb=settings.MAX_UPLOAD_MB,
        accepts_word=accepts_word(),
        map_center=(
            {"latitude": shop.shop_lat, "longitude": shop.shop_lng}
            if shop.shop_lat is not None and shop.shop_lng is not None
            else None
        ),
    )


def _aware(value):
    from datetime import timezone

    return value if value is None or value.tzinfo else value.replace(tzinfo=timezone.utc)


@router.get("/services", response_model=list[ServiceOut], summary="Active print services")
def list_services(db: Session = Depends(get_db)) -> list[ServiceOut]:
    rows = db.scalars(
        select(Service)
        .where(Service.is_active.is_(True), Service.slug.in_(list(DEFINITIONS_BY_SLUG)))
        .order_by(Service.sort_order)
    )
    return [service_out(row) for row in rows]


@router.get("/services/{slug}", response_model=ServiceOut, summary="One print service")
def get_service(slug: str, db: Session = Depends(get_db)) -> ServiceOut:
    return service_out(get_active_service(db, slug))


@router.get("/banners", response_model=list[BannerOut], summary="Dashboard slideshow banners")
def list_banners(
    request: Request,
    pin_code: str | None = Query(default=None, max_length=12),
    db: Session = Depends(get_db),
) -> list[BannerOut]:
    """Active banners for the user's area. Banners with no pin codes are shown everywhere."""
    now = utc_now()
    server_base = str(request.base_url)
    pin = (pin_code or "").strip()
    banners: list[BannerOut] = []
    rows = db.scalars(
        select(Banner).where(Banner.is_active.is_(True)).order_by(Banner.sort_order, Banner.id)
    )
    for row in rows:
        if row.starts_at and _aware(row.starts_at) > now:
            continue
        if row.ends_at and _aware(row.ends_at) < now:
            continue
        targets = row.pin_codes or []
        if targets and pin not in targets:
            continue
        banners.append(
            BannerOut(
                id=row.id,
                title=row.title,
                subtitle=row.subtitle,
                image_url=public_url(row.image_url, server_base),
                cta_label=row.cta_label,
                action_type=row.action_type,
                action_value=row.action_value,
            )
        )
    return banners


@router.post("/quote", response_model=QuoteOut, summary="Live, server-computed price quote")
def quote(
    payload: QuoteRequest,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> QuoteOut:
    service = get_active_service(db, payload.service_slug)
    return build_quote(db, service, payload.preferences, payload.files, user)


@router.post("/cart/quote", response_model=CartQuoteOut,
             summary="Price a cart of several services, with one delivery fee")
def cart_quote(
    payload: CartQuoteRequest,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> CartQuoteOut:
    return quote_cart(db, payload.items, user)
