"""Delivery-area checks: is a map point inside an active zone, and are we taking orders?

Everything runs on our own server with plain geometry, so there is no paid map API involved.
"""

from math import asin, cos, radians, sin, sqrt
from typing import Any, Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.zone import DeliverySettings, ServiceZone
from app.schemas.commerce import DeliveryCheckOut

EARTH_RADIUS_KM = 6371.0088

DEFAULT_PAUSE_MESSAGE = "We’re not taking new orders right now. Please check back soon."

ORDER_BLOCKED = {
    "no_pin": "Pin this address on the map before ordering.",
    "outside": "We don’t deliver to this address yet. Choose an address inside our delivery area.",
}


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance between two points, in kilometres."""
    d_lat = radians(lat2 - lat1)
    d_lng = radians(lng2 - lng1)
    a = sin(d_lat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(d_lng / 2) ** 2
    return 2 * EARTH_RADIUS_KM * asin(sqrt(a))


def point_in_polygon(lat: float, lng: float, points: Iterable[Any]) -> bool:
    """Ray casting on [lat, lng] vertices (fine at city scale, where the earth is flat enough)."""
    vertices = [(float(p[0]), float(p[1])) for p in points]
    inside = False
    j = len(vertices) - 1
    for i, (yi, xi) in enumerate(vertices):
        yj, xj = vertices[j]
        if (yi > lat) != (yj > lat):
            x_cross = (xj - xi) * (lat - yi) / (yj - yi) + xi
            if lng < x_cross:
                inside = not inside
        j = i
    return inside


def zone_contains(zone: ServiceZone, lat: float, lng: float) -> bool:
    if zone.kind == "circle":
        if zone.center_lat is None or zone.center_lng is None or not zone.radius_km:
            return False
        return haversine_km(zone.center_lat, zone.center_lng, lat, lng) <= zone.radius_km
    if zone.kind == "polygon":
        return len(zone.points or []) >= 3 and point_in_polygon(lat, lng, zone.points)
    return False


def get_delivery_settings(db: Session) -> DeliverySettings:
    """The single settings row, created on first use."""
    row = db.get(DeliverySettings, 1)
    if row is None:
        row = DeliverySettings(id=1, paused=False)
        db.add(row)
        db.flush()
    return row


class DeliveryChecker:
    """Loads zones and settings once, then answers many point checks (e.g. a list of addresses)."""

    def __init__(self, db: Session) -> None:
        self.settings = get_delivery_settings(db)
        self.zones = list(
            db.scalars(
                select(ServiceZone).where(ServiceZone.is_active.is_(True)).order_by(ServiceZone.id)
            )
        )

    def check(self, lat: float | None, lng: float | None) -> DeliveryCheckOut:
        if lat is None or lng is None:
            return DeliveryCheckOut(
                serviceable=False,
                reason="no_pin",
                title="Pin this address on the map",
                message="Set the exact location so we can check delivery.",
            )
        zone = next((z for z in self.zones if zone_contains(z, lat, lng)), None)
        if zone is None:
            return DeliveryCheckOut(
                serviceable=False,
                reason="outside",
                title="We don’t deliver here yet",
                message="You can still explore services and check prices. Ordering opens as soon as we reach this area.",
            )
        if self.settings.paused:
            return DeliveryCheckOut(
                serviceable=False,
                reason="paused",
                title="Taking a short break",
                message=(self.settings.pause_message or "").strip() or DEFAULT_PAUSE_MESSAGE,
                zone_name=zone.name,
            )
        return DeliveryCheckOut(
            serviceable=True,
            reason="ok",
            title="24-hour delivery available",
            message="Printed and delivered to your door within 24 hours.",
            zone_name=zone.name,
        )


def check_location(db: Session, lat: float | None, lng: float | None) -> DeliveryCheckOut:
    return DeliveryChecker(db).check(lat, lng)
