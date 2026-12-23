"""Request and response schemas for customer authentication."""

from pydantic import BaseModel, ConfigDict, Field


class CredentialsRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=128)


class EmailStatusRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)


class EmailStatusResponse(BaseModel):
    """Drives the identifier-first sign-in: which screen comes after the email step."""

    exists: bool
    has_password: bool
    has_google: bool


class RegisterRequest(CredentialsRequest):
    full_name: str | None = Field(default=None, max_length=120)


class VerifyEmailRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    code: str = Field(pattern=r"^\d{6}$")


class ForgotPasswordRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)


class ResetCodeRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    code: str = Field(pattern=r"^\d{6}$")


class ResetPasswordRequest(ResetCodeRequest):
    new_password: str = Field(min_length=8, max_length=128)


class ChangeCodeRequest(BaseModel):
    """Step 1 of a signed-in password change. Accounts without a password (Google-only) omit it."""

    current_password: str | None = Field(default=None, max_length=128)


class ChangePasswordRequest(ChangeCodeRequest):
    new_password: str = Field(min_length=8, max_length=128)
    code: str = Field(pattern=r"^\d{6}$")


class GoogleAuthRequest(BaseModel):
    id_token: str = Field(min_length=1, max_length=8192)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=1, max_length=8192)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str | None
    phone: str | None = None
    is_admin: bool = False
    has_password: bool = False
    has_google: bool = False

    @classmethod
    def from_user(cls, user: object) -> "UserResponse":
        response = cls.model_validate(user)
        response.has_password = bool(getattr(user, "password_hash", None))
        response.has_google = bool(getattr(user, "google_sub", None))
        return response


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    phone: str | None = Field(default=None, pattern=r"^\+?[0-9]{10,13}$")


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    refresh_expires_in: int
    user: UserResponse


class MessageResponse(BaseModel):
    message: str
    expires_in: int
