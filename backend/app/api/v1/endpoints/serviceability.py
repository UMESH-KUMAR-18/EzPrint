"""Pin-code serviceability verification endpoint for 24-hour SLA gating."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.db_setting import get_db
from app.models.pincode import ServiceablePinCode
from app.schemas.health import PinCodeCheckResponse

router = APIRouter(prefix="/serviceability", tags=["Serviceability"])


@router.get(
    "/check/{pin_code}",
    response_model=PinCodeCheckResponse,
    summary="Check whether a delivery pin code is active for 24-hour SLA",
)
def check_pin_code_serviceability(
    pin_code: str,
    db: Session = Depends(get_db),
) -> PinCodeCheckResponse:
    """Validate a customer's pin code against active PostgreSQL service zones."""
    normalized = pin_code.strip()
    try:
        record = db.scalar(
            select(ServiceablePinCode).where(ServiceablePinCode.pin_code == normalized)
        )
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database unavailable while verifying pin code: {exc.__class__.__name__}",
        ) from exc

    if record and record.is_active:
        return PinCodeCheckResponse(
            pin_code=normalized,
            serviceable=True,
            message=f"Service available in {record.city}. Guaranteed 24-hour delivery.",
            city=record.city,
            zone_name=record.zone_name,
        )

    return PinCodeCheckResponse(
        pin_code=normalized,
        serviceable=False,
        message="We're expanding here soon! 24-hour delivery isn't live in this area yet.",
        city=record.city if record else None,
    )
