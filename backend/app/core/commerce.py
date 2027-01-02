"""Shared storefront logic used by customer and admin endpoints."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
import secrets
from typing import Any
from urllib.parse import quote, urlencode

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.catalog import (
    DEFINITIONS_BY_SLUG,
    SERVICE_DEFINITIONS,
    QuoteError,
    QuoteFile,
    compute_quote,
    describe_preferences,
    merged_rates,
    normalize_preferences,
    rate_card,
    starting_price,
    upload_kinds_for,
)
from app.core.cashfree import CashfreeConfigError, load_config
from app.core.config import settings
from app.core.documents import clear_cached_preview, stored_keys
from app.core.storage import MEDIA_DIR, delete_object
from app.models.catalog import Banner, Service
from app.models.order import Order, Upload
from app.models.pincode import ServiceablePinCode
from app.models.user import User
from app.schemas.commerce import (
    CartItemIn,
    CartItemQuote,
    CartQuoteOut,
    OrderItemOut,
    OrderOut,
    PaymentInfo,
    QuoteFileIn,
    QuoteLine,
    QuoteOut,
    ServiceOut,
)

logger = logging.getLogger(__name__)

ORDER_STATUSES = (
    "awaiting_payment",
    "confirmed",
    "printing",
    "out_for_delivery",
    "delivered",
    "cancelled",
)
PAYMENT_STATUSES = ("pending", "verifying", "paid", "failed", "refunded")
# Orders that will never be printed (again): their files are no longer needed by them.
FINAL_STATUSES = ("delivered", "cancelled")
FILES_DELETED_MESSAGE = (
    "Files are deleted after delivery to keep them private. Upload them again to reorder."
)
_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ----------------------------------------------------------------------------- services
def service_out(row: Service) -> ServiceOut:
    definition = DEFINITIONS_BY_SLUG[row.slug]
    start = starting_price(row.slug, row.pricing)
    return ServiceOut(
        slug=row.slug,
        name=row.name,
        tagline=row.tagline,
        upload_kind=definition["upload_kind"],
        badge=row.badge,
        max_files=definition["max_files"],
        options=definition["options"],
        pricing=merged_rates(row.slug, row.pricing),
        rate_card=rate_card(row.slug, row.pricing),
        is_active=row.is_active,
        category=definition.get("category", "everyday"),
        show_on_home=definition.get("show_on_home", False),
        upload_hint=definition.get("upload_hint"),
        notes_hint=definition.get("notes_hint"),
        upload_prefers=definition.get("upload_prefers"),
        price_from=start[0] if start else None,
        price_unit=start[1] if start else None,
    )


def get_active_service(db: Session, slug: str) -> Service:
    row = db.get(Service, slug)
    if not row or slug not in DEFINITIONS_BY_SLUG:
        raise HTTPException(status_code=404, detail="That service doesn't exist.")
    if not row.is_active:
        raise HTTPException(status_code=409, detail=f"{row.name} is paused right now.")
    return row


def is_pin_serviceable(db: Session, pin_code: str) -> ServiceablePinCode | None:
    record = db.scalar(
        select(ServiceablePinCode).where(ServiceablePinCode.pin_code == pin_code.strip())
    )
    return record if record and record.is_active else None


# ----------------------------------------------------------------------------- quotes
def resolve_upload(db: Session, upload_id: str, user: User | None, kinds: set[str]) -> Upload:
    upload = db.get(Upload, upload_id)
    if not upload or upload.kind not in kinds:
        raise HTTPException(status_code=422, detail="One of your files couldn't be found.")
    if upload.user_id is not None and (user is None or upload.user_id != user.id):
        raise HTTPException(status_code=403, detail="One of your files belongs to another account.")
    if upload.status == "deleted":
        raise HTTPException(status_code=status.HTTP_410_GONE, detail=FILES_DELETED_MESSAGE)
    if upload.status != "uploaded":
        raise HTTPException(status_code=422, detail=f"{upload.filename} hasn't finished uploading.")
    return upload


def build_quote(
    db: Session,
    service: Service,
    preferences: dict[str, Any],
    files: list[QuoteFileIn],
    user: User | None,
) -> QuoteOut:
    definition = DEFINITIONS_BY_SLUG[service.slug]
    kinds = upload_kinds_for(definition)
    quote_files: list[QuoteFile] = []
    for item in files:
        pages = item.page_count or 1
        if item.upload_id:
            upload = resolve_upload(db, item.upload_id, user, kinds)
            # Server-side page count always wins over a client-supplied number.
            pages = upload.page_count or pages
        quote_files.append(QuoteFile(page_count=pages))
    try:
        clean = normalize_preferences(service.slug, preferences)
        result = compute_quote(service.slug, service.pricing, clean, quote_files)
    except QuoteError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return QuoteOut(**result, preferences=clean,
                    preference_labels=describe_preferences(service.slug, clean))


def order_title(names: list[str]) -> str:
    """"Document Printing", or "Document Printing + 2 more" for a cart."""
    return names[0] if len(names) == 1 else f"{names[0]} + {len(names) - 1} more"


def combine_quotes(priced: list[tuple[str, QuoteOut]]) -> QuoteOut:
    """One bill for a whole cart. Everything travels together, so delivery is charged once.

    Each service has its own delivery rate. The cart pays the highest one that the cart's subtotal
    doesn't already make free, so it never costs more than ordering the services separately.
    """
    if len(priced) == 1:
        return priced[0][1]
    quotes = [quote for _, quote in priced]
    subtotal = sum(quote.subtotal for quote in quotes)
    # An item that alone earned free delivery shows a fee of 0 and adds nothing here.
    due = [q for q in quotes
           if q.delivery_fee and not (q.free_delivery_above and subtotal >= q.free_delivery_above)]
    fee = max((q.delivery_fee for q in due), default=0)
    never_free = any(not q.free_delivery_above for q in due)
    limits = [q.free_delivery_above for q in due or quotes if q.free_delivery_above]
    return QuoteOut(
        lines=[QuoteLine(label=name, amount=quote.subtotal) for name, quote in priced],
        subtotal=subtotal,
        delivery_fee=fee,
        delivery_label=quotes[0].delivery_label,
        free_delivery_above=max(limits) if limits and not never_free else None,
        total=subtotal + fee,
        summary=f"{len(priced)} items",
    )


def quote_cart(db: Session, items: list[CartItemIn], user: User | None) -> CartQuoteOut:
    """Price every item. One that can't be ordered reports why, without hiding the others."""
    results: list[CartItemQuote] = []
    priced: list[tuple[str, QuoteOut]] = []
    for item in items:
        try:
            service = get_active_service(db, item.service_slug)
            files = [QuoteFileIn(upload_id=uid) for uid in item.upload_ids]
            quote = build_quote(db, service, item.preferences, files, user)
        except HTTPException as exc:
            results.append(CartItemQuote(service_slug=item.service_slug, error=str(exc.detail)))
            continue
        priced.append((service.name, quote))
        results.append(CartItemQuote(service_slug=item.service_slug, quote=quote))
    return CartQuoteOut(items=results, quote=combine_quotes(priced) if priced else None)


# ----------------------------------------------------------------------------- orders
def order_items(order: Order) -> list[OrderItemOut]:
    """The services in an order, including orders placed before carts existed."""
    rows = order.items or [{
        "service_slug": order.service_slug,
        "service_name": order.service_name,
        "preferences": order.preferences or {},
        "files": order.files or [],
        "notes": order.notes,
        "summary": (order.quote or {}).get("summary", ""),
        "subtotal": (order.quote or {}).get("subtotal", order.total_paise),
    }]
    return [
        OrderItemOut(**row, preference_labels=describe_preferences(row["service_slug"],
                                                                  row["preferences"]))
        for row in rows
    ]


def new_order_code(db: Session) -> str:
    for _ in range(10):
        code = "EZ" + "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))
        if not db.scalar(select(Order.id).where(Order.code == code)):
            return code
    raise HTTPException(status_code=500, detail="Could not allocate an order number. Try again.")


def push_status(order: Order, new_status: str, note: str | None = None) -> None:
    history = list(order.status_history or [])
    history.append({"status": new_status, "at": utc_iso(), "note": note})
    order.status_history = history
    order.status = new_status


def purge_delivered_files(db: Session, order: Order) -> int:
    """Delete a delivered order's files from storage: the "Deleted after delivery" promise.

    A file that another open order still needs (e.g. a reorder placed before delivery) is kept
    until that order is finished too. The order keeps each file's name and page count for history.
    Returns how many files were deleted; any storage failure is left as "uploaded" to retry later.
    """
    ids = {f.get("upload_id") for f in (order.files or []) if f.get("upload_id")}
    if not ids:
        return 0
    open_orders = db.scalars(
        select(Order).where(Order.id != order.id, Order.status.not_in(list(FINAL_STATUSES)))
    )
    in_use = {f.get("upload_id") for other in open_orders for f in (other.files or [])}
    deleted = 0
    for upload in db.scalars(select(Upload).where(Upload.id.in_(list(ids - in_use)))):
        if upload.status == "deleted":
            continue
        clear_cached_preview(upload.id)
        keys = stored_keys(upload.storage_key, upload.content_type)
        if all([delete_object(key) for key in keys]):
            upload.status = "deleted"
            deleted += 1
    return deleted


