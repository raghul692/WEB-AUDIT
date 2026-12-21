"""Circuit breaker & global kill-switch evaluator (global/tenant/domain/pool/engine)."""

from __future__ import annotations

from typing import Optional, Tuple
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession


async def check_circuit_breakers(
    db: AsyncSession,
    workspace_id: UUID,
    domain: str,
    pool: str = "engines_public",
    engine: Optional[str] = None,
) -> Tuple[bool, Optional[str]]:
    """Return (allowed, reason) checking all active open circuit breakers."""
    from app.models.ops import CircuitBreaker

    rows = (
        await db.execute(select(CircuitBreaker).where(CircuitBreaker.state == "open"))
    ).scalars().all()

    checks = [
        ("global", "*"),
        ("tenant", str(workspace_id)),
        ("domain", domain.strip().lower()),
        ("pool", pool),
    ]
    if engine:
        checks.append(("engine", engine))

    for row in rows:
        if (row.scope_type, row.scope_key) in checks:
            return False, f"circuit_breaker:{row.scope_type}:{row.scope_key} ({row.reason or 'paused'})"
    return True, None
