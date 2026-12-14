"""Pin-code serviceability ORM model for geographic SLA control."""

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db_setting import Base


class ServiceablePinCode(Base):
    """Represents an active or inactive delivery pin code controlled by Admins."""

    __tablename__ = "serviceable_pin_codes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    pin_code: Mapped[str] = mapped_column(String(12), unique=True, index=True, nullable=False)
    city: Mapped[str] = mapped_column(String(100), nullable=False)
    zone_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