def mark_paid(order: Order, reference: str | None, note: str) -> None:
    order.payment_status = "paid"
    if reference:
        order.payment_ref = reference
    if order.status == "awaiting_payment":
        push_status(order, "confirmed", note)
        order.sla_deadline = datetime.now(timezone.utc) + timedelta(hours=24)


def upi_url(order: Order) -> str | None:
    if not settings.MERCHANT_UPI_ID:
        return None
    params = {
        "pa": settings.MERCHANT_UPI_ID,
        "pn": settings.MERCHANT_NAME,
        "am": f"{order.total_paise / 100:.2f}",
        "cu": "INR",
        "tn": f"EzPrint order {order.code}",
        "tr": order.code,
    }
    return "upi://pay?" + urlencode(params, quote_via=quote)


def payment_info(order: Order) -> PaymentInfo:
    try:
        config = load_config()
        broken = False
    except CashfreeConfigError:
        config, broken = None, True
    if config or broken:
        return PaymentInfo(
            provider="cashfree",
            environment=config.environment if config else None,
            upi_url=None,
            payee_vpa=None,
            payee_name=settings.MERCHANT_NAME,
            amount=order.total_paise,
            configured=not broken,
            dev_simulation=can_simulate_payment(),
        )
    return PaymentInfo(
        provider="upi",
        upi_url=upi_url(order),
        payee_vpa=settings.MERCHANT_UPI_ID or None,
        payee_name=settings.MERCHANT_NAME,
        amount=order.total_paise,
        configured=bool(settings.MERCHANT_UPI_ID),
        dev_simulation=can_simulate_payment(),
    )


def can_simulate_payment() -> bool:
    """Fake payments: development only, and never next to a live payment gateway."""
    return settings.is_development and settings.CASHFREE_ENV.strip().upper() != "PRODUCTION"


def order_out(order: Order) -> OrderOut:
    out = OrderOut.model_validate(order)
    out.preference_labels = describe_preferences(order.service_slug, order.preferences)
    out.items = order_items(order)
    if order.payment_status in {"pending", "failed"} and order.status == "awaiting_payment":
        out.payment = payment_info(order)
    elif order.payment_status == "verifying" and order.status == "awaiting_payment":
        info = payment_info(order)
        # Cashfree can be asked again; a direct UPI payment waits for a person.
        out.payment = info if info.provider == "cashfree" else None
    return out


