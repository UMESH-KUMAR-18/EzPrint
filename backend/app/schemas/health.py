"""Pydantic schemas for health and serviceability endpoints."""

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """API health status payload."""

    status: str
    app_name: str
    version: str
    environment: str
    database: str
    database_error: str | None = None


class PinCodeCheckResponse(BaseModel):
    """Pin-code serviceability response payload."""

    pin_code: str
    serviceable: bool
    sla_hours: int = 24
    message: str
    city: str | None = None
    zone_name: str | None = None
