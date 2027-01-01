"""Schemas for the storefront: services, banners, uploads, addresses, quotes and orders."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

PIN_PATTERN = r"^[1-9][0-9]{5}$"
PHONE_PATTERN = r"^\+?[0-9]{10,13}$"


# ----------------------------------------------------------------------------- services
class ServiceOut(BaseModel):
    slug: str
    name: str
    tagline: str
    upload_kind: Literal["pdf", "image", "any", "none"]
    badge: str | None
    max_files: int
    options: list[dict[str, Any]]
    pricing: dict[str, float]
    rate_card: list[dict[str, str]] = Field(default_factory=list)
    is_active: bool
    # Home-screen section and order-screen copy (see catalog.SERVICE_DEFINITIONS).
    category: Literal["everyday", "business"] = "everyday"
    # Listed on the home dashboard; every service is always listed on the Services tab.
    show_on_home: bool = False
    upload_hint: str | None = None
    notes_hint: str | None = None
    upload_prefers: Literal["pdf", "image"] | None = None
    # Cheapest orderable item, shown as "from ₹2" (price_unit e.g. "per page").
    price_from: str | None = None
    price_unit: str | None = None


class AppConfigOut(BaseModel):
    brand_name: str
    support_email: str | None = None
    support_phone: str | None = None
    support_hours: str | None = None
    max_upload_mb: int
    # Word uploads need LibreOffice on the server to become a printable PDF.
    accepts_word: bool = False
    # Where the map opens when the customer's own location isn't available (the shop).
    map_center: dict[str, float] | None = None


class BannerOut(BaseModel):
    id: int
    title: str | None
    subtitle: str | None
    image_url: str
    cta_label: str | None
    action_type: str
    action_value: str | None


# ----------------------------------------------------------------------------- uploads
class PresignRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    content_type: str = Field(min_length=3, max_length=100)
    size_bytes: int = Field(gt=0)
    kind: Literal["document", "image"]


class UploadOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    kind: str
    filename: str
    content_type: str
    size_bytes: int | None
    page_count: int | None
    status: str
    # Documents only, once uploaded: opens page pictures at /uploads/preview/{token}. Expires.
    preview_token: str | None = None


class PresignResponse(BaseModel):
    upload: UploadOut
    upload_url: str
    method: str
    headers: dict[str, str]


# ----------------------------------------------------------------------------- addresses
# ----------------------------------------------------------------------------- delivery
class DeliveryCheckOut(BaseModel):
    """Can we deliver to this point right now, and what should the customer be told?"""

    serviceable: bool
    reason: Literal["ok", "outside", "paused", "no_pin"]
    title: str
    message: str
    zone_name: str | None = None


class LocationCheckIn(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class AddressIn(BaseModel):
    label: str = Field(default="Home", min_length=1, max_length=20)
    full_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(pattern=PHONE_PATTERN)
    line1: str = Field(min_length=3, max_length=200)
    line2: str | None = Field(default=None, max_length=200)
    landmark: str | None = Field(default=None, max_length=120)
    city: str = Field(min_length=2, max_length=100)
    state: str = Field(min_length=2, max_length=100)
    pin_code: str = Field(pattern=PIN_PATTERN)
    # Exact doorstep from the map pin; delivery areas are checked against this point.
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    is_default: bool = False

    @model_validator(mode="after")
    def _both_coordinates(self) -> "AddressIn":
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Send both latitude and longitude for the map pin.")
        return self

    @field_validator("label", "full_name", "line1", "city", "state", "line2", "landmark")
    @classmethod
    def _strip(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


class AddressOut(AddressIn):
    model_config = ConfigDict(from_attributes=True)

    id: int
    serviceable: bool = False
    delivery: DeliveryCheckOut | None = None


# ----------------------------------------------------------------------------- quotes
class QuoteFileIn(BaseModel):
    upload_id: str | None = None
    page_count: int | None = Field(default=None, ge=1, le=2000)


class QuoteRequest(BaseModel):
    service_slug: str
    preferences: dict[str, Any] = Field(default_factory=dict)
    files: list[QuoteFileIn] = Field(default_factory=list)


class QuoteLine(BaseModel):
    label: str
    amount: int


class QuoteOut(BaseModel):
    lines: list[QuoteLine]
    subtotal: int
    delivery_fee: int
    delivery_label: str
    free_delivery_above: int | None
    total: int
    summary: str
    currency: str = "INR"
    preferences: dict[str, Any] = Field(default_factory=dict)
    # Readable chips for the chosen options, e.g. ["Colour", "Double-sided", "2 copies"].
    preference_labels: list[str] = Field(default_factory=list)


# ----------------------------------------------------------------------------- orders
class OrderCreate(BaseModel):
    service_slug: str
    preferences: dict[str, Any] = Field(default_factory=dict)
    upload_ids: list[str] = Field(default_factory=list, max_length=30)
    address_id: int
    notes: str | None = Field(default=None, max_length=500)


class PaymentConfirmRequest(BaseModel):
    reference: str | None = Field(default=None, max_length=64)


class PaymentInfo(BaseModel):
    provider: Literal["cashfree", "upi"]
    environment: str | None = None  # Cashfree only: SANDBOX or PRODUCTION
    upi_url: str | None
    payee_vpa: str | None
    payee_name: str
    amount: int
    configured: bool
    dev_simulation: bool


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    service_slug: str
    service_name: str
    preferences: dict[str, Any]
    files: list[dict[str, Any]]
    address: dict[str, Any]
    pin_code: str
    quote: dict[str, Any]
    total_paise: int
    status: str
    payment_status: str
    payment_ref: str | None
    status_history: list[dict[str, Any]]
    notes: str | None
    sla_deadline: datetime | None
    created_at: datetime
    payment: PaymentInfo | None = None
    preference_labels: list[str] = Field(default_factory=list)


class CheckoutOut(BaseModel):
    """What the app needs to open the Cashfree checkout. Contains no credentials."""

    environment: str
    session_id: str
    gateway_order_id: str


class PaymentStateOut(BaseModel):
    order: OrderOut
    attempt_status: str | None
    checkout: CheckoutOut | None = None
