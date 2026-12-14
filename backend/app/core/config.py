"""Application settings loaded from the project root .env file."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL

BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    """Centralized application and database settings."""

    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # Application
    APP_NAME: str = "EzPrint API"
    APP_VERSION: str = "0.1.0"
    APP_ENV: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"
    BACKEND_HOST: str = "0.0.0.0"
    BACKEND_PORT: int = 8000
    CORS_ORIGINS: str = "*"

    # PostgreSQL Credentials
    POSTGRES_HOST: str = "localhost"
    POSTGRES_PORT: int = 5432
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = ""
    POSTGRES_DB: str = "ezprint_db"
    DATABASE_URL: str = ""

    # SQLAlchemy Pool
    DB_POOL_SIZE: int = Field(default=5, ge=1)
    DB_MAX_OVERFLOW: int = Field(default=10, ge=0)
    DB_POOL_TIMEOUT: int = Field(default=30, ge=1)
    DB_ECHO: bool = False

    # Authentication (FastAPI JWT + Google OAuth + Resend Email OTP)
    JWT_SECRET_KEY: str = "dev_change_me_before_production_secret_key"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 90
    OTP_EXPIRE_MINUTES: int = 10
    GOOGLE_WEB_CLIENT_ID: str = ""
    GOOGLE_ANDROID_CLIENT_ID: str = ""
    GOOGLE_IOS_CLIENT_ID: str = ""
    RESEND_API_KEY: str = ""
    EMAIL_FROM: str = "EzPrint <onboarding@resend.dev>"

    # Async Queue / Third-Party Placeholders
    REDIS_URL: str = "redis://localhost:6379/0"
    FIREBASE_PROJECT_ID: str = ""
    CLOUD_STORAGE_BUCKET: str = ""
    UPI_WEBHOOK_SECRET: str = ""

    @property
    def cors_origins_list(self) -> List[str]:
        """Parse comma-separated CORS origins."""
        raw = self.CORS_ORIGINS.strip()
        if raw == "*" or not raw:
            return ["*"]
        return [origin.strip() for origin in raw.split(",") if origin.strip()]

    @property
    def sqlalchemy_database_url(self) -> str | URL:
        """Return explicit DATABASE_URL or build a safe PostgreSQL DSN."""
        explicit = self.DATABASE_URL.strip()
        if explicit:
            if explicit.startswith("postgres://"):
                return explicit.replace("postgres://", "postgresql+psycopg://", 1)
            if explicit.startswith("postgresql://"):
                return explicit.replace("postgresql://", "postgresql+psycopg://", 1)
            return explicit

        return URL.create(
            drivername="postgresql+psycopg",
            username=self.POSTGRES_USER,
            password=self.POSTGRES_PASSWORD,
            host=self.POSTGRES_HOST,
            port=self.POSTGRES_PORT,
            database=self.POSTGRES_DB,
        )


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()


settings = get_settings()
