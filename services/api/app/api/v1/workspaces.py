"""Workspaces, RBAC Members, Ownership Transfer, Invitations & Scoped API Keys (DEF-S2-05 Fixed)."""

from __future__ import annotations

import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.dependencies import get_current_user_id, get_db, verify_mfa_step_up_if_enabled
from app.core.security import generate_api_key_secret, hash_token
from app.db.rls import resolve_invitation_workspace, set_rls_context, workspace_slug_exists
from app.models.audit_log import AuditLog
from app.models.integration import Integration
from app.models.membership import Membership, WorkspaceApiKey, WorkspaceInvitation
from app.models.project import Project
from app.models.user import User
from app.models.workspace import Workspace
from app.schemas.project import ProjectCreate, ProjectListResponse, ProjectResponse
from app.schemas.workspace import (
    ApiKeyCreateRequest,
    InvitationAcceptRequest,
    InvitationCreate,
    InvitationResponse,
    MemberResponse,
    MemberRoleUpdate,
    OwnershipTransferRequest,
    WorkspaceCreate,
    WorkspaceListResponse,
    WorkspaceResponse,
    WorkspaceUpdate,
)
from app.services.email import send_email
from app.services.session_revocation import revoke_user_sessions

router = APIRouter()

_ALLOWED_API_KEY_SCOPES = {"read", "scan", "write", "reports"}


async def _ensure_workspace_role(
    db: AsyncSession,
    workspace_id: UUID,
    user_id: UUID,
    allowed_roles: list[str] | None = None,
) -> Membership:
    await set_rls_context(db, user_id=user_id, workspace_id=workspace_id)
    mem = (
        await db.execute(
            select(Membership).where(
                Membership.workspace_id == workspace_id,
                Membership.user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if not mem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    ws = (await db.execute(select(Workspace).where(Workspace.id == workspace_id))).scalar_one_or_none()
    if ws and ws.status == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "WORKSPACE_SUSPENDED", "message": "Workspace is suspended"},
        )
    if allowed_roles and mem.role not in allowed_roles:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
    return mem


@router.post("", response_model=WorkspaceResponse, status_code=status.HTTP_201_CREATED)
async def create_workspace(
    workspace_data: WorkspaceCreate,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    slug = workspace_data.slug.strip().lower()
    if await workspace_slug_exists(db, slug):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Workspace slug already taken")

    ws_id = uuid.uuid4()
    await set_rls_context(db, user_id=current_user_id, workspace_id=ws_id)
    workspace = Workspace(
        id=ws_id,
        name=workspace_data.name.strip(),
        slug=slug,
        plan="free",  # Always server-controlled on creation
        data_region=workspace_data.data_region,
    )
    db.add(workspace)
    await db.flush()
    db.add(Membership(id=uuid.uuid4(), workspace_id=ws_id, user_id=current_user_id, role="owner"))
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=ws_id,
            actor_id=current_user_id,
            action="workspace.created",
            resource_type="workspace",
            resource_id=ws_id,
        )
    )
    await db.commit()
    await db.refresh(workspace)
    return workspace


def _serialize_workspace(ws: Workspace, role: str | None = None) -> WorkspaceResponse:
    ws_settings = dict(ws.settings or {})
    return WorkspaceResponse(
        id=ws.id,
        name=ws.name,
        slug=ws.slug,
        plan=ws.plan,
        status=ws.status,
        data_region=ws.data_region,
        settings=ws_settings,
        require_mfa=bool(ws_settings.get("require_mfa", False)),
        enforce_sso=bool(ws_settings.get("enforce_sso", False)),
        role=role,
        version=ws.version,
        created_at=ws.created_at,
        updated_at=ws.updated_at,
    )


@router.get("", response_model=WorkspaceListResponse)
async def list_workspaces(
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
    limit: int = Query(default=20, le=100),
):
    await set_rls_context(db, user_id=current_user_id)
    result = await db.execute(
        select(Workspace, Membership.role)
        .join(Membership, Membership.workspace_id == Workspace.id)
        .where(Membership.user_id == current_user_id)
        .limit(limit)
    )
    items = [_serialize_workspace(ws, role=role) for ws, role in result.all()]
    return WorkspaceListResponse(items=items, next_cursor=None)


