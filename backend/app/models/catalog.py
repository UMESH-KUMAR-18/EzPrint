"""Admin-managed storefront content: dashboard banners and print services."""

from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db_setting import Base
from app.models.user import utc_now


class Banner(Base):
    """A dashboard slideshow banner, optionally targeted to specific pin codes."""

    __tablename__ = "banners"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str | None] = mapped_column(String(120), nullable=True)
    subtitle: Mapped[str | None] = mapped_column(String(200), nullable=True)
    image_url: Mapped[str] = mapped_column(String(1024), nullable=False)
    cta_label: Mapped[str | None] = mapped_column(String(40), nullable=True)
    # "none" | "service" (action_value = service slug) | "url" (action_value = https URL)
    action_type: Mapped[str] = mapped_column(String(16), default="none", nullable=False)
    action_value: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    # Empty list = shown in every area; otherwise only for these pin codes.
    pin_codes: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class Service(Base):
    """A print service offered in the app (rates are editable from the admin panel)."""

    __tablename__ = "services"

    slug: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    tagline: Mapped[str] = mapped_column(String(160), nullable=False)
    # "pdf" | "image" | "none" (e.g. scanning is picked up from the doorstep)
    upload_kind: Mapped[str] = mapped_column(String(10), nullable=False)
    badge: Mapped[str | None] = mapped_column(String(24), nullable=True)
    pricing: Mapped[dict[str, float]] = mapped_column(JSON, default=dict, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
