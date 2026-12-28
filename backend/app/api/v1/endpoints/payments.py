"""Cashfree checkout, verification and webhook endpoints."""

import json
import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from app.core import cashfree, payments
from app.core.cashfree import CashfreeConfigError, CashfreeError
from app.core.commerce import order_out
from app.core.db_setting import get_db
from app.core.deps import get_current_user
from app.models.order import Order
from app.models.payment import Payment
from app.models.user import User
from app.schemas.commerce import CheckoutOut, PaymentStateOut

router = APIRouter(tags=["Payments"])
logger = logging.getLogger(__name__)
MAX_WEBHOOK_BYTES = 256 * 1024


def _check_owner(db: Session, user: User, order_id: int) -> None:
    order = db.get(Order, order_id)
    if not order or order.user_id != user.id:
        raise HTTPException(status_code=404, detail="Order not found.")


def _state(order: Order, payment: Payment | None, with_checkout: bool = False) -> PaymentStateOut:
    checkout = None
    if (
        with_checkout and payment and payment.session_id and payment.gateway_status == "ACTIVE"
        and payment.status not in {"SUCCESS", "REFUNDED", "PENDING"}
        and order.payment_status not in {"paid", "refunded"}
    ):
        checkout = CheckoutOut(environment=payment.environment, session_id=payment.session_id,
                               gateway_order_id=payment.gateway_order_id)
    return PaymentStateOut(order=order_out(order), attempt_status=payment.status if payment else None,
                           checkout=checkout)


@router.post("/orders/{order_id}/payment/start", response_model=PaymentStateOut,
             summary="Open (or reopen) the Cashfree checkout for an order")
def start(order_id: int, user: User = Depends(get_current_user),
          db: Session = Depends(get_db)) -> PaymentStateOut:
    _check_owner(db, user, order_id)
    return _state(*payments.start_payment(db, order_id), with_checkout=True)


@router.post("/orders/{order_id}/payment/verify", response_model=PaymentStateOut,
             summary="Check an order's payment with Cashfree")
def verify(order_id: int, user: User = Depends(get_current_user),
           db: Session = Depends(get_db)) -> PaymentStateOut:
    _check_owner(db, user, order_id)
    return _state(*payments.verify_payment(db, order_id))


async def _raw_body(request: Request) -> bytes:
    """The exact bytes Cashfree signed. Read here so the handler can run in a worker thread."""
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > MAX_WEBHOOK_BYTES:
            raise HTTPException(status_code=413, detail="Payload too large.")
    return bytes(body)


@router.post("/payments/cashfree/webhook", summary="Cashfree payment and refund notifications")
def webhook(
    body: bytes = Depends(_raw_body),
    x_webhook_signature: str = Header(default=""),
    x_webhook_timestamp: str = Header(default=""),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    try:
        config = cashfree.load_config()
    except CashfreeConfigError as exc:
        logger.error("Webhook refused, Cashfree configuration error: %s", exc)
        config = None
    if config is None:
        raise HTTPException(status_code=503, detail="Payments are not configured.")
    if not cashfree.valid_signature(config, x_webhook_timestamp, body, x_webhook_signature):
        logger.warning("Cashfree webhook with an invalid signature was refused")
        raise HTTPException(status_code=401, detail="Invalid signature.")
    try:
        event = json.loads(body)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON.") from exc
    if not isinstance(event, dict):
        raise HTTPException(status_code=400, detail="Invalid payload.")
    try:
        return {"result": payments.handle_webhook(db, config, event)}
    except CashfreeError as exc:
        db.rollback()
        logger.warning("Webhook could not be verified, asking Cashfree to retry: %s", exc)
        raise HTTPException(status_code=503, detail="Try again.") from exc
