"""Customer orders and UPI payment hand-off."""

import hashlib
import hmac
import json

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.catalog import DEFINITIONS_BY_SLUG, upload_kinds_for
from app.core.commerce import (
    build_quote,
    can_simulate_payment,
    combine_quotes,
    get_active_service,
    mark_paid,
    new_order_code,
    order_items,
    order_out,
    order_title,
    payment_info,
    push_status,
    resolve_upload,
    utc_iso,
)
from app.core.config import settings
from app.core.db_setting import get_db
from app.core.deps import get_current_user
from app.core.payments import close_checkout, lock_order
from app.core.zones import ORDER_BLOCKED, check_location
from app.models.order import Address, Order, Upload
from app.models.user import User
from app.schemas.commerce import (
    CartItemIn,
    OrderCreate,
    OrderOut,
    PaymentConfirmRequest,
    QuoteFileIn,
    QuoteOut,
)

router = APIRouter(tags=["Orders"])


def _owned_order(db: Session, user: User, order_id: int) -> Order:
    order = db.get(Order, order_id)
    if not order or order.user_id != user.id:
        raise HTTPException(status_code=404, detail="Order not found.")
    return order


def _place_order(
    db: Session,
    user: User,
    items: list[CartItemIn],
    address: dict,
    history_note: str = "Order placed",
) -> Order:
    """Validate every item, price server-side and persist one order awaiting one payment."""
    delivery = check_location(db, address.get("latitude"), address.get("longitude"))
    if not delivery.serviceable:
        raise HTTPException(
            status_code=409, detail=ORDER_BLOCKED.get(delivery.reason, delivery.message)
        )

    rows: list[dict] = []
    priced: list[tuple[str, QuoteOut]] = []
    files: dict[str, dict] = {}  # by upload id: two items may print the same file
    for item in items:
        service = get_active_service(db, item.service_slug)
        definition = DEFINITIONS_BY_SLUG[service.slug]
        uploads: list[Upload] = []
        if definition["upload_kind"] != "none":
            if len(set(item.upload_ids)) != len(item.upload_ids):
                raise HTTPException(status_code=422, detail="The same file was added twice.")
            kinds = upload_kinds_for(definition)
            uploads = [resolve_upload(db, uid, user, kinds) for uid in item.upload_ids]
        quote = build_quote(
            db, service, item.preferences, [QuoteFileIn(upload_id=u.id) for u in uploads], user
        )
        for upload in uploads:  # claim guest uploads for this account
            upload.user_id = user.id
        item_files = [
            {
                "upload_id": u.id,
                "name": u.filename,
                "page_count": u.page_count,
                "content_type": u.content_type,
                "size_bytes": u.size_bytes,
            }
            for u in uploads
        ]
        files.update({f["upload_id"]: f for f in item_files})
        priced.append((service.name, quote))
        rows.append({
            "service_slug": service.slug,
            "service_name": service.name,
            "preferences": quote.preferences,
            "files": item_files,
            "notes": (item.notes or "").strip() or None,
            "summary": quote.summary,
            "subtotal": quote.subtotal,
        })

    total = combine_quotes(priced)
    single = rows[0] if len(rows) == 1 else None
    order = Order(
        code=new_order_code(db),
        user_id=user.id,
        service_slug=rows[0]["service_slug"],
        service_name=order_title([name for name, _ in priced])[:80],
        # Options and instructions belong to each item when there are several.
        preferences=single["preferences"] if single else {},
        files=list(files.values()),
        items=rows,
        address={**address, "zone": delivery.zone_name},
        pin_code=address["pin_code"],
        quote=total.model_dump(exclude={"preferences"}),
        total_paise=total.total,
        status="awaiting_payment",
        payment_status="pending",
        status_history=[{"status": "awaiting_payment", "at": utc_iso(), "note": history_note}],
        notes=single["notes"] if single else None,
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return order


def _address_snapshot(address: Address) -> dict:
    return {
        "label": address.label,
        "full_name": address.full_name,
        "phone": address.phone,
        "line1": address.line1,
        "line2": address.line2,
        "landmark": address.landmark,
        "city": address.city,
        "state": address.state,
        "pin_code": address.pin_code,
        "latitude": address.latitude,
        "longitude": address.longitude,
    }


@router.post(
    "/orders", response_model=OrderOut, status_code=status.HTTP_201_CREATED, summary="Place order"
)
def create_order(
    payload: OrderCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> OrderOut:
    address = db.get(Address, payload.address_id)
    if not address or address.user_id != user.id:
        raise HTTPException(status_code=404, detail="Choose a delivery address.")
    order = _place_order(db, user, payload.cart(), _address_snapshot(address))
    return order_out(order)


@router.post(
    "/orders/{order_id}/reorder",
    response_model=OrderOut,
    status_code=status.HTTP_201_CREATED,
    summary="Order again: same files, options and address, priced at today's rates",
)
def reorder(
    order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> OrderOut:
    previous = _owned_order(db, user, order_id)
    address = {k: v for k, v in (previous.address or {}).items() if k != "zone"}
    items = [
        CartItemIn(service_slug=item.service_slug, preferences=item.preferences,
                   upload_ids=[f["upload_id"] for f in item.files], notes=item.notes)
        for item in order_items(previous)
    ]
    order = _place_order(db, user, items, address,
                         history_note=f"Re-ordered from #{previous.code}")
    return order_out(order)


@router.get("/orders", response_model=list[OrderOut], summary="My order history")
def list_orders(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[OrderOut]:
    rows = db.scalars(
        select(Order).where(Order.user_id == user.id).order_by(Order.created_at.desc()).limit(100)
    )
    return [order_out(row) for row in rows]


@router.get("/orders/{order_id}", response_model=OrderOut, summary="Order detail")
def get_order(
    order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> OrderOut:
    return order_out(_owned_order(db, user, order_id))


@router.post(
    "/orders/{order_id}/payment/confirm",
    response_model=OrderOut,
    summary="Customer reports a completed UPI payment (queued for verification)",
)
def confirm_payment(
    order_id: int,
    payload: PaymentConfirmRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderOut:
    order = _owned_order(db, user, order_id)
    if order.status == "cancelled":
        raise HTTPException(status_code=409, detail="This order was cancelled.")
    if payment_info(order).provider == "cashfree":
        raise HTTPException(status_code=409, detail="Payments are confirmed automatically.")
    if order.payment_status in {"pending", "failed"}:
        order.payment_status = "verifying"
        if payload.reference:
            order.payment_ref = payload.reference.strip()
        db.commit()
        db.refresh(order)
    return order_out(order)


@router.post(
    "/orders/{order_id}/payment/simulate",
    response_model=OrderOut,
    summary="Development only: mark an order as paid",
)
def simulate_payment(
    order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> OrderOut:
    if not can_simulate_payment():
        raise HTTPException(status_code=404, detail="Not found")
    order = _owned_order(db, user, order_id)
    if order.payment_status != "paid":
        mark_paid(order, f"SIM-{order.code}", "Payment received (simulated)")
        db.commit()
        db.refresh(order)
    return order_out(order)


@router.post(
    "/orders/{order_id}/cancel", response_model=OrderOut, summary="Cancel an unpaid order"
)
def cancel_order(
    order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> OrderOut:
    _owned_order(db, user, order_id)
    order = lock_order(db, order_id)
    if order.status != "awaiting_payment" or order.payment_status == "paid":
        raise HTTPException(status_code=409, detail="This order can no longer be cancelled.")
    close_checkout(db, order)
    push_status(order, "cancelled", "Cancelled by customer")
    db.commit()
    db.refresh(order)
    return order_out(order)


@router.post(
    "/payments/webhook",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Payment gateway callback (HMAC-SHA256 signed with UPI_WEBHOOK_SECRET)",
)
async def payment_webhook(
    request: Request,
    x_ezprint_signature: str = Header(default=""),
    db: Session = Depends(get_db),
) -> None:
    if not settings.UPI_WEBHOOK_SECRET:
        raise HTTPException(status_code=503, detail="Payment webhook is not configured.")
    body = await request.body()
    expected = hmac.new(settings.UPI_WEBHOOK_SECRET.encode(), body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, x_ezprint_signature):
        raise HTTPException(status_code=401, detail="Invalid signature.")
    try:
        event = json.loads(body)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON.") from exc
    order = db.scalar(select(Order).where(Order.code == str(event.get("order_code", ""))))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if event.get("amount_paise") is not None and int(event["amount_paise"]) != order.total_paise:
        raise HTTPException(status_code=409, detail="Amount mismatch.")
    if event.get("status") == "paid":
        mark_paid(order, event.get("reference"), "Payment received")
    elif event.get("status") == "failed" and order.payment_status != "paid":
        order.payment_status = "failed"
    db.commit()
