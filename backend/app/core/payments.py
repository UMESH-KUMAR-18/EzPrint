"""Payment lifecycle: open a checkout, verify it with Cashfree, and settle the EzPrint order.

One rule keeps this safe: app callbacks and webhooks only *trigger* a check. The order changes
solely on what Cashfree's API answers in ``sync_payment``, so forged, repeated, delayed or
out-of-order notifications can't mark an order paid or undo a confirmed payment.

Every function locks the order row first, so simultaneous calls run one after another.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
import logging
import re
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import cashfree
from app.core.cashfree import CashfreeConfig, CashfreeConfigError, CashfreeError
from app.core.commerce import mark_paid
from app.models.order import Order
from app.models.payment import Payment

logger = logging.getLogger(__name__)

CURRENCY = "INR"
CHECKOUT_LIFETIME = timedelta(hours=24)
# A Cashfree order whose creation never answered is retried under the same id for this long.
CREATE_RETRY_WINDOW = timedelta(minutes=10)
SETTLED = ("SUCCESS", "REFUNDED")
UNAVAILABLE = "Payments are briefly unavailable. Your order is saved, so please try again soon."

_ATTEMPT_STATUS = {
    "PENDING": "PENDING",
    "FAILED": "FAILED",
    "CANCELLED": "FAILED",
    "VOID": "FAILED",
    "USER_DROPPED": "USER_CANCELLED",
}
# How an unsettled attempt shows on Order.payment_status, which the app and admin panel read.
_ORDER_STATUS = {
    "INITIATED": "pending",
    "PENDING": "verifying",
    "FAILED": "failed",
    "USER_CANCELLED": "pending",
}


def require_config() -> CashfreeConfig:
    try:
        config = cashfree.load_config()
    except CashfreeConfigError as exc:
        logger.error("Cashfree configuration error: %s", exc)
        raise HTTPException(status_code=503, detail=UNAVAILABLE) from exc
    if config is None:
        raise HTTPException(status_code=503, detail=UNAVAILABLE)
    return config


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _paise(value: Any) -> int | None:
    """Rupees from Cashfree as paise, or None when missing, malformed or a fraction of a paisa."""
    try:
        paise = Decimal(str(value)) * 100
        return int(paise) if paise == paise.to_integral_value() else None
    except (InvalidOperation, ValueError):
        return None


def lock_order(db: Session, order_id: int) -> Order:
    order = db.scalar(
        select(Order).where(Order.id == order_id).with_for_update()
        .execution_options(populate_existing=True)
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found.")
    return order


def latest_payment(db: Session, order: Order, environment: str) -> Payment | None:
    """The newest attempt in this environment. Sandbox rows are never used in Production."""
    return db.scalar(
        select(Payment)
        .where(Payment.order_id == order.id, Payment.environment == environment)
        .order_by(Payment.attempt.desc()).limit(1)
        .execution_options(populate_existing=True)
    )


# ----------------------------------------------------------------------------- verification
def _newest_first(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    def key(entry: dict[str, Any]) -> tuple[str, int]:
        ident = str(entry.get("cf_payment_id") or "")
        return str(entry.get("payment_time") or ""), int(ident) if ident.isdigit() else 0

    return sorted(entries, key=key, reverse=True)


def _method_of(entry: dict[str, Any]) -> str | None:
    group = entry.get("payment_group")
    if group:
        return str(group)[:32]
    method = entry.get("payment_method")
    return next(iter(method), None) if isinstance(method, dict) else None


def _mismatch(payment: Payment, remote: dict[str, Any], entry: dict[str, Any]) -> str | None:
    """Why a successful transaction can't be accepted for this order, or None if it checks out."""
    if remote.get("order_id") != payment.gateway_order_id:
        return "order id"
    if entry.get("order_id") not in (None, payment.gateway_order_id):
        return "payment order id"
    if (remote.get("order_currency"), entry.get("payment_currency")) != (payment.currency,) * 2:
        return "currency"
    if _paise(remote.get("order_amount")) != payment.amount_paise:
        return "order amount"
    # payment_amount can be higher than the order when the customer pays a surcharge, never lower.
    paid = _paise(entry.get("payment_amount"))
    if paid is None or paid < payment.amount_paise:
        return "paid amount"
    return None


