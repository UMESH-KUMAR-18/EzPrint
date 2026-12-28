"""Payment attempts made through the Cashfree payment gateway."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db_setting import Base
from app.models.user import utc_now


class Payment(Base):
    """One Cashfree order opened to pay for one EzPrint order.

    A customer can retry inside the same Cashfree order while it is active. A new row is only made
    once the previous one can no longer be paid. ``Order.payment_status`` stays the summary the rest
    of the app reads; this table is the audit trail behind it.
    """

    __tablename__ = "payments"
    __table_args__ = (
        UniqueConstraint("order_id", "attempt", name="uq_payments_order_attempt"),
        CheckConstraint("amount_paise > 0", name="ck_payments_amount_positive"),
        CheckConstraint(
            "status IN ('INITIATED','PENDING','SUCCESS','FAILED','USER_CANCELLED','REFUNDED')",
            name="ck_payments_status",
        ),
        CheckConstraint("environment IN ('SANDBOX','PRODUCTION')", name="ck_payments_environment"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    attempt: Mapped[int] = mapped_column(Integer, nullable=False)
    environment: Mapped[str] = mapped_column(String(10), nullable=False)
    # The order_id we send to Cashfree, e.g. "EZ7KQ2MP-1".
    gateway_order_id: Mapped[str] = mapped_column(String(45), unique=True, nullable=False)
    # Cashfree's cf_payment_id for the transaction behind the current status.
    gateway_payment_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    # Opens the checkout for this one Cashfree order. Never logged.
    session_id: Mapped[str | None] = mapped_column(String(512), nullable=True)
    # Cashfree's order_status (ACTIVE | PAID | EXPIRED | TERMINATED ...); None until created there.
    gateway_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    amount_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="INR", nullable=False)
    method: Mapped[str | None] = mapped_column(String(32), nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="INITIATED", index=True, nullable=False)
    # Set when a person must act, e.g. a payment that arrived after the order was cancelled.
    review_note: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
