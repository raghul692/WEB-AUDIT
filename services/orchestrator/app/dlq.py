"""Dead-Letter Queue (DLQ) persistence for poisoned/exhausted background jobs."""

from __future__ import annotations

import uuid
from typing import Any, Optional
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from workers.base.sanitizer import EvidenceSanitizer

_SANITIZER = EvidenceSanitizer(strict_mode=True)


async def record_dlq_entry(
    db: AsyncSession,
    queue_name: str,
    task_name: str,
    payload: dict[str, Any],
    error: str,
    attempts: int = 1,
    workspace_id: Optional[UUID] = None,
) -> uuid.UUID:
    """Persist a sanitized DLQ entry for operator inspection and explicit replay."""
    from app.models.ops import DlqEntry

    entry_id = uuid.uuid4()
    db.add(
        DlqEntry(
            id=entry_id,
            workspace_id=workspace_id,
            queue_name=queue_name,
            task_name=task_name,
            payload_sanitized=_SANITIZER.redact_json(payload),
            error=str(error)[:2000],
            attempts=attempts,
        )
    )
    await db.flush()
    return entry_id