def _settle(db: Session, order: Order, payment: Payment, entry: dict[str, Any]) -> None:
    earlier = db.scalar(
        select(Payment.id).where(
            Payment.order_id == order.id, Payment.id != payment.id, Payment.status == "SUCCESS"
        ).limit(1)
    )
    payment.status = "SUCCESS"
    payment.gateway_status = "PAID"
    payment.gateway_payment_id = str(entry.get("cf_payment_id") or "")[:64] or None
    payment.method = _method_of(entry)
    payment.verified_at = _now()
    payment.review_note = None
    if earlier:
        payment.review_note = "Customer paid twice for this order. Refund this payment in Cashfree."
    elif order.status == "cancelled":
        payment.review_note = "Paid after the order was cancelled. Refund it in Cashfree."
    if payment.review_note:
        logger.error("Payment %s needs review: %s", payment.gateway_order_id, payment.review_note)
    if order.payment_status not in {"paid", "refunded"}:
        reference = str(entry.get("bank_reference") or entry.get("cf_payment_id") or "")[:64]
        # Confirms the order once and starts the 24-hour clock; a cancelled order stays cancelled.
        mark_paid(order, reference or None, "Payment received")


def _apply_refunds(db: Session, config: CashfreeConfig, order: Order, payment: Payment) -> None:
    refunds = cashfree.get_refunds(config, payment.gateway_order_id)
    refunded = sum(
        _paise(r.get("refund_amount")) or 0 for r in refunds if r.get("refund_status") == "SUCCESS"
    )
    if refunded <= 0:
        return
    if refunded < payment.amount_paise:
        payment.review_note = f"Partly refunded: ₹{refunded / 100:.2f}"
        return
    payment.status = "REFUNDED"
    payment.review_note = None
    db.flush()
    still_paid = db.scalar(
        select(Payment.id).where(Payment.order_id == order.id, Payment.status == "SUCCESS").limit(1)
    )
    if not still_paid:
        order.payment_status = "refunded"


def sync_payment(db: Session, config: CashfreeConfig, order: Order, payment: Payment,
                 *, check_refunds: bool = False) -> None:
    """Ask Cashfree what really happened and record it. The caller holds the lock and commits."""
    if payment.status in SETTLED:
        if check_refunds and payment.status == "SUCCESS":
            _apply_refunds(db, config, order, payment)
        return
    if not payment.gateway_status:  # never created at Cashfree, so it can't have been paid
        return

    remote = cashfree.get_order(config, payment.gateway_order_id)
    entries = _newest_first(cashfree.get_payments(config, payment.gateway_order_id))
    payment.gateway_status = str(remote.get("order_status") or "")[:24] or payment.gateway_status

    success = next(
        (e for e in entries
         if e.get("payment_status") == "SUCCESS" and e.get("is_captured") is not False), None
    )
    if success:
        problem = _mismatch(payment, remote, success)
        if problem is None:
            _settle(db, order, payment, success)
            if check_refunds:
                _apply_refunds(db, config, order, payment)
            return
        logger.error("Payment %s rejected: %s mismatch", payment.gateway_order_id, problem)
        payment.status = "PENDING"
        payment.review_note = f"Money received but the {problem} doesn't match. Check Cashfree."
    else:
        attempts = [e for e in entries if e.get("payment_status") in _ATTEMPT_STATUS]
        pending = next((e for e in attempts if e["payment_status"] == "PENDING"), None)
        current = pending or (attempts[0] if attempts else None)
        if current:
            payment.status = _ATTEMPT_STATUS[current["payment_status"]]
            payment.gateway_payment_id = str(current.get("cf_payment_id") or "")[:64] or None
            payment.method = _method_of(current)
        elif payment.gateway_status == "PAID":
            payment.status = "PENDING"  # the transaction list is briefly behind the order
        elif payment.gateway_status in {"EXPIRED", "TERMINATED"}:
            payment.status = "USER_CANCELLED"
    if order.payment_status not in {"paid", "refunded"} and order.status == "awaiting_payment":
        order.payment_status = _ORDER_STATUS[payment.status]