@router.get("/{workspace_id}", response_model=WorkspaceResponse)
async def get_workspace(
    workspace_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    mem = await _ensure_workspace_role(db, workspace_id, current_user_id)
    workspace = (await db.execute(select(Workspace).where(Workspace.id == workspace_id))).scalar_one_or_none()
    if not workspace:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    return _serialize_workspace(workspace, role=mem.role)


@router.patch("/{workspace_id}", response_model=WorkspaceResponse)
async def update_workspace(
    workspace_id: UUID,
    workspace_data: WorkspaceUpdate,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    """Update tenant-editable fields only (plan/status mass assignment removed)."""
    mem = await _ensure_workspace_role(db, workspace_id, current_user_id, ["owner", "admin"])
    workspace = (await db.execute(select(Workspace).where(Workspace.id == workspace_id))).scalar_one_or_none()
    if not workspace:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")

    if workspace_data.expected_version is not None and workspace.version != workspace_data.expected_version:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Workspace was modified concurrently")

    changed = False
    if workspace_data.name is not None:
        workspace.name = workspace_data.name.strip()
        changed = True
    if workspace_data.data_region is not None:
        workspace.data_region = workspace_data.data_region
        changed = True
    ws_settings = dict(workspace.settings or {})
    if workspace_data.require_mfa is not None:
        ws_settings["require_mfa"] = workspace_data.require_mfa
        changed = True
    if workspace_data.enforce_sso is not None:
        ws_settings["enforce_sso"] = workspace_data.enforce_sso
        changed = True
    if changed:
        workspace.settings = ws_settings
        workspace.version += 1
        db.add(
            AuditLog(
                id=uuid.uuid4(),
                workspace_id=workspace_id,
                actor_id=current_user_id,
                action="workspace.updated",
                resource_type="workspace",
                resource_id=workspace_id,
                audit_metadata={"data_region": workspace.data_region, "require_mfa": ws_settings.get("require_mfa", False)},
            )
        )

    await db.commit()
    await db.refresh(workspace)
    return _serialize_workspace(workspace, role=mem.role)


@router.post("/{workspace_id}/transfer-ownership")
async def transfer_ownership(
    workspace_id: UUID,
    payload: OwnershipTransferRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    """Transfer owner role to another active workspace member (owner + MFA step-up)."""
    actor_mem = await _ensure_workspace_role(db, workspace_id, current_user_id, ["owner"])
    await verify_mfa_step_up_if_enabled(request, db, current_user_id)

    if payload.new_owner_user_id == current_user_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Already the owner")

    target_mem = (
        await db.execute(
            select(Membership).where(
                Membership.workspace_id == workspace_id,
                Membership.user_id == payload.new_owner_user_id,
            )
        )
    ).scalar_one_or_none()
    if not target_mem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target member not found")

    target_mem.role = "owner"
    actor_mem.role = "admin"
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=workspace_id,
            actor_id=current_user_id,
            action="workspace.ownership_transferred",
            resource_type="workspace",
            resource_id=workspace_id,
            audit_metadata={"new_owner_user_id": str(payload.new_owner_user_id)},
        )
    )
    await db.commit()
    return {"transferred": True, "new_owner_user_id": str(payload.new_owner_user_id)}


@router.get("/{workspace_id}/members", response_model=list[MemberResponse])
async def list_members(
    workspace_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    await _ensure_workspace_role(db, workspace_id, current_user_id)
    res = await db.execute(
        select(Membership, User)
        .join(User, User.id == Membership.user_id)
        .where(Membership.workspace_id == workspace_id)
    )
    return [
        MemberResponse(
            id=m.id,
            workspace_id=m.workspace_id,
            user_id=m.user_id,
            email=u.email,
            display_name=u.display_name,
            role=m.role,
            invitation_state=m.invitation_state,
            joined_at=m.joined_at,
            created_at=m.created_at,
        )
        for m, u in res.all()
    ]


@router.post("/{workspace_id}/invitations", response_model=InvitationResponse, status_code=status.HTTP_201_CREATED)
async def create_invitation(
    workspace_id: UUID,
    payload: InvitationCreate,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    actor_mem = await _ensure_workspace_role(db, workspace_id, current_user_id, ["owner", "admin"])
    if payload.role.value == "owner" and actor_mem.role != "owner":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only owners can invite another owner")

    raw_token = secrets.token_urlsafe(32)
    invite_email = payload.email.strip().lower()
    inv = WorkspaceInvitation(
        id=uuid.uuid4(),
        workspace_id=workspace_id,
        email=invite_email,
        role=payload.role.value,
        token_hash=hash_token(raw_token),
        expires_at=datetime.now(timezone.utc) + timedelta(hours=72),
        created_by=current_user_id,
    )
    db.add(inv)
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=workspace_id,
            actor_id=current_user_id,
            action="workspace.invitation_created",
            resource_type="workspace_invitation",
            resource_id=inv.id,
            audit_metadata={"role": payload.role.value},
        )
    )
    await db.commit()
    await db.refresh(inv)

    invite_link = f"{settings.web_url.rstrip('/')}/invitations/accept?token={raw_token}"
    send_email(
        to_address=invite_email,
        subject="You have been invited to a Website Audit workspace",
        body_text=f"Accept your workspace invitation ({payload.role.value}):\n\n{invite_link}\n",
        metadata={"purpose": "workspace_invitation", "token": raw_token},
    )

    include_raw = settings.app_env.strip().lower() in ("test", "development")
    return InvitationResponse(
        id=inv.id,
        workspace_id=inv.workspace_id,
        email=inv.email,
        role=inv.role,
        expires_at=inv.expires_at,
        accepted_at=inv.accepted_at,
        invite_token=raw_token if include_raw else None,
        invite_token_preview=f"{raw_token[:6]}…",
        created_at=inv.created_at,
    )


@router.post("/invitations/accept", status_code=status.HTTP_200_OK)
async def accept_invitation(
    payload: InvitationAcceptRequest,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    """Accept an email-bound workspace invitation via POST JSON body (DEF-S2-05)."""
    now = datetime.now(timezone.utc)
    inv_ws_id = await resolve_invitation_workspace(db, hash_token(payload.token))
    if not inv_ws_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or already used invitation")
    await set_rls_context(db, user_id=current_user_id, workspace_id=inv_ws_id)

    inv = (
        await db.execute(
            select(WorkspaceInvitation).where(WorkspaceInvitation.token_hash == hash_token(payload.token))
        )
    ).scalar_one_or_none()
    if not inv or inv.accepted_at is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or already used invitation")

    exp = inv.expires_at.replace(tzinfo=timezone.utc) if inv.expires_at.tzinfo is None else inv.expires_at
    if exp < now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invitation expired")

    user = (await db.execute(select(User).where(User.id == current_user_id))).scalar_one_or_none()
    if not user or user.email.strip().lower() != inv.email.strip().lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invitation email does not match authenticated account",
        )

    await set_rls_context(db, user_id=current_user_id, workspace_id=inv.workspace_id)
    ws = (await db.execute(select(Workspace).where(Workspace.id == inv.workspace_id))).scalar_one_or_none()
    if not ws or ws.status == "suspended":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Workspace unavailable or suspended")

    existing = (
        await db.execute(
            select(Membership).where(Membership.workspace_id == inv.workspace_id, Membership.user_id == current_user_id)
        )
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User already a workspace member")

    inv.accepted_at = now
    db.add(
        Membership(
            id=uuid.uuid4(),
            workspace_id=inv.workspace_id,
            user_id=current_user_id,
            role=inv.role,
            invitation_state="active",
            joined_at=now,
        )
    )
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=inv.workspace_id,
            actor_id=current_user_id,
            action="workspace.invitation_accepted",
            resource_type="workspace_invitation",
            resource_id=inv.id,
        )
    )
    await db.commit()
    return {"workspace_id": str(inv.workspace_id), "role": inv.role, "accepted": True}


