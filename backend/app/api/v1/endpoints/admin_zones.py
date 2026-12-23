"""Admin control of where we deliver: shop location, map zones and the pause switch."""

from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db_setting import get_db
from app.core.deps import require_admin
from app.core.zones import get_delivery_settings
from app.models.user import User
from app.models.zone import DeliverySettings, ServiceZone

router = APIRouter(prefix="/admin", tags=["Admin · Service areas"])


class DeliverySettingsIn(BaseModel):
    shop_lat: float | None = Field(default=None, ge=-90, le=90)
    shop_lng: float | None = Field(default=None, ge=-180, le=180)
    paused: bool = False
    pause_message: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def _pair(self) -> "DeliverySettingsIn":
        if (self.shop_lat is None) != (self.shop_lng is None):
            raise ValueError("Set both latitude and longitude for the shop.")
        return self


class ZoneIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    kind: Literal["circle", "polygon"]
    center_lat: float | None = Field(default=None, ge=-90, le=90)
    center_lng: float | None = Field(default=None, ge=-180, le=180)
    radius_km: float | None = Field(default=None, gt=0, le=50)
    points: list[list[float]] = Field(default_factory=list, max_length=300)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def _strip(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Give the area a name.")
        return value

    @model_validator(mode="after")
    def _shape(self) -> "ZoneIn":
        if self.kind == "circle":
            if self.center_lat is None or self.center_lng is None or self.radius_km is None:
                raise ValueError("A circle needs a centre and a radius.")
            self.points = []
        else:
            if len(self.points) < 3:
                raise ValueError("Draw at least 3 points for an area.")
            for point in self.points:
                if len(point) != 2 or not (-90 <= point[0] <= 90 and -180 <= point[1] <= 180):
                    raise ValueError("Each point must be [latitude, longitude].")
            self.center_lat = self.center_lng = self.radius_km = None
        return self


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _settings_dict(row: DeliverySettings) -> dict[str, Any]:
    return {
        "shop_lat": row.shop_lat,
        "shop_lng": row.shop_lng,
        "paused": row.paused,
        "pause_message": row.pause_message,
        "updated_at": _iso(row.updated_at),
    }


def _zone_dict(row: ServiceZone) -> dict[str, Any]:
    return {
        "id": row.id,
        "name": row.name,
        "kind": row.kind,
        "center_lat": row.center_lat,
        "center_lng": row.center_lng,
        "radius_km": row.radius_km,
        "points": row.points or [],
        "is_active": row.is_active,
        "updated_at": _iso(row.updated_at),
    }


def _zone(db: Session, zone_id: int) -> ServiceZone:
    zone = db.get(ServiceZone, zone_id)
    if not zone:
        raise HTTPException(status_code=404, detail="Area not found.")
    return zone


@router.get("/delivery", summary="Shop location, pause switch and all service zones")
def delivery_overview(
    _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> dict[str, Any]:
    settings_row = get_delivery_settings(db)
    db.commit()
    zones = db.scalars(select(ServiceZone).order_by(ServiceZone.id))
    return {"settings": _settings_dict(settings_row), "zones": [_zone_dict(z) for z in zones]}


@router.put("/delivery/settings", summary="Update shop location or pause new orders")
def update_delivery_settings(
    payload: DeliverySettingsIn,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    row = get_delivery_settings(db)
    row.shop_lat = payload.shop_lat
    row.shop_lng = payload.shop_lng
    row.paused = payload.paused
    row.pause_message = (payload.pause_message or "").strip() or None
    db.commit()
    db.refresh(row)
    return _settings_dict(row)


@router.post("/zones", status_code=status.HTTP_201_CREATED, summary="Add a delivery area")
def create_zone(
    payload: ZoneIn, _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> dict[str, Any]:
    zone = ServiceZone(**payload.model_dump())
    db.add(zone)
    db.commit()
    db.refresh(zone)
    return _zone_dict(zone)


@router.put("/zones/{zone_id}", summary="Edit, resize or pause a delivery area")
def update_zone(
    zone_id: int,
    payload: ZoneIn,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    zone = _zone(db, zone_id)
    for key, value in payload.model_dump().items():
        setattr(zone, key, value)
    db.commit()
    db.refresh(zone)
    return _zone_dict(zone)


@router.delete("/zones/{zone_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_zone(
    zone_id: int, _: User = Depends(require_admin), db: Session = Depends(get_db)
) -> None:
    db.delete(_zone(db, zone_id))
    db.commit()
