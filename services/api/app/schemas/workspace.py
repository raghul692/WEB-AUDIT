"""Workspace, member, invitation, and API-key DTOs (DEF-S2-05 body contracts)."""

from __future__ import annotations

from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field

from app.schemas.taxonomy import RBACRole


class WorkspaceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    slug: str = Field(min_length=1, max_length=100)
    data_region: str = Field(default="us-east-1", max_length=50)


class WorkspaceUpdate(BaseModel):
    """Tenant-editable workspace fields only (plan/status are server-controlled)."""

    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    data_region: Optional[str] = Field(default=None, pattern="^(ap-south-1|us-east-1|eu-central-1)$")
    require_mfa: Optional[bool] = None
    enforce_sso: Optional[bool] = None
    expected_version: Optional[int] = Field(default=None, ge=1)


class WorkspaceResponse(BaseModel):
    id: UUID
    name: str
    slug: str
    plan: str
    status: str = "active"
    data_region: str = "us-east-1"
    settings: dict = Field(default_factory=dict)
    require_mfa: bool = False
    enforce_sso: bool = False
    role: Optional[str] = None
    version: int = 1
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class WorkspaceListResponse(BaseModel):
    items: list[WorkspaceResponse]
    next_cursor: Optional[str] = None


class MemberResponse(BaseModel):
    id: UUID
    workspace_id: UUID
    user_id: UUID
    email: Optional[str] = None
    display_name: Optional[str] = None
    role: RBACRole
    invitation_state: str = "active"
    joined_at: Optional[datetime] = None
    created_at: datetime


class MemberRoleUpdate(BaseModel):
    role: RBACRole


class OwnershipTransferRequest(BaseModel):
    new_owner_user_id: UUID


class InvitationCreate(BaseModel):
    email: EmailStr
    role: RBACRole = RBACRole.VIEWER


class InvitationAcceptRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)


class InvitationResponse(BaseModel):
    id: UUID
    workspace_id: UUID
    email: str
    role: RBACRole
    expires_at: datetime
    accepted_at: Optional[datetime] = None
    invite_token: Optional[str] = None
    invite_token_preview: Optional[str] = None
    created_at: datetime


class ApiKeyCreateRequest(BaseModel):
    name: str = Field(default="default", min_length=1, max_length=120)
    scopes: list[str] = Field(default_factory=lambda: ["read", "scan"])
    expires_days: int = Field(default=90, ge=1, le=365)
