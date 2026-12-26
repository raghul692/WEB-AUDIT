"""Targets, Verification Challenges, Revocation, Scope Rules & DEF-S1-02 Scan Launch Routes."""

from __future__ import annotations

import hashlib
import json
import uuid
from typing import Optional
from urllib.parse import urlparse
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import require_role
from app.models.audit_log import AuditLog
from app.models.integration import ApiSpecification, DatabaseConnection
from app.models.project import Project
from app.models.scan_run import ScanRun
from app.models.scope_rule import ScopeRule
from app.models.target import Target
from app.schemas.scan import ScanRunCreate, ScanRunResponse
from app.schemas.target import (
    ScopeRuleResponse,
    ScopeRulesUpdate,
    TargetCreate,
    TargetListResponse,
    TargetResponse,
    TargetUpdate,
    VerificationChallengeRequest,
    VerificationSubmitRequest,
)
from app.services.scope_snapshot import ScopeSnapshotService
from app.services.secret_broker import store_secret
from app.services.ssrf_validation import validate_target_url_ssrf
from app.services.verification import ACTIVE_SCAN_STATES, VerificationService
from app.utils.canonicalization import canonicalize_host, canonicalize_url
from workers.base.egress_validator import SSRFError, validate_host

router = APIRouter()


class DatabaseConnectionCreate(BaseModel):
    engine_type: str = Field(default="postgresql", pattern="^(postgresql|mysql)$")
    host: str = Field(min_length=1, max_length=255)
    port: int = Field(default=5432, ge=1, le=65535)
    database_name: str = Field(min_length=1, max_length=120)
    username: Optional[str] = Field(default=None, max_length=120)
    password: Optional[str] = Field(default=None, max_length=512)
    allowed_schemas: list[str] = Field(default_factory=lambda: ["public"])


def _safe_canonicalize(raw_url: str) -> str:
    try:
        return canonicalize_url(raw_url)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc


