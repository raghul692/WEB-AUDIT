"""Tenant-aware FastAPI dependencies: JWT/API-key auth, revocation, CSRF, MFA & RLS."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import AsyncGenerator, Optional
from uuid import UUID

import pyotp
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import (
    constant_time_equals,
    decode_token,
    extract_bearer_or_cookie_token,
    hash_token,
)
from app.db.rls import clear_rls_context, resolve_api_key_workspace, set_rls_context
from app.db.session import AsyncSessionLocal
from app.models.auth_security import MfaEnrollment, RevokedToken
from app.models.membership import Membership, WorkspaceApiKey
from app.models.user import User
from app.models.workspace import Workspace
from app.services.csrf import verify_csrf_if_cookie_auth
from app.services.secret_broker import decrypt_secret


@dataclass
class ActiveMembership:
    user_id: UUID
    workspace_id: UUID
    role: str
    is_platform_admin: bool = False
    auth_method: str = "jwt"
    api_key_scopes: list[str] = field(default_factory=list)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Yield an async database session scoped to a single request."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await clear_rls_context(session)
            await session.close()


def _extract_raw_api_key(request: Request) -> Optional[str]:
    header_key = request.headers.get("X-API-Key", "").strip()
    if header_key:
        return header_key
    auth_header = request.headers.get("Authorization", "").strip()
    if auth_header.lower().startswith("bearer wa_"):
        return auth_header.split(" ", 1)[1].strip()
    return None


async def _resolve_api_key_membership(db: AsyncSession, raw_key: str) -> ActiveMembership:
    key_hash = hash_token(raw_key)
    ws_id = await resolve_api_key_workspace(db, key_hash)
    if not ws_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or revoked API key")

    await set_rls_context(db, workspace_id=ws_id)
    res = await db.execute(
        select(WorkspaceApiKey).where(
            WorkspaceApiKey.hashed_secret == key_hash,
            WorkspaceApiKey.revoked_at.is_(None),
        )
    )
    api_key = res.scalar_one_or_none()
    if not api_key or not constant_time_equals(api_key.hashed_secret, key_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or revoked API key")

    now = datetime.now(timezone.utc)
    if api_key.expires_at:
        exp = api_key.expires_at.replace(tzinfo=timezone.utc) if api_key.expires_at.tzinfo is None else api_key.expires_at
        if exp < now:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="API key expired")

    ws = (await db.execute(select(Workspace).where(Workspace.id == api_key.workspace_id))).scalar_one_or_none()
    if not ws or ws.status == "suspended":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Workspace is suspended")

    owner_mem = (
        await db.execute(
            select(Membership)
            .where(Membership.workspace_id == api_key.workspace_id, Membership.role == "owner")
            .order_by(Membership.created_at.asc())
        )
    ).scalars().first()
    actor_user_id = owner_mem.user_id if owner_mem else api_key.id
    api_key.last_used_at = now
    await db.flush()
    await set_rls_context(db, user_id=actor_user_id, workspace_id=api_key.workspace_id)
    scopes = list(api_key.scopes or [])
    derived_role = "analyst" if "scan" in scopes or "write" in scopes else "viewer"
    return ActiveMembership(
        user_id=actor_user_id,
        workspace_id=api_key.workspace_id,
        role=derived_role,
        auth_method="api_key",
        api_key_scopes=scopes,
    )


async def get_current_user(
    request: Request,
    token: Optional[str] = Depends(extract_bearer_or_cookie_token),
) -> Optional[dict]:
    """Decode current authenticated user from JWT Bearer header or cookie."""
    if _extract_raw_api_key(request):
        return None
    if not token:
        return None
    payload = decode_token(token)
    if not payload or payload.get("type") not in (None, "access"):
        return None
    return payload


async def _ensure_token_not_revoked(db: AsyncSession, payload: dict) -> None:
    jti = payload.get("jti")
    if not jti:
        return
    rev = (await db.execute(select(RevokedToken).where(RevokedToken.jti == str(jti)))).scalar_one_or_none()
    if rev:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has been revoked",
            headers={"WWW-Authenticate": "Bearer"},
        )


async def get_current_user_id(
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[dict] = Depends(get_current_user),
) -> UUID:
    """Require an authenticated user ID (JWT) or fail closed with 401."""
    verify_csrf_if_cookie_auth(request)
    if current_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    await _ensure_token_not_revoked(db, current_user)
    user_id_str = current_user.get("sub")
    if not user_id_str:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        uid = UUID(str(user_id_str))
    except (ValueError, AttributeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid subject identifier",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user = (await db.execute(select(User).where(User.id == uid))).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account inactive or not found")
    return uid


async def get_current_membership(
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[dict] = Depends(get_current_user),
) -> ActiveMembership:
    """Validate JWT or API key, enforce CSRF on cookies, check workspace suspension, bind RLS."""
    verify_csrf_if_cookie_auth(request)

    raw_api_key = _extract_raw_api_key(request)
    if raw_api_key:
        return await _resolve_api_key_membership(db, raw_api_key)

    if current_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    await _ensure_token_not_revoked(db, current_user)

    try:
        current_user_id = UUID(str(current_user.get("sub", "")))
    except (ValueError, AttributeError) as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid subject identifier") from exc

    user = (await db.execute(select(User).where(User.id == current_user_id))).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account inactive or not found")

    requested_ws: Optional[UUID] = None
    header_ws = request.headers.get("X-Workspace-ID")
    if header_ws:
        try:
            requested_ws = UUID(header_ws)
        except (ValueError, AttributeError) as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid X-Workspace-ID header") from exc
    elif current_user.get("workspace_id"):
        try:
            requested_ws = UUID(str(current_user["workspace_id"]))
        except (ValueError, AttributeError):
            requested_ws = None

    await set_rls_context(db, user_id=current_user_id)
    query = select(Membership).where(Membership.user_id == current_user_id)
    if requested_ws is not None:
        query = query.where(Membership.workspace_id == requested_ws)
    else:
        query = query.order_by(Membership.created_at.asc())

    membership = (await db.execute(query)).scalars().first()
    if not membership:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Workspace membership required")

    workspace = (await db.execute(select(Workspace).where(Workspace.id == membership.workspace_id))).scalar_one_or_none()
    if not workspace:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    if workspace.status == "suspended" and not user.is_platform_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "WORKSPACE_SUSPENDED", "message": "Workspace is suspended"},
        )

    await set_rls_context(db, user_id=current_user_id, workspace_id=membership.workspace_id)
    return ActiveMembership(
        user_id=current_user_id,
        workspace_id=membership.workspace_id,
        role=membership.role,
        is_platform_admin=bool(user.is_platform_admin),
    )


async def get_current_workspace_id(
    membership: ActiveMembership = Depends(get_current_membership),
) -> UUID:
    """Return the validated active workspace ID."""
    return membership.workspace_id


async def require_platform_admin(
    membership: ActiveMembership = Depends(get_current_membership),
) -> ActiveMembership:
    """Restrict platform-ops endpoints strictly to platform administrators."""
    if not membership.is_platform_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform administrator privileges required",
        )
    return membership


async def verify_mfa_step_up_if_enabled(
    request: Request,
    db: AsyncSession,
    user_id: UUID,
) -> None:
    """Require valid X-MFA-Code step-up header for sensitive actions when MFA is enrolled."""
    enrollment = (
        await db.execute(
            select(MfaEnrollment).where(MfaEnrollment.user_id == user_id, MfaEnrollment.verified.is_(True))
        )
    ).scalar_one_or_none()
    if not enrollment:
        return
    code = request.headers.get("X-MFA-Code", "").strip()
    secret = decrypt_secret(enrollment.encrypted_secret)
    if not code or not secret or not pyotp.TOTP(secret).verify(code, valid_window=1):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "MFA_STEP_UP_REQUIRED", "message": "Valid X-MFA-Code step-up token required"},
        )
