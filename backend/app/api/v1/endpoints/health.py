"""Health check endpoints for API and PostgreSQL verification."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db_setting import check_db_connection, get_db
from app.schemas.health import HealthResponse

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("", response_model=HealthResponse, summary="Service and database health check")
def health_check() -> HealthResponse:
    """Return API status and non-blocking PostgreSQL connection status."""
    db_ok, db_error = check_db_connection()
    return HealthResponse(
        status="ok",
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.APP_ENV,
        database="connected" if db_ok else "disconnected",
        database_error=db_error,
    )


@router.get("/db", summary="Strict PostgreSQL connectivity check")
def database_health_check(db: Session = Depends(get_db)) -> dict[str, str]:
    """Execute a live query against PostgreSQL via the configured session."""
    try:
        db.execute(text("SELECT 1"))
        return {"database": "connected"}
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"PostgreSQL connection failed: {exc.__class__.__name__}",
        ) from exc