@router.post("", response_model=TargetResponse, status_code=status.HTTP_201_CREATED)
async def create_target(
    target_data: TargetCreate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    if not target_data.project_id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="project_id required")

    proj = (
        await db.execute(
            select(Project).where(Project.id == target_data.project_id, Project.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    canon_url, canon_host = validate_target_url_ssrf(str(target_data.url), target_data.domain)

    existing = (
        await db.execute(
            select(Target).where(Target.project_id == target_data.project_id, Target.domain == canon_host)
        )
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Target domain already exists in project")

    target = Target(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        project_id=target_data.project_id,
        domain=canon_host,
        url=canon_url,
        canonical_host=canon_host,
        environment=target_data.environment,
    )
    db.add(target)
    await db.commit()
    await db.refresh(target)
    return target


@router.get("", response_model=TargetListResponse)
async def list_targets(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    project_id: Optional[UUID] = Query(default=None),
    limit: int = Query(default=50, le=100),
):
    query = select(Target).where(Target.workspace_id == membership.workspace_id)
    if project_id:
        query = query.where(Target.project_id == project_id)
    result = await db.execute(query.order_by(Target.created_at.desc()).limit(limit))
    return TargetListResponse(items=list(result.scalars().all()), next_cursor=None)


@router.get("/{target_id}", response_model=TargetResponse)
async def get_target(
    target_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")
    return target


@router.patch("/{target_id}", response_model=TargetResponse)
async def update_target(
    target_id: UUID,
    target_data: TargetUpdate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    if target_data.url is not None or target_data.domain is not None:
        raw_url = str(target_data.url) if target_data.url is not None else target.url
        canon_url, canon_host = validate_target_url_ssrf(raw_url, target_data.domain)
        if target_data.url is not None:
            target.url = canon_url
        if target_data.domain is not None:
            target.domain = canon_host
            target.canonical_host = canon_host
            target.verified = False
            target.verification_method = None
    if target_data.environment is not None:
        target.environment = target_data.environment
    target.version += 1

    await db.commit()
    await db.refresh(target)
    return target


@router.post("/{target_id}/verification-challenges", status_code=status.HTTP_201_CREATED)
async def start_verification_challenge(
    target_id: UUID,
    payload: VerificationChallengeRequest | None = None,
    challenge_type: Optional[str] = Query(default=None, pattern="^(dns_txt|http_file)$"),
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    chosen_type = payload.challenge_type if payload else (challenge_type or "dns_txt")
    challenge, token, instruction = await VerificationService.create_challenge(
        db, membership.workspace_id, target.id, chosen_type
    )
    await db.commit()
    return {
        "challenge_id": str(challenge.id),
        "challenge_type": challenge.challenge_type,
        "token": token,
        "instruction": instruction,
        "expires_at": challenge.expires_at.isoformat(),
    }


@router.post("/{target_id}/verification", status_code=status.HTTP_200_OK)
async def submit_verification_proof(
    target_id: UUID,
    payload: VerificationSubmitRequest,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    """Verify live DNS TXT or HTTPS .well-known ownership proof (token in JSON body)."""
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    # Live proof is ALWAYS enforced on the public API — no query-param bypass.
    ok = await VerificationService.verify_challenge(
        db, target, payload.token, payload.challenge_type, require_live_proof=True
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification proof failed or challenge expired",
        )

    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action="target.verified",
            resource_type="target",
            resource_id=target.id,
            audit_metadata={"method": payload.challenge_type},
        )
    )
    await db.commit()
    return {"verified": True, "verification_method": payload.challenge_type}


@router.delete("/{target_id}/verification", status_code=status.HTTP_200_OK)
async def revoke_target_verification(
    target_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    """Revoke domain ownership proof and auto-cancel queued/active deep scans."""
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    cancelled_scan_ids = await VerificationService.revoke_verification(db, target, membership.user_id)
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action="target.verification_revoked",
            resource_type="target",
            resource_id=target.id,
            audit_metadata={"cancelled_scan_ids": cancelled_scan_ids, "stop_reason": "scope_revoked"},
        )
    )
    await db.commit()
    return {
        "revoked": True,
        "target_id": str(target.id),
        "verified": False,
        "stop_reason": "scope_revoked",
        "cancelled_scan_ids": cancelled_scan_ids,
    }


@router.put("/{target_id}/scope", response_model=list[ScopeRuleResponse])
async def replace_scope_rules(
    target_id: UUID,
    payload: ScopeRulesUpdate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    active_run = (
        await db.execute(
            select(ScanRun).where(ScanRun.target_id == target_id, ScanRun.state.in_(ACTIVE_SCAN_STATES))
        )
    ).scalars().first()
    if active_run:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Cannot replace scope while a scan is active")

    for item in payload.rules:
        if any(ch.isspace() for ch in item.pattern.strip()) or "@" in item.pattern:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid scope pattern: {item.pattern}",
            )

    await db.execute(delete(ScopeRule).where(ScopeRule.target_id == target_id))
    created: list[ScopeRule] = []
    for item in payload.rules:
        rule = ScopeRule(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            target_id=target_id,
            rule_type=item.rule_type,
            pattern=item.pattern.strip(),
            is_include=item.is_include,
            priority=item.priority,
            notes=item.notes,
        )
        db.add(rule)
        created.append(rule)

    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action="target.scope_updated",
            resource_type="target",
            resource_id=target_id,
            audit_metadata={"rule_count": len(created)},
        )
    )
    await db.commit()
    return created


@router.get("/{target_id}/scope")
async def get_target_scope(
    target_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    rules = (
        await db.execute(
            select(ScopeRule).where(ScopeRule.target_id == target_id).order_by(ScopeRule.priority.asc())
        )
    ).scalars().all()
    return {
        "target_id": str(target_id),
        "rules": [
            {
                "id": str(r.id),
                "rule_type": r.rule_type,
                "pattern": r.pattern,
                "is_include": r.is_include,
                "priority": r.priority,
                "notes": r.notes,
            }
            for r in rules
        ],
    }


async def _build_profile_snapshot(
    db: AsyncSession,
    workspace_id: UUID,
    scan_data: ScanRunCreate,
) -> dict:
    """Persist DEF-S1-02 scan setup fields safely (auth header value stored as secret ref only)."""
    server_rate_ceiling = min(scan_data.rate_limit_rps or 10, 50)
    default_depth = 3 if scan_data.profile_name == "public-shallow" else settings.scan_max_depth
    snapshot: dict = {
        "profile_name": scan_data.profile_name or "public-standard",
        "max_depth": min(scan_data.max_depth, settings.scan_max_depth) if scan_data.max_depth else default_depth,
        "max_pages": min(scan_data.max_pages, settings.scan_max_pages) if scan_data.max_pages else settings.scan_max_pages,
        "max_requests": settings.scan_max_requests,
        "include_paths": scan_data.include_paths,
        "exclude_paths": scan_data.exclude_paths,
        "rate_limit_rps": server_rate_ceiling,
        "include_auth_header": bool(scan_data.include_auth_header),
        "auth_header_name": scan_data.auth_header_name.strip() if (scan_data.include_auth_header and scan_data.auth_header_name) else None,
        "auth_header_secret_ref": None,
    }
    if scan_data.include_auth_header and scan_data.auth_header_value:
        entry = await store_secret(db, workspace_id, "scan_auth_header", scan_data.auth_header_value)
        snapshot["auth_header_secret_ref"] = entry.secret_ref
    return snapshot


@router.post("/{target_id}/scans", response_model=ScanRunResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_target_scan(
    target_id: UUID,
    scan_data: ScanRunCreate,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst", "developer"])),
):
    """Create an async scan run with authorization, idempotency, DEF-S1-02 persistence & scope snapshot."""
    if not scan_data.confirmation.authorized:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit authorization confirmation is required before scanning",
        )

    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    if scan_data.mode.value == "deep":
        if not settings.scan_deep_enabled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Deep audit mode is disabled by platform policy (SCAN_DEEP_ENABLED=false)",
            )
        if not target.verified:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Deep audit mode requires verified domain ownership",
            )

    if idempotency_key:
        existing_scan = (
            await db.execute(
                select(ScanRun).where(
                    ScanRun.workspace_id == membership.workspace_id,
                    ScanRun.idempotency_key == idempotency_key,
                )
            )
        ).scalar_one_or_none()
        if existing_scan:
            return existing_scan

    profile_snapshot = await _build_profile_snapshot(db, membership.workspace_id, scan_data)
    scan_run = ScanRun(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        project_id=target.project_id,
        target_id=target.id,
        profile_id=scan_data.profile_id,
        requested_by=membership.user_id,
        mode=scan_data.mode.value,
        state="queued",
        idempotency_key=idempotency_key,
        profile_snapshot=profile_snapshot,
        authorization_record={
            "authorized": True,
            "actor_id": str(membership.user_id),
            "attestation": scan_data.confirmation.attestation,
        },
    )
    db.add(scan_run)
    await db.flush()
    await ScopeSnapshotService.create_snapshot(db, scan_run.id)
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action="scan.created",
            resource_type="scan_run",
            resource_id=scan_run.id,
            audit_metadata={"mode": scan_run.mode, "target_id": str(target.id)},
        )
    )
    await db.commit()
    await db.refresh(scan_run)

    from app.services.dispatch import dispatch_scan_pipeline
    dispatch_scan_pipeline(str(scan_run.id))

    resp = ScanRunResponse.model_validate(scan_run)
    resp.status_url = f"/api/v1/scans/{scan_run.id}"
    return resp