@router.patch("/{workspace_id}/members/{user_id}", response_model=dict)
async def update_member_role(
    workspace_id: UUID,
    user_id: UUID,
    payload: MemberRoleUpdate,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    actor_mem = await _ensure_workspace_role(db, workspace_id, current_user_id, ["owner", "admin"])
    target_mem = (
        await db.execute(
            select(Membership).where(Membership.workspace_id == workspace_id, Membership.user_id == user_id)
        )
    ).scalar_one_or_none()
    if not target_mem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")

    if actor_mem.role != "owner" and (target_mem.role == "owner" or payload.role.value == "owner"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only owners can manage owner roles")

    if target_mem.role == "owner" and payload.role.value != "owner":
        owners = (
            await db.execute(
                select(Membership).where(Membership.workspace_id == workspace_id, Membership.role == "owner")
            )
        ).scalars().all()
        if len(owners) <= 1:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot demote last workspace owner")

    old_role = target_mem.role
    target_mem.role = payload.role.value
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=workspace_id,
            actor_id=current_user_id,
            action="workspace.member_role_changed",
            resource_type="workspace_membership",
            resource_id=target_mem.id,
            audit_metadata={"old_role": old_role, "new_role": target_mem.role, "target_user_id": str(user_id)},
        )
    )
    await db.commit()
    return {"user_id": str(user_id), "role": target_mem.role}


