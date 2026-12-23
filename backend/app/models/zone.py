"""Map-based delivery areas drawn in the admin panel, plus the shop's delivery switches."""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, Float, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db_setting import Base
from app.models.user import utc_now


class ServiceZone(Base):
    """An area we deliver to: a circle around a point, or a polygon drawn on the map."""

    __tablename__ = "service_zones"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    # "circle" (center + radius_km) | "polygon" (points = [[lat, lng], ...])
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    center_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    center_lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    radius_km: Mapped[float | None] = mapped_column(Float, nullable=True)
    points: Mapped[list[Any]] = mapped_column(JSON, default=list, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )


class DeliverySettings(Base):
    """Single row (id = 1): where the shop is, and whether new orders are paused."""

    __tablename__ = "delivery_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    shop_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    shop_lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    paused: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    pause_message: Mapped[str | None] = mapped_column(String(200), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )
