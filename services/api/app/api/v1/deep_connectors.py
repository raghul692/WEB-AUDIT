"""Authorized Deep Audit Connectors: Test Identities & Cloud/IaC Config Exports."""

from __future__ import annotations

import hashlib
import json
import uuid
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import require_role
from app.models.ops import CloudConfig, TestIdentity
from app.models.target import Target
from app.services.secret_broker import revoke_secret, store_secret
from workers.base.sanitizer import EvidenceSanitizer

router = APIRouter()
_SANITIZER = EvidenceSanitizer(strict_mode=True)


class TestIdentityCreate(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    role_scope: str = Field(default="viewer", max_length=64)
    credential_value: str = Field(min_length=1, max_length=2048)
    seeded_object_ids: list[str] = Field(default_factory=list)
    staging_reset_plan: Optional[str] = Field(default=None, max_length=1000)


class CloudConfigUpload(BaseModel):
    provider: str = Field(default="iac_export", max_length=50)
    config_format: str = Field(default="json", pattern="^(json|yaml)$")
    payload: dict


@router.get("/targets/{target_id}/test-identities")
async def list_test_identities(
    target_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    rows = (
        await db.execute(
            select(TestIdentity).where(
                TestIdentity.target_id == target_id,
                TestIdentity.workspace_id == membership.workspace_id,
            )
        )
    ).scalars().all()
    return [
        {
            "id": str(r.id),
            "label": r.label,
            "role_scope": r.role_scope,
            "seeded_object_ids": r.seeded_object_ids,
            "staging_reset_plan": r.staging_reset_plan,
            "is_active": r.is_active,
        }
        for r in rows
    ]


@router.post("/targets/{target_id}/test-identities", status_code=status.HTTP_201_CREATED)
async def create_test_identity(
    target_id: UUID,
    payload: TestIdentityCreate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    secret_entry = await store_secret(db, membership.workspace_id, "test_identity", payload.credential_value)
    item = TestIdentity(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        target_id=target.id,
        label=payload.label.strip(),
        role_scope=payload.role_scope,
        secret_ref=secret_entry.secret_ref,
        seeded_object_ids=payload.seeded_object_ids,
        staging_reset_plan=payload.staging_reset_plan,
    )
    db.add(item)
    await db.commit()
    return {"id": str(item.id), "label": item.label, "role_scope": item.role_scope, "secret_ref": item.secret_ref}


@router.delete("/targets/{target_id}/test-identities/{identity_id}")
async def delete_test_identity(
    target_id: UUID,
    identity_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    item = (
        await db.execute(
            select(TestIdentity).where(
                TestIdentity.id == identity_id,
                TestIdentity.target_id == target_id,
                TestIdentity.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Test identity not found")
    await revoke_secret(db, membership.workspace_id, item.secret_ref)
    await db.delete(item)
    await db.commit()
    return {"deleted": True, "id": str(identity_id)}


@router.post("/targets/{target_id}/cloud-configs", status_code=status.HTTP_201_CREATED)
async def upload_cloud_config(
    target_id: UUID,
    body: CloudConfigUpload,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    sanitized = _SANITIZER.redact_json(body.payload)
    digest = hashlib.sha256(json.dumps(sanitized, sort_keys=True).encode("utf-8")).hexdigest()
    cfg = CloudConfig(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        target_id=target.id,
        provider=body.provider,
        config_format=body.config_format,
        digest=digest,
        payload_sanitized=sanitized,
    )
    db.add(cfg)
    await db.commit()
    return {"id": str(cfg.id), "provider": cfg.provider, "digest": digest}