@router.post("/{target_id}/api-specifications", status_code=status.HTTP_201_CREATED)
async def upload_api_specification(
    target_id: UUID,
    spec: dict,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    version = str(spec.get("openapi") or spec.get("swagger") or "")
    if not version or not isinstance(spec.get("paths"), dict):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Valid OpenAPI (3.0–3.2.1) or Swagger document with 'paths' object is required",
        )

    raw_bytes = json.dumps(spec, sort_keys=True).encode("utf-8")
    digest = hashlib.sha256(raw_bytes).hexdigest()
    api_spec = ApiSpecification(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        target_id=target_id,
        source_type="upload",
        spec_version=version,
        digest=digest,
        spec_content=spec,
    )
    db.add(api_spec)
    await db.commit()
    endpoint_count = sum(
        len([m for m in ops.keys() if m.lower() in {"get", "post", "put", "patch", "delete", "head", "options"}])
        for ops in spec["paths"].values()
        if isinstance(ops, dict)
    )
    return {
        "id": str(api_spec.id),
        "spec_version": api_spec.spec_version,
        "digest": digest,
        "endpoint_count": endpoint_count,
    }


@router.post("/{target_id}/database-connections", status_code=status.HTTP_201_CREATED)
async def create_database_connection(
    target_id: UUID,
    payload: DatabaseConnectionCreate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    try:
        validate_host(payload.host, resolve_external=False)
    except SSRFError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Database host rejected by SSRF policy: {exc}",
        ) from exc

    cred_payload = json.dumps({"username": payload.username or "", "password": payload.password or ""})
    secret_entry = await store_secret(db, membership.workspace_id, "db_connector", cred_payload)

    conn = DatabaseConnection(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        target_id=target_id,
        engine_type=payload.engine_type,
        host=payload.host.strip(),
        port=payload.port,
        database_name=payload.database_name.strip(),
        secret_ref=secret_entry.secret_ref,
        allowed_schemas=payload.allowed_schemas,
        status="configured",
    )
    db.add(conn)
    await db.commit()
    return {
        "id": str(conn.id),
        "engine_type": conn.engine_type,
        "host": conn.host,
        "port": conn.port,
        "database_name": conn.database_name,
        "allowed_schemas": conn.allowed_schemas,
        "status": conn.status,
    }