# ----------------------------------------------------------------------------- checkout
def _checkout_body(order: Order, payment: Payment) -> dict[str, Any]:
    phone = re.sub(r"\D", "", str((order.address or {}).get("phone") or ""))[-10:]
    if len(phone) != 10:
        raise HTTPException(status_code=422,
                            detail="This order needs a valid 10-digit phone number to pay online.")
    return {
        "order_id": payment.gateway_order_id,
        "order_amount": payment.amount_paise / 100,
        "order_currency": payment.currency,
        # Only what Cashfree requires. The customer's name, email and address stay with us.
        "customer_details": {"customer_id": f"ezuser{order.user_id}", "customer_phone": phone},
        "order_meta": {"payment_methods": "upi"},
        # Derived from the row, so a retried request has an identical body.
        "order_expiry_time": (_aware(payment.created_at) + CHECKOUT_LIFETIME)
        .replace(microsecond=0).isoformat(),
    }


def _open_at_gateway(config: CashfreeConfig, order: Order, payment: Payment) -> None:
    body = _checkout_body(order, payment)
    try:
        remote = cashfree.create_order(config, body)
    except CashfreeError as exc:
        if exc.status != 409:
            raise
        # An earlier request got through but its answer was lost: pick that order up.
        remote = cashfree.get_order(config, payment.gateway_order_id)
    session = remote.get("payment_session_id")
    if (
        remote.get("order_id") != payment.gateway_order_id
        or _paise(remote.get("order_amount")) != payment.amount_paise
        or remote.get("order_currency") != payment.currency
        or not isinstance(session, str) or not session or len(session) > 512
    ):
        raise CashfreeError("Created order doesn't match the request")
    payment.session_id = session
    payment.gateway_status = str(remote.get("order_status") or "ACTIVE")[:24]


def _assert_payable(order: Order) -> None:
    if order.status == "cancelled":
        raise HTTPException(status_code=409, detail="This order was cancelled.")


def _gateway_down(db: Session, exc: CashfreeError) -> HTTPException:
    db.rollback()
    logger.warning("Cashfree call failed: %s", exc)
    return HTTPException(status_code=503, detail=UNAVAILABLE)


def start_payment(db: Session, order_id: int) -> tuple[Order, Payment | None]:
    """Open a checkout, or reuse the open one. The amount always comes from the stored order."""
    config = require_config()
    order = lock_order(db, order_id)
    _assert_payable(order)
    if order.payment_status in {"paid", "refunded"}:
        return order, latest_payment(db, order, config.environment)

    payment = latest_payment(db, order, config.environment)
    if payment and payment.gateway_status:
        try:
            sync_payment(db, config, order, payment)
        except CashfreeError as exc:
            raise _gateway_down(db, exc) from exc
        db.commit()
        order = lock_order(db, order_id)
        payment = latest_payment(db, order, config.environment)
        _assert_payable(order)
        # Paid already, or still processing: a second checkout could charge the customer twice.
        if order.payment_status in {"paid", "refunded"} or payment.status == "PENDING":
            return order, payment
        if payment.gateway_status == "ACTIVE" and payment.amount_paise == order.total_paise:
            return order, payment
        payment = None
    elif payment and (
        payment.status != "INITIATED"
        or payment.amount_paise != order.total_paise
        or _now() - _aware(payment.created_at) > CREATE_RETRY_WINDOW
    ):
        if payment.status == "INITIATED":
            payment.status = "FAILED"  # never opened, and no longer safe to reuse
        payment = None

    if payment is None:
        attempt = 1 + (db.scalar(
            select(Payment.attempt).where(Payment.order_id == order.id)
            .order_by(Payment.attempt.desc()).limit(1)
        ) or 0)
        db.add(Payment(
            order_id=order.id, user_id=order.user_id, attempt=attempt,
            environment=config.environment, gateway_order_id=f"{order.code}-{attempt}",
            amount_paise=order.total_paise, currency=CURRENCY, status="INITIATED",
        ))
        # Saved before calling Cashfree, so a crash can't leave a payable order we don't know of.
        db.commit()
        order = lock_order(db, order_id)
        payment = latest_payment(db, order, config.environment)
        _assert_payable(order)

    if not payment.gateway_status:
        try:
            _open_at_gateway(config, order, payment)
        except CashfreeError as exc:
            if exc.rejected:
                payment.status = "FAILED"  # the next try gets a fresh order id
                db.commit()
            raise _gateway_down(db, exc) from exc
    db.commit()
    return order, payment


