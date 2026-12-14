"""FastAPI application entry point for EzPrint."""

from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.db_setting import check_db_connection, engine, init_db

logging.basicConfig(
    level=logging.DEBUG if settings.DEBUG else logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("ezprint.api")


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Verify PostgreSQL connectivity on startup and dispose engine on shutdown."""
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
