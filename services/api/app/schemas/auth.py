"""Auth DTO schemas (strict Pydantic v2, Python 3.10 compatible)."""

from __future__ import annotations

from typing import Optional
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class UserRegister(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    workspace_name: str = Field(min_length=1, max_length=255)
    workspace_slug: str = Field(min_length=1, max_length=100)


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    mfa_code: Optional[str] = Field(default=None, min_length=6, max_length=16)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    mfa_required: bool = False


class UserResponse(BaseModel):
    id: UUID
    email: EmailStr
    role: str
    workspace_id: UUID
    workspace_name: str
    workspace_slug: str
    workspace_status: str = "active"
    email_verified: bool = False
    mfa_enabled: bool = False
    is_platform_admin: bool = False

    model_config = {"from_attributes": True}


class RefreshTokenRequest(BaseModel):
    refresh_token: Optional[str] = Field(default=None, min_length=10)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16)
    new_password: str = Field(min_length=8, max_length=128)


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=16)


class MfaVerifyRequest(BaseModel):
    code: str = Field(min_length=6, max_length=16)


class GoogleAuthUrlResponse(BaseModel):
    url: str
    state: str


class GoogleCallbackRequest(BaseModel):
    code: str = Field(min_length=1)
    state: str = Field(min_length=16)


class GoogleAuthCallbackResponse(TokenResponse):
    user: UserResponse
    workspace: dict