@router.delete("/{workspace_id}/members/{user_id}", status_code=status.HTTP_200_OK)
async def remove_member(
    workspace_id: UUID,
    user_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    actor_mem = await _ensure_workspace_role(db, workspace_id, current_user_id, ["owner", "admin"])
    target_mem = (
        await db.execute(
            select(Membership).where(Membership.workspace_id == workspace_id, Membership.user_id == user_id)
        )
    ).scalar_one_or_none()
    if not target_mem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")

    if target_mem.role == "owner" and actor_mem.role != "owner":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only owners can remove an owner")

    if target_mem.role == "owner":
        owners = (
            await db.execute(
                select(Membership).where(Membership.workspace_id == workspace_id, Membership.role == "owner")
            )
        ).scalars().all()
        if len(owners) <= 1:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot remove last workspace owner")

    await db.delete(target_mem)
    await revoke_user_sessions(db, user_id, reason="member_removed", workspace_id=workspace_id)
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=workspace_id,
            actor_id=current_user_id,
            action="workspace.member_removed",
            resource_type="workspace_membership",
            resource_id=target_mem.id,
            audit_metadata={"target_user_id": str(user_id)},
        )
    )
    await db.commit()
    return {"removed": True, "user_id": str(user_id)}


@router.post("/{workspace_id}/api-keys", status_code=status.HTTP_201_CREATED)
async def create_api_key(
    workspace_id: UUID,
    payload: ApiKeyCreateRequest,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    """Create a scoped, expiring, hashed API key via JSON body (DEF-S2-05)."""
    await _ensure_workspace_role(db, workspace_id, current_user_id, ["owner", "admin"])
    invalid = [s for s in payload.scopes if s not in _ALLOWED_API_KEY_SCOPES]
    if invalid:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unsupported API key scopes: {invalid}")

    prefix, plaintext_secret, secret_hash = generate_api_key_secret()
    api_key = WorkspaceApiKey(
        id=uuid.uuid4(),
        workspace_id=workspace_id,
        name=payload.name.strip(),
        key_prefix=prefix,
        hashed_secret=secret_hash,
        scopes=payload.scopes,
        expires_at=datetime.now(timezone.utc) + timedelta(days=payload.expires_days),
    )
    db.add(api_key)
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=workspace_id,
            actor_id=current_user_id,
            action="api_key.created",
            resource_type="workspace_api_key",
            resource_id=api_key.id,
            audit_metadata={"key_prefix": prefix, "scopes": payload.scopes},
        )
    )
    await db.commit()
    return {
        "id": str(api_key.id),
        "name": api_key.name,
        "key_prefix": prefix,
        "scopes": api_key.scopes,
        "secret": plaintext_secret,  # Shown once only
        "expires_at": api_key.expires_at.isoformat(),
    }


