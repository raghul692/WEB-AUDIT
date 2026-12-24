"""Shared session and access-JWT (jti) revocation helpers."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Iterable
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.auth_security import RevokedToken, UserSession


async def revoke_sessions_and_jtis(
    db: AsyncSession,
    sessions: Iterable[UserSession],
    reason: str,
    now: datetime | None = None,
) -> int:
    """Revoke given UserSession rows and blacklist their access_jti values."""
    ts = now or datetime.now(timezone.utc)
    revoked_expires = ts + timedelta(minutes=settings.access_token_expire_minutes)
    revoked_count = 0

    for sess in sessions:
        if sess.revoked_at is None:
            sess.revoked_at = ts
            revoked_count += 1
        if not sess.access_jti:
            continue
        existing = await db.get(RevokedToken, sess.access_jti)
        if existing is None:
            db.add(
                RevokedToken(
                    jti=sess.access_jti,
                    user_id=sess.user_id,
                    reason=reason,
                    expires_at=revoked_expires,
                )
            )
    return revoked_count


async def revoke_user_sessions(
    db: AsyncSession,
    user_id: UUID,
    reason: str,
    workspace_id: UUID | None = None,
) -> int:
    """Revoke all active/existing sessions for user_id, optionally scoped to workspace_id."""
    stmt = select(UserSession).where(UserSession.user_id == user_id)
    if workspace_id is not None:
        stmt = stmt.where(UserSession.workspace_id == workspace_id)
    sessions = (await db.execute(stmt)).scalars().all()
    return await revoke_sessions_and_jtis(db, sessions, reason=reason)
