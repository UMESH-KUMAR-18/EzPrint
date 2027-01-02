"""Customer addresses, uploaded files, and print orders."""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db_setting import Base
from app.models.user import utc_now


class Address(Base):
    """A saved delivery address. The contact phone lives here (no SMS OTP at signup)."""

    __tablename__ = "addresses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    label: Mapped[str] = mapped_column(String(20), default="Home", nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone: Mapped[str] = mapped_column(String(20), nullable=False)
    line1: Mapped[str] = mapped_column(String(200), nullable=False)
    line2: Mapped[str | None] = mapped_column(String(200), nullable=True)
    landmark: Mapped[str | None] = mapped_column(String(120), nullable=True)
    city: Mapped[str] = mapped_column(String(100), nullable=False)
    state: Mapped[str] = mapped_column(String(100), nullable=False)
    pin_code: Mapped[str] = mapped_column(String(12), index=True, nullable=False)
    # Map pin for the exact doorstep (checked against the admin's delivery zones).
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class Upload(Base):
    """A file uploaded directly to object storage via a pre-signed URL."""

    __tablename__ = "uploads"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    # "document" | "image" | "banner"
    kind: Mapped[str] = mapped_column(String(12), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False, unique=True)
    size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    page_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # "pending" until the bytes land in storage, then "uploaded"
    status: Mapped[str] = mapped_column(String(12), default="pending", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class Order(Base):
    """A print order. Prices are stored in paise to avoid floating-point drift."""

    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(16), unique=True, index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    service_slug: Mapped[str] = mapped_column(String(40), nullable=False)
    service_name: Mapped[str] = mapped_column(String(80), nullable=False)
    preferences: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    files: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    # One entry per service in the order (see commerce.order_items). NULL on orders placed before
    # the cart existed; the columns above describe those, and the first service of newer ones.
    items: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, nullable=True)
    address: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    pin_code: Mapped[str] = mapped_column(String(12), index=True, nullable=False)
    quote: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    total_paise: Mapped[int] = mapped_column(Integer, nullable=False)
    # awaiting_payment -> confirmed -> printing -> out_for_delivery -> delivered | cancelled
    status: Mapped[str] = mapped_column(String(24), default="awaiting_payment", index=True)
    # pending -> verifying (customer says paid) -> paid | failed | refunded
    payment_status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    payment_ref: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status_history: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON, default=list, nullable=False
    )
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    sla_deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )
