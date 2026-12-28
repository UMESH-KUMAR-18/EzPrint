"""Cashfree Payment Gateway: configuration, HTTP client and webhook signatures.

Nothing here touches the database. Every Sandbox/Production difference lives in ``load_config``.
Docs: https://www.cashfree.com/docs/api-reference/payments/latest/overview
"""

from __future__ import annotations

import base64
from dataclasses import dataclass, field
import hashlib
import hmac
import logging
import re
from typing import Any
import uuid

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

BASE_URLS = {
    "SANDBOX": "https://sandbox.cashfree.com/pg",
    "PRODUCTION": "https://api.cashfree.com/pg",
}
TIMEOUT = httpx.Timeout(10.0, connect=5.0)


class CashfreeConfigError(Exception):
    """CASHFREE_* settings are incomplete or contradictory. The message never contains a secret."""


class CashfreeError(Exception):
    """A call to Cashfree failed. ``status`` is None when no usable answer arrived."""

    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status

    @property
    def rejected(self) -> bool:
        """Cashfree definitely refused the request, so repeating it unchanged can't help."""
        return self.status is not None and 400 <= self.status < 500 and self.status not in {408, 429}


@dataclass(frozen=True)
class CashfreeConfig:
    environment: str
    client_id: str
    api_version: str
    client_secret: str = field(repr=False)
    webhook_secret: str = field(default="", repr=False)

    @property
    def base_url(self) -> str:
        return BASE_URLS[self.environment]


def load_config() -> CashfreeConfig | None:
    """The active configuration, or None when Cashfree isn't set up at all.

    Anything in between raises: a half-finished setup must never fall back to another environment
    or to unverified payments.
    """
    environment = settings.CASHFREE_ENV.strip().upper()
    client_id = settings.CASHFREE_CLIENT_ID.strip()
    client_secret = settings.CASHFREE_CLIENT_SECRET.strip()
    version = settings.CASHFREE_API_VERSION.strip()
    if not (environment or client_id or client_secret):
        return None
    if environment not in BASE_URLS:
        raise CashfreeConfigError("CASHFREE_ENV must be SANDBOX or PRODUCTION.")
    if not client_id or not client_secret:
        raise CashfreeConfigError("CASHFREE_CLIENT_ID and CASHFREE_CLIENT_SECRET are both required.")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", version):
        raise CashfreeConfigError("CASHFREE_API_VERSION must be a date such as 2026-01-01.")
    # Cashfree marks its keys, e.g. cfsk_ma_test_... and cfsk_ma_prod_...
    if environment == "PRODUCTION" and "_test_" in client_secret:
        raise CashfreeConfigError("CASHFREE_ENV is PRODUCTION but the secret is a Sandbox key.")
    if environment == "SANDBOX" and "_prod_" in client_secret:
        raise CashfreeConfigError("CASHFREE_ENV is SANDBOX but the secret is a Production key.")
    # Test payments on the live server would let anyone order without paying.
    if environment == "SANDBOX" and settings.APP_ENV.strip().lower() in {"production", "prod", "live"}:
        raise CashfreeConfigError("CASHFREE_ENV can't be SANDBOX when APP_ENV is production.")
    return CashfreeConfig(environment=environment, client_id=client_id, api_version=version,
                          client_secret=client_secret,
                          webhook_secret=settings.CASHFREE_WEBHOOK_SECRET.strip())


def log_status() -> None:
    """Say at startup which payment mode is live."""
    try:
        config = load_config()
    except CashfreeConfigError as exc:
        logger.error("Online payments are OFF until this is fixed: %s", exc)
        return
    logger.info("Cashfree payments: %s", config.environment if config else "not configured")


# ----------------------------------------------------------------------------- API calls
def _request(config: CashfreeConfig, method: str, path: str, *, body: dict | None = None,
             idempotency_key: str | None = None) -> Any:
    headers = {
        "x-client-id": config.client_id,
        "x-client-secret": config.client_secret,
        "x-api-version": config.api_version,
        "Accept": "application/json",
    }
    if idempotency_key:
        headers["x-idempotency-key"] = idempotency_key
    try:
        response = httpx.request(method, f"{config.base_url}{path}", json=body, headers=headers,
                                 timeout=TIMEOUT)
    except httpx.HTTPError as exc:
        raise CashfreeError(f"{method} {path}: {type(exc).__name__}") from exc
    try:
        data = response.json()
    except ValueError:
        data = None
    if not response.is_success:
        code = data.get("code") if isinstance(data, dict) else None
        raise CashfreeError(f"{method} {path}: HTTP {response.status_code} ({code or 'no code'})",
                            response.status_code)
    if data is None:
        raise CashfreeError(f"{method} {path}: response was not JSON")
    return data


def create_order(config: CashfreeConfig, body: dict[str, Any]) -> dict[str, Any]:
    # The same order id always sends the same key, so a retry after a timeout is safe.
    key = str(uuid.uuid5(uuid.NAMESPACE_URL, f"ezprint:{config.environment}:{body['order_id']}"))
    return _request(config, "POST", "/orders", body=body, idempotency_key=key)


def get_order(config: CashfreeConfig, order_id: str) -> dict[str, Any]:
    return _request(config, "GET", f"/orders/{order_id}")


def get_payments(config: CashfreeConfig, order_id: str) -> list[dict[str, Any]]:
    data = _request(config, "GET", f"/orders/{order_id}/payments")
    if not isinstance(data, list):
        raise CashfreeError("Payments response was not a list")
    return data


def get_refunds(config: CashfreeConfig, order_id: str) -> list[dict[str, Any]]:
    data = _request(config, "GET", f"/orders/{order_id}/refunds")
    if not isinstance(data, list):
        raise CashfreeError("Refunds response was not a list")
    return data


def terminate_order(config: CashfreeConfig, order_id: str) -> dict[str, Any]:
    return _request(config, "PATCH", f"/orders/{order_id}", body={"order_status": "TERMINATED"})


# ----------------------------------------------------------------------------- webhooks
def signature_for(secret: str, timestamp: str, raw_body: bytes) -> str:
    digest = hmac.new(secret.encode(), timestamp.encode() + raw_body, hashlib.sha256).digest()
    return base64.b64encode(digest).decode()


def valid_signature(config: CashfreeConfig, timestamp: str, raw_body: bytes, signature: str) -> bool:
    """Cashfree signs with the client secret. CASHFREE_WEBHOOK_SECRET is an optional second key."""
    if not timestamp or not signature:
        return False
    secrets = [s for s in (config.client_secret, config.webhook_secret) if s]
    return any(
        hmac.compare_digest(signature_for(s, timestamp, raw_body).encode(), signature.encode())
        for s in secrets
    )
