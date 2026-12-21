"""Projects API Routes (with nested targets, scans, findings)."""

from __future__ import annotations

import re
import uuid
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import require_role
from app.models.finding import Finding
from app.models.project import Project
from app.models.scan_run import ScanRun
from app.models.target import Target
from app.schemas.project import ProjectCreate, ProjectListResponse, ProjectResponse, ProjectUpdate
from app.schemas.scan import FindingListResponse, ScanRunListResponse
from app.schemas.target import TargetCreate, TargetResponse
from app.utils.canonicalization import canonicalize_host, canonicalize_url

router = APIRouter()


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug or f"project-{uuid.uuid4().hex[:6]}"


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def create_project(
    project_data: ProjectCreate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    slug = (project_data.slug or _slugify(project_data.name)).lower()
    existing = await db.execute(
        select(Project).where(Project.workspace_id == membership.workspace_id, Project.slug == slug)
    )
    if existing.scalar_one_or_none():
        slug = f"{slug}-{uuid.uuid4().hex[:4]}"

    project = Project(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        name=project_data.name,
        slug=slug,
        description=project_data.description,
    )
    db.add(project)
    await db.commit()
    await db.refresh(project)
    return project


@router.get("", response_model=ProjectListResponse)
async def list_projects(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    limit: int = Query(default=50, le=100),
):
    result = await db.execute(
        select(Project)
        .where(Project.workspace_id == membership.workspace_id)
        .order_by(Project.created_at.desc())
        .limit(limit)
    )
    return ProjectListResponse(items=list(result.scalars().all()), next_cursor=None)


@router.get("/{project_id}", response_model=ProjectResponse)
async def get_project(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    result = await db.execute(
        select(Project).where(Project.id == project_id, Project.workspace_id == membership.workspace_id)
    )
    project = result.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return project


@router.patch("/{project_id}", response_model=ProjectResponse)
async def update_project(
    project_id: UUID,
    project_data: ProjectUpdate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    result = await db.execute(
        select(Project).where(Project.id == project_id, Project.workspace_id == membership.workspace_id)
    )
    project = result.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    if project_data.name is not None:
        project.name = project_data.name
    if project_data.description is not None:
        project.description = project_data.description
    if project_data.status is not None:
        project.status = project_data.status

    await db.commit()
    await db.refresh(project)
    return project


@router.post("/{project_id}/targets", response_model=TargetResponse, status_code=status.HTTP_201_CREATED)
async def create_project_target(
    project_id: UUID,
    target_data: TargetCreate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    proj_res = await db.execute(
        select(Project).where(Project.id == project_id, Project.workspace_id == membership.workspace_id)
    )
    if not proj_res.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    canon_url = canonicalize_url(str(target_data.url))
    from urllib.parse import urlparse
    parsed = urlparse(canon_url)
    canon_host = canonicalize_host(target_data.domain or parsed.hostname or "")

    existing = await db.execute(
        select(Target).where(Target.project_id == project_id, Target.domain == canon_host)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Target domain already exists in project")

    target = Target(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        project_id=project_id,
        domain=canon_host,
        url=canon_url,
        canonical_host=canon_host,
        environment=target_data.environment,
    )
    db.add(target)
    await db.commit()
    await db.refresh(target)
    return target


@router.get("/{project_id}/scans", response_model=ScanRunListResponse)
async def list_project_scans(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    limit: int = Query(default=20, le=100),
):
    res = await db.execute(
        select(ScanRun)
        .where(ScanRun.project_id == project_id, ScanRun.workspace_id == membership.workspace_id)
        .order_by(ScanRun.created_at.desc())
        .limit(limit)
    )
    return ScanRunListResponse(items=list(res.scalars().all()), next_cursor=None)


@router.get("/{project_id}/findings", response_model=FindingListResponse)
async def list_project_findings(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    severity: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    finding_status: Optional[str] = Query(default=None, alias="status"),
    verification: Optional[str] = Query(default=None),
    confidence: Optional[str] = Query(default=None),
    limit: int = Query(default=50, le=100),
):
    query = select(Finding).where(
        Finding.project_id == project_id,
        Finding.workspace_id == membership.workspace_id,
    )
    if severity:
        query = query.where(Finding.severity == severity)
    if category:
        query = query.where(Finding.category == category)
    if finding_status:
        query = query.where(Finding.status == finding_status)
    if verification:
        query = query.where(Finding.verification == verification)
    if confidence:
        query = query.where(Finding.confidence == confidence)

    res = await db.execute(query.order_by(Finding.created_at.desc()).limit(limit))
    return FindingListResponse(items=list(res.scalars().all()), next_cursor=None)
