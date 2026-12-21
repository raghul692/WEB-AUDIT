"""Authorized Deep-Audit Integrations & Secret Lifecycle Endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import require_role
from app.models.audit_log import AuditLog
from app.models.integration import (
    ApiSpecification,
    DatabaseConnection,
    Integration,
    IntegrationCredential,
    RepositoryLink,
)
from app.models.scan_run import ScanRun

router = APIRouter()


class GitHubConnectRequest(BaseModel):
    external_account_ref: str = Field(min_length=1, max_length=255)
    scopes: list[str] = Field(default_factory=lambda: ["repo:read"])


class RepositorySelectRequest(BaseModel):
    owner_repo: str = Field(min_length=3, max_length=255)
    default_branch: str = "main"
    project_id: Optional[UUID] = None
    commit_sha: Optional[str] = None


@router.get("")
async def list_integrations(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    res = await db.execute(
        select(Integration).where(Integration.workspace_id == membership.workspace_id)
    )
    integrations = res.scalars().all()
    api_specs = (
        await db.execute(select(ApiSpecification).where(ApiSpecification.workspace_id == membership.workspace_id))
    ).scalars().all()
    db_conns = (
        await db.execute(select(DatabaseConnection).where(DatabaseConnection.workspace_id == membership.workspace_id))
    ).scalars().all()

    return {
        "integrations": [
            {
                "id": str(i.id),
                "provider": i.provider,
                "status": i.status,
                "external_account_ref": i.external_account_ref,
                "scopes": i.scopes,
                "created_at": i.created_at.isoformat(),
            }
            for i in integrations
        ],
        "api_specifications": [
            {"id": str(s.id), "target_id": str(s.target_id), "spec_version": s.spec_version, "digest": s.digest}
            for s in api_specs
        ],
        "database_connections": [
            {
                "id": str(c.id),
                "target_id": str(c.target_id),
                "engine_type": c.engine_type,
                "host": c.host,
                "database_name": c.database_name,
                "allowed_schemas": c.allowed_schemas,
                "status": c.status,
            }
            for c in db_conns
        ],
    }


@router.post("/github/connect", status_code=status.HTTP_201_CREATED)
async def connect_github(
    payload: GitHubConnectRequest,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    integ = Integration(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        provider="github",
        status="connected",
        external_account_ref=payload.external_account_ref,
        scopes=payload.scopes,
        created_by=membership.user_id,
    )
    db.add(integ)
    await db.flush()
    db.add(
        IntegrationCredential(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            integration_id=integ.id,
            secret_manager_ref=f"secret://github/{integ.id}",
            secret_preview="gho_****",
            expires_at=datetime.now(timezone.utc) + timedelta(days=30),
        )
    )
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action="integration.connected",
            resource_type="integration",
            resource_id=integ.id,
            audit_metadata={"provider": "github"},
        )
    )
    await db.commit()
    return {
        "id": str(integ.id),
        "provider": integ.provider,
        "status": integ.status,
        "external_account_ref": integ.external_account_ref,
        "scopes": integ.scopes,
    }


@router.post("/{integration_id}/repositories", status_code=status.HTTP_201_CREATED)
async def select_repository(
    integration_id: UUID,
    payload: RepositorySelectRequest,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    res = await db.execute(
        select(Integration).where(
            Integration.id == integration_id,
            Integration.workspace_id == membership.workspace_id,
        )
    )
    if not res.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Integration not found")

    repo = RepositoryLink(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        integration_id=integration_id,
        project_id=payload.project_id,
        owner_repo=payload.owner_repo,
        default_branch=payload.default_branch,
        last_commit_sha=payload.commit_sha,
    )
    db.add(repo)
    await db.commit()
    return {
        "id": str(repo.id),
        "integration_id": str(integration_id),
        "owner_repo": repo.owner_repo,
        "default_branch": repo.default_branch,
    }


@router.post("/{integration_id}/test")
async def test_integration(
    integration_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    res = await db.execute(
        select(Integration).where(
            Integration.id == integration_id,
            Integration.workspace_id == membership.workspace_id,
        )
    )
    integ = res.scalar_one_or_none()
    if not integ:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Integration not found")
    return {"id": str(integ.id), "status": integ.status, "read_only_verified": integ.status == "connected"}


@router.post("/{integration_id}/rotate")
async def rotate_integration_secret(
    integration_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    res = await db.execute(
        select(Integration).where(
            Integration.id == integration_id,
            Integration.workspace_id == membership.workspace_id,
        )
    )
    integ = res.scalar_one_or_none()
    if not integ:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Integration not found")

    cred_res = await db.execute(
        select(IntegrationCredential).where(IntegrationCredential.integration_id == integ.id)
    )
    cred = cred_res.scalars().first()
    if cred:
        cred.key_version += 1
        cred.last_rotated_at = datetime.now(timezone.utc)
    await db.commit()
    return {"id": str(integ.id), "rotated": True, "key_version": cred.key_version if cred else 1}


@router.delete("/{integration_id}")
async def revoke_integration(
    integration_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    res = await db.execute(
        select(Integration).where(
            Integration.id == integration_id,
            Integration.workspace_id == membership.workspace_id,
        )
    )
    integ = res.scalar_one_or_none()
    if not integ:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Integration not found")

    now = datetime.now(timezone.utc)
    integ.status = "revoked"
    cred_res = await db.execute(
        select(IntegrationCredential).where(IntegrationCredential.integration_id == integ.id)
    )
    for c in cred_res.scalars().all():
        c.revoked_at = now

    # Cancel ALL queued AND active deep scans in the workspace when an integration is revoked
    active_deep = await db.execute(
        select(ScanRun).where(
            ScanRun.workspace_id == membership.workspace_id,
            ScanRun.mode == "deep",
            ScanRun.state.in_(["queued", "validating", "discovering", "scanning", "normalizing", "reporting"]),
        )
    )
    cancelled_count = 0
    for sr in active_deep.scalars().all():
        sr.state = "cancelled"
        sr.stop_reason = "integration_revoked"
        sr.completed_at = now
        cancelled_count += 1

    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action="integration.revoked",
            resource_type="integration",
            resource_id=integ.id,
            audit_metadata={"cancelled_deep_scans": cancelled_count},
        )
    )
    await db.commit()
    return {"revoked": True, "id": str(integration_id), "cancelled_deep_scans": cancelled_count}