@router.get("/{workspace_id}/api-keys")
async def list_api_keys(
    workspace_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    await _ensure_workspace_role(db, workspace_id, current_user_id, ["owner", "admin"])
    res = await db.execute(select(WorkspaceApiKey).where(WorkspaceApiKey.workspace_id == workspace_id))
    return [
        {
            "id": str(k.id),
            "name": k.name,
            "key_prefix": k.key_prefix,
            "scopes": k.scopes,
            "expires_at": k.expires_at,
            "last_used_at": k.last_used_at,
            "revoked_at": k.revoked_at,
            "created_at": k.created_at,
        }
        for k in res.scalars().all()
    ]


@router.delete("/{workspace_id}/api-keys/{key_id}")
async def revoke_api_key(
    workspace_id: UUID,
    key_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    await _ensure_workspace_role(db, workspace_id, current_user_id, ["owner", "admin"])
    key = (
        await db.execute(
            select(WorkspaceApiKey).where(
                WorkspaceApiKey.id == key_id,
                WorkspaceApiKey.workspace_id == workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found")
    key.revoked_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=workspace_id,
            actor_id=current_user_id,
            action="api_key.revoked",
            resource_type="workspace_api_key",
            resource_id=key.id,
        )
    )
    await db.commit()
    return {"revoked": True, "id": str(key_id)}


@router.post("/{workspace_id}/api-keys/{key_id}/rotate")
async def rotate_api_key(
    workspace_id: UUID,
    key_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    await _ensure_workspace_role(db, workspace_id, current_user_id, ["owner", "admin"])
    old_key = (
        await db.execute(
            select(WorkspaceApiKey).where(
                WorkspaceApiKey.id == key_id,
                WorkspaceApiKey.workspace_id == workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not old_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found")

    old_key.revoked_at = datetime.now(timezone.utc)
    prefix, plaintext_secret, secret_hash = generate_api_key_secret()
    new_key = WorkspaceApiKey(
        id=uuid.uuid4(),
        workspace_id=workspace_id,
        name=old_key.name,
        key_prefix=prefix,
        hashed_secret=secret_hash,
        scopes=old_key.scopes,
        expires_at=datetime.now(timezone.utc) + timedelta(days=90),
    )
    db.add(new_key)
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=workspace_id,
            actor_id=current_user_id,
            action="api_key.rotated",
            resource_type="workspace_api_key",
            resource_id=new_key.id,
            audit_metadata={"replaced_key_id": str(old_key.id)},
        )
    )
    await db.commit()
    return {
        "id": str(new_key.id),
        "replaced_id": str(old_key.id),
        "key_prefix": prefix,
        "secret": plaintext_secret,
        "expires_at": new_key.expires_at.isoformat(),
    }


@router.get("/{workspace_id}/projects", response_model=ProjectListResponse)
async def list_workspace_projects(
    workspace_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    await _ensure_workspace_role(db, workspace_id, current_user_id)
    res = await db.execute(select(Project).where(Project.workspace_id == workspace_id))
    return ProjectListResponse(items=list(res.scalars().all()), next_cursor=None)


@router.post("/{workspace_id}/projects", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def create_workspace_project(
    workspace_id: UUID,
    project_data: ProjectCreate,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    await _ensure_workspace_role(db, workspace_id, current_user_id, ["owner", "admin", "analyst"])
    slug = (project_data.slug or re.sub(r"[^a-z0-9]+", "-", project_data.name.lower()).strip("-") or "project").lower()
    project = Project(
        id=uuid.uuid4(),
        workspace_id=workspace_id,
        name=project_data.name,
        slug=f"{slug}-{uuid.uuid4().hex[:4]}",
        description=project_data.description,
    )
    db.add(project)
    await db.commit()
    await db.refresh(project)
    return project


@router.get("/{workspace_id}/integrations")
async def list_workspace_integrations(
    workspace_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user_id: UUID = Depends(get_current_user_id),
):
    await _ensure_workspace_role(db, workspace_id, current_user_id)
    res = await db.execute(select(Integration).where(Integration.workspace_id == workspace_id))
    return [
        {
            "id": str(i.id),
            "provider": i.provider,
            "status": i.status,
            "external_account_ref": i.external_account_ref,
            "scopes": i.scopes,
        }
        for i in res.scalars().all()
    ]