# ----------------------------------------------------------------------------- seeding
_SEED_BANNERS = [
    {
        "file": "seed-24hr.svg",
        "title": "Printed tonight. At your door tomorrow.",
        "subtitle": "Guaranteed 24-hour delivery in live areas",
        "cta_label": "Print a PDF",
        "action_type": "service",
        "action_value": "document-printing",
        "colors": ("#3730A3", "#4F46E5", "#818CF8"),
    },
    {
        "file": "seed-polaroids.svg",
        "title": "Polaroids are back.",
        "subtitle": "Retro prints for your hostel wall from ₹15",
        "cta_label": "Make polaroids",
        "action_type": "service",
        "action_value": "polaroids",
        "colors": ("#C2410C", "#EA580C", "#FDBA74"),
    },
    {
        "file": "seed-passport.svg",
        "title": "Passport photos without the studio.",
        "subtitle": "Upload a selfie, get 8 compliant prints",
        "cta_label": "Get ID photos",
        "action_type": "service",
        "action_value": "id-photos",
        "colors": ("#1E1B4B", "#3730A3", "#6366F1"),
    },
]


def _banner_svg(colors: tuple[str, str, str]) -> str:
    a, b, c = colors
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600" viewBox="0 0 1200 600">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient></defs>
<rect width="1200" height="600" fill="url(#g)"/>
<circle cx="1050" cy="80" r="260" fill="{c}" opacity="0.25"/>
<circle cx="1120" cy="520" r="180" fill="#FFFFFF" opacity="0.08"/>
<g transform="translate(820 150) rotate(8)" opacity="0.95">
<rect width="230" height="300" rx="18" fill="#FFFFFF"/>
<rect x="28" y="36" width="140" height="16" rx="8" fill="{b}"/>
<rect x="28" y="76" width="174" height="10" rx="5" fill="#C7D2FE"/>
<rect x="28" y="100" width="150" height="10" rx="5" fill="#C7D2FE"/>
<rect x="28" y="124" width="174" height="10" rx="5" fill="#C7D2FE"/>
<rect x="28" y="170" width="174" height="96" rx="12" fill="{c}" opacity="0.45"/>
</g>
<g transform="translate(760 330) rotate(-10)" opacity="0.9">
<rect width="150" height="180" rx="10" fill="#FFFFFF"/>
<rect x="14" y="14" width="122" height="122" rx="6" fill="{a}" opacity="0.7"/>
</g>
</svg>"""


def seed_defaults(db: Session) -> None:
    """Insert default services and starter banners the first time the database is used."""
    existing = set(db.scalars(select(Service.slug)))
    # Services the shop no longer offers (e.g. scanning) stay in the DB for old orders but are hidden.
    for row in db.scalars(select(Service).where(Service.slug.not_in(list(DEFINITIONS_BY_SLUG)))):
        row.is_active = False
    for definition in SERVICE_DEFINITIONS:
        if definition["slug"] in existing:
            continue
        db.add(
            Service(
                slug=definition["slug"],
                name=definition["name"],
                tagline=definition["tagline"],
                upload_kind=definition["upload_kind"],
                badge=definition["badge"],
                pricing=dict(definition["pricing"]),
                sort_order=definition["sort_order"],
                is_active=True,
            )
        )

    if db.scalar(select(Banner.id).limit(1)) is None:
        banner_dir = MEDIA_DIR / "public" / "banners"
        banner_dir.mkdir(parents=True, exist_ok=True)
        for index, seed in enumerate(_SEED_BANNERS):
            (banner_dir / seed["file"]).write_text(_banner_svg(seed["colors"]), encoding="utf-8")
            db.add(
                Banner(
                    title=seed["title"],
                    subtitle=seed["subtitle"],
                    image_url=f"/media/banners/{seed['file']}",
                    cta_label=seed["cta_label"],
                    action_type=seed["action_type"],
                    action_value=seed["action_value"],
                    pin_codes=[],
                    sort_order=index,
                    is_active=True,
                )
            )
    db.commit()