def verify_payment(db: Session, order_id: int, *, check_refunds: bool = False,
                   ) -> tuple[Order, Payment | None]:
    """Refresh an order's payment from Cashfree. Safe to call as often as needed."""
    config = require_config()
    order = lock_order(db, order_id)
    payment = latest_payment(db, order, config.environment)
    if payment:
        try:
            sync_payment(db, config, order, payment, check_refunds=check_refunds)
        except CashfreeError as exc:
            raise _gateway_down(db, exc) from exc
    db.commit()
    return order, payment


def close_checkout(db: Session, order: Order) -> None:
    """Before cancelling: refuse if money is moving, otherwise stop the checkout being paid.

    Best effort when Cashfree is unreachable. A payment that still slips through is recorded and
    flagged for refund by ``_settle``. The caller holds the lock.
    """
    try:
        config = cashfree.load_config()
    except CashfreeConfigError:
        return
    payment = latest_payment(db, order, config.environment) if config else None
    if not payment or not payment.gateway_status or payment.status in SETTLED:
        return
    try:
        sync_payment(db, config, order, payment)
        if payment.status == "SUCCESS" or payment.status == "PENDING":
            db.commit()
            raise HTTPException(
                status_code=409,
                detail="A payment for this order has gone through or is still processing, "
                       "so it can't be cancelled right now.",
            )
        if payment.gateway_status == "ACTIVE":
            remote = cashfree.terminate_order(config, payment.gateway_order_id)
            payment.gateway_status = str(remote.get("order_status") or "TERMINATED")[:24]
            payment.status = "USER_CANCELLED"
    except CashfreeError as exc:
        logger.warning("Could not close checkout %s: %s", payment.gateway_order_id, exc)


# ----------------------------------------------------------------------------- webhook
def handle_webhook(db: Session, config: CashfreeConfig, event: dict[str, Any]) -> str:
    """Process a signature-checked event. Raises CashfreeError when Cashfree should send it again."""
    data = event.get("data")
    data = data if isinstance(data, dict) else {}
    gateway_order_id = next(
        (part["order_id"] for part in (data.get("order"), data.get("refund"), data.get("auto_refund"))
         if isinstance(part, dict) and isinstance(part.get("order_id"), str)), None
    )
    order_id = db.scalar(
        select(Payment.order_id).where(Payment.gateway_order_id == gateway_order_id,
                                       Payment.environment == config.environment)
    ) if gateway_order_id else None
    if order_id is None:
        return "ignored"  # e.g. the dashboard's test event
    order = lock_order(db, order_id)
    payment = db.scalar(
        select(Payment).where(Payment.gateway_order_id == gateway_order_id)
        .execution_options(populate_existing=True)
    )
    sync_payment(db, config, order, payment, check_refunds="REFUND" in str(event.get("type") or ""))
    db.commit()
    return payment.status
