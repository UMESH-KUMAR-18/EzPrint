"""FastAPI application entry point for EzPrint."""

from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from pathlib import Path

from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import api_router
from app.core.cashfree import log_status as log_payment_status
from app.core.config import settings
from app.core.db_setting import check_db_connection, engine, init_db
from app.core.storage import MEDIA_DIR

ADMIN_UI_DIR = Path(__file__).resolve().parent / "admin_ui"

logging.basicConfig(
    level=logging.DEBUG if settings.DEBUG else logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("ezprint.api")


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Verify PostgreSQL connectivity on startup and dispose engine on shutdown."""
    log_payment_status()
    db_ok, db_error = check_db_connection()
    if db_ok:
        logger.info("PostgreSQL connection established (%s:%s/%s).",
                    settings.POSTGRES_HOST, settings.POSTGRES_PORT, settings.POSTGRES_DB)
        init_db()
    else:
        logger.warning(
            "PostgreSQL not connected yet (%s). Update .env credentials and ensure PostgreSQL is running.",
            db_error,
        )
    yield
    engine.dispose()


def create_application() -> FastAPI:
    """Construct and configure the FastAPI application."""
    application = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description="On-demand document printing & 24-hour doorstep delivery API",
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url=f"{settings.API_V1_PREFIX}/openapi.json",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(api_router, prefix=settings.API_V1_PREFIX)

    # Public media (banner images) for the local development store.
    public_media = MEDIA_DIR / "public"
    public_media.mkdir(parents=True, exist_ok=True)
    application.mount("/media", StaticFiles(directory=public_media), name="media")

    # Operations admin panel (static single-page app talking to /api/v1/admin).
    @application.get("/admin", include_in_schema=False)
    def admin_redirect() -> RedirectResponse:
        return RedirectResponse(url="/admin/")

    application.mount(
        "/admin", StaticFiles(directory=ADMIN_UI_DIR, html=True), name="admin-ui"
    )

    @application.get("/", tags=["Root"])
    def root() -> dict[str, str]:
        return {
            "service": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "docs": "/docs",
            "health": f"{settings.API_V1_PREFIX}/health",
        }

    return application


app = create_application()
