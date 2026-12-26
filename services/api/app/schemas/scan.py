"""Scan, Engine, and Finding DTO schemas (DEF-S1-02 persisted safely)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.taxonomy import (
    ConfidenceLevel,
    EvidenceSource,
    FindingSeverity,
    FindingVerificationState,
    FindingWorkflowStatus,
    ScanMode,
    ScanState,
)


class ScanAuthorizationInput(BaseModel):
    authorized: bool = True
    attestation: Optional[str] = "I own this website or have explicit written permission to test it."


class ScanRunCreate(BaseModel):
    project_id: Optional[UUID] = None
    target_id: Optional[UUID] = None
    profile_id: Optional[UUID] = None
    profile_name: Optional[str] = "public-standard"
    mode: ScanMode = ScanMode.PUBLIC
    include_paths: List[str] = Field(default_factory=list)
    exclude_paths: List[str] = Field(default_factory=list)
    # DEF-S1-02: server-clamped scan setup fields (auth header value stored as secret ref only)
    rate_limit_rps: Optional[int] = Field(default=None, ge=1, le=50)
    max_pages: Optional[int] = Field(default=None, ge=1, le=100)
    max_depth: Optional[int] = Field(default=None, ge=1, le=4)
    include_auth_header: bool = False
    auth_header_name: Optional[str] = Field(default=None, max_length=120)
    auth_header_value: Optional[str] = Field(default=None, max_length=2048)
    confirmation: ScanAuthorizationInput = Field(default_factory=ScanAuthorizationInput)


class QuickStartScanRequest(BaseModel):
    url: str = Field(min_length=3, max_length=2048)
    mode: ScanMode = ScanMode.PUBLIC
    max_pages: Optional[int] = Field(default=None, ge=1, le=100)
    confirmation: ScanAuthorizationInput = Field(default_factory=ScanAuthorizationInput)


class QuickStartScanResponse(BaseModel):
    scan_id: UUID
    project_id: UUID
    target_id: UUID
    status_url: str


class ScanRunResponse(BaseModel):
    id: UUID
    workspace_id: UUID
    project_id: UUID
    target_id: UUID
    profile_id: Optional[UUID] = None
    mode: ScanMode
    state: ScanState
    formula_version: str = "1.0.0"
    coverage_pct: Optional[float] = None
    coverage_status: Optional[str] = None
    risk_score: Optional[float] = None
    category_scores: Dict[str, Any] = Field(default_factory=dict)
    profile_snapshot: Dict[str, Any] = Field(default_factory=dict)
    scope_hash: str = ""
    stop_reason: Optional[str] = None
    started_at: datetime
    completed_at: Optional[datetime] = None
    budget_consumed: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime
    status_url: Optional[str] = None

    model_config = {"from_attributes": True}


class ScanRunListResponse(BaseModel):
    items: list[ScanRunResponse]
    next_cursor: Optional[str] = None


class ScanRunStatusResponse(BaseModel):
    id: UUID
    state: ScanState
    coverage_pct: Optional[float] = None
    coverage_status: str = "not_applicable"
    risk_score: Optional[float] = None
    category_scores: Dict[str, Any] = Field(default_factory=dict)
    formula_version: str = "1.0.0"
    stop_reason: Optional[str] = None
    completed_at: Optional[datetime] = None
    assets_discovered: int = 0
    engines_completed: int = 0
    engines_total: int = 0
    active_engine: Optional[str] = None


class EngineJobResponse(BaseModel):
    id: UUID
    scan_run_id: UUID
    engine: str
    engine_version: str
    state: str
    attempt_count: int
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    error: Optional[str] = None

    model_config = {"from_attributes": True}


class FindingResponse(BaseModel):
    id: UUID
    workspace_id: UUID
    project_id: UUID
    latest_scan_run_id: Optional[UUID] = None
    engine: str
    rule_id: str
    rule_version: str
    category: str
    severity: FindingSeverity
    original_severity: FindingSeverity
    severity_override_reason: Optional[str] = None
    confidence: ConfidenceLevel
    confidence_rationale: Optional[str] = None
    verification: FindingVerificationState
    status: FindingWorkflowStatus
    evidence_source: EvidenceSource = EvidenceSource.PUBLIC_OBSERVATION
    git_link: Optional[str] = None
    title: str
    description: str
    recommendation: Optional[str] = None
    remediation_guidance: Optional[Dict[str, Any]] = None
    ai_advisory: Optional[Dict[str, Any]] = None
    affected_asset: str
    location_pointer: str
    assignee_user_id: Optional[UUID] = None
    due_at: Optional[datetime] = None
    accepted_risk_expires_at: Optional[datetime] = None
    accepted_risk_rationale: Optional[str] = None
    false_positive_reason: Optional[str] = None
    resolved_at: Optional[datetime] = None
    resolved_by: Optional[UUID] = None
    coverage_completed: bool
    fingerprint: str
    version: int = 1
    first_seen_at: datetime
    last_seen_at: datetime
    created_at: datetime

    model_config = {"from_attributes": True}


class FindingListResponse(BaseModel):
    items: list[FindingResponse]
    next_cursor: Optional[str] = None
    total: Optional[int] = None


class FindingPatchRequest(BaseModel):
    status: Optional[FindingWorkflowStatus] = None
    severity: Optional[FindingSeverity] = None
    assignee_user_id: Optional[UUID] = None
    due_at: Optional[datetime] = None
    git_link: Optional[str] = Field(default=None, max_length=500)
    accepted_risk_expires_at: Optional[datetime] = None
    rationale: Optional[str] = Field(default=None, max_length=2000)
    manual_resolution_approved: bool = False
    expected_version: Optional[int] = Field(default=None, ge=1)


class FindingCommentCreate(BaseModel):
    comment: str = Field(min_length=1, max_length=4000)
    parent_comment_id: Optional[UUID] = None
