"""PostgreSQL database engine, session factory, and connection helpers."""

from collections.abc import Generator
import logging

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy ORM models."""


engine = create_engine(
    settings.sqlalchemy_database_url,
    pool_pre_ping=True,
    pool_size=settings.DB_POOL_SIZE,
    max_overflow=settings.DB_MAX_OVERFLOW,
    pool_timeout=settings.DB_POOL_TIMEOUT,
    echo=settings.DB_ECHO,
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
    class_=Session,
)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped PostgreSQL session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_db_connection() -> tuple[bool, str | None]:
    """Verify PostgreSQL connectivity using a lightweight SELECT 1 query."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return True, None
    except SQLAlchemyError as exc:
        logger.warning("PostgreSQL connection check failed: %s", exc)
        return False, str(exc.__class__.__name__)


def _add_missing_columns() -> None:
    """Add columns introduced after a table was first created (create_all never alters)."""
    additions = {
        "users": {
            "phone": "VARCHAR(20)",
            "is_admin": "BOOLEAN NOT NULL DEFAULT FALSE",
        },
        "addresses": {
            "latitude": "DOUBLE PRECISION",
            "longitude": "DOUBLE PRECISION",
        },
        "orders": {
            "items": "JSON",
        },
    }
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    with engine.begin() as connection:
        for table, columns in additions.items():
            if table not in tables:
                continue
            present = {column["name"] for column in inspector.get_columns(table)}
            for name, ddl in columns.items():
                if name not in present:
                    logger.info("Adding column %s.%s", table, name)
                    connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))


def init_db() -> None:
    """Create database tables registered on Base.metadata if reachable, then seed defaults."""
    # Import models here so Base.metadata includes all mapped tables.
    from app import models  # noqa: F401
    from app.core.commerce import seed_defaults

    _add_missing_columns()
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_defaults(db)
