"""Target, scope rule, and ownership-proof DTOs (tokens travel in JSON body)."""

from __future__ import annotations

from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, Field, HttpUrl


class TargetCreate(BaseModel):
    project_id: Optional[UUID] = None
    domain: Optional[str] = Field(default=None, min_length=1, max_length=255)
    url: HttpUrl
    environment: str = Field(default="production", max_length=50)


class TargetUpdate(BaseModel):
    domain: Optional[str] = Field(default=None, min_length=1, max_length=255)
    url: Optional[HttpUrl] = None
    environment: Optional[str] = Field(default=None, max_length=50)


class ScopeRuleInput(BaseModel):
    rule_type: str = Field(default="path", max_length=50)
    pattern: str = Field(min_length=1, max_length=500)
    is_include: bool = True
    priority: int = 100
    notes: Optional[str] = None


class ScopeRulesUpdate(BaseModel):
    rules: List[ScopeRuleInput]


class ScopeRuleResponse(BaseModel):
    id: UUID
    target_id: UUID
    rule_type: str
    pattern: str
    is_include: bool
    priority: int
    notes: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class VerificationChallengeRequest(BaseModel):
    challenge_type: str = Field(default="dns_txt", pattern="^(dns_txt|http_file)$")


class VerificationSubmitRequest(BaseModel):
    token: str = Field(min_length=8, max_length=256)
    challenge_type: str = Field(default="dns_txt", pattern="^(dns_txt|http_file)$")


class TargetResponse(BaseModel):
    id: UUID
    workspace_id: UUID
    project_id: UUID
    domain: str
    url: str
    canonical_host: str
    environment: str
    verified: bool
    verification_method: Optional[str] = None
    verified_at: Optional[datetime] = None
    verification_expires_at: Optional[datetime] = None
    status: str = "active"
    version: int = 1
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class TargetListResponse(BaseModel):
    items: list[TargetResponse]
    next_cursor: Optional[str] = None
