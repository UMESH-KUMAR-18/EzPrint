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

    # Admin panel: emails listed here are granted admin rights when they sign in.
    ADMIN_EMAILS: str = ""

    # Async Queue / Third-Party Placeholders
    REDIS_URL: str = "redis://localhost:6379/0"
    FIREBASE_PROJECT_ID: str = ""

    # Object storage (S3-compatible: AWS S3, Cloudflare R2, DigitalOcean Spaces).
    # When CLOUD_STORAGE_BUCKET is empty, a development-only local disk store is used.
    CLOUD_STORAGE_BUCKET: str = ""
    CLOUD_STORAGE_ENDPOINT: str = ""
    CLOUD_STORAGE_REGION: str = "auto"
    CLOUD_STORAGE_ACCESS_KEY: str = ""
    CLOUD_STORAGE_SECRET_KEY: str = ""
    # Public base URL of CLOUD_STORAGE_PUBLIC_BUCKET (e.g. https://pub-xxxx.r2.dev or a custom domain).
    CLOUD_STORAGE_PUBLIC_URL: str = ""
    # Banner images go here. R2 public access is bucket-wide, so customer files must never share it.
    # Empty = banners stay in CLOUD_STORAGE_BUCKET (only safe when that bucket is not public).
    CLOUD_STORAGE_PUBLIC_BUCKET: str = ""
    MAX_UPLOAD_MB: int = Field(default=50, ge=1)
    # LibreOffice program used to turn Word uploads into PDFs. Empty = look in the usual places;
    # if it isn't installed, the app only offers PDF and photo uploads.
    LIBREOFFICE_PATH: str = ""

    # Cashfree Payment Gateway (see PAYMENT_INTEGRATION.md). Blank = off, and direct UPI is used.
    CASHFREE_ENV: str = ""  # SANDBOX or PRODUCTION
    CASHFREE_CLIENT_ID: str = ""
    CASHFREE_CLIENT_SECRET: str = ""
    CASHFREE_API_VERSION: str = "2026-01-01"
    CASHFREE_WEBHOOK_SECRET: str = ""  # optional extra key; webhooks are signed with the client secret

    # Direct UPI, checked by hand. Only used while Cashfree is not configured.
    MERCHANT_UPI_ID: str = ""
    MERCHANT_NAME: str = "EzPrint"

    # Customer support contacts shown on the app's Help screen (hidden when empty).
    SUPPORT_EMAIL: str = ""
    SUPPORT_PHONE: str = ""  # digits with country code, e.g. 919876543210 (the WhatsApp support number)
    SUPPORT_HOURS: str = ""  # free text, e.g. "9 AM – 9 PM, all days"
    UPI_WEBHOOK_SECRET: str = ""

    @property
    def admin_emails(self) -> set[str]:
        return {e.strip().lower() for e in self.ADMIN_EMAILS.split(",") if e.strip()}

    @property
    def is_development(self) -> bool:
        return self.APP_ENV.lower() in {"development", "dev", "local", "test"}

    @property
    def uses_cloud_storage(self) -> bool:
        return bool(self.CLOUD_STORAGE_BUCKET.strip())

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
