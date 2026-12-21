"""Immutable Scope Snapshot Generator."""

from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.scope_snapshot import ScopeSnapshot
from app.models.scope_rule import ScopeRule
from app.models.target import Target
from app.models.scan_run import ScanRun
from app.utils.canonicalization import is_within_scope


class ScopeSnapshotService:
    """Generates and manages immutable scope snapshots."""

    @staticmethod
    async def create_snapshot(
        session: AsyncSession,
        scan_run_id: UUID,
    ) -> Optional[ScopeSnapshot]:
        result = await session.execute(select(ScanRun).where(ScanRun.id == scan_run_id))
        scan_run = result.scalar_one_or_none()
        if not scan_run:
            return None

        rules_res = await session.execute(
            select(ScopeRule).where(ScopeRule.target_id == scan_run.target_id)
        )
        scope_rules = rules_res.scalars().all()

        target_res = await session.execute(select(Target).where(Target.id == scan_run.target_id))
        target = target_res.scalar_one_or_none()

        snapshot_data = {
            "target_id": str(scan_run.target_id),
            "target_domain": target.canonical_host if target else None,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "rules": [
                {
                    "id": str(rule.id),
                    "rule_type": rule.rule_type,
                    "pattern": rule.pattern,
                    "is_include": rule.is_include,
                    "priority": rule.priority,
                }
                for rule in scope_rules
            ],
        }
        scope_hash = hashlib.sha256(
            json.dumps(snapshot_data, sort_keys=True).encode("utf-8")
        ).hexdigest()

        scan_run.scope_hash = scope_hash
        snapshot = ScopeSnapshot(
            id=uuid.uuid4(),
            workspace_id=scan_run.workspace_id,
            scan_run_id=scan_run_id,
            target_id=scan_run.target_id,
            snapshot_data=snapshot_data,
            scope_hash=scope_hash,
            rule_count=len(scope_rules),
        )
        session.add(snapshot)
        await session.flush()
        return snapshot

    @staticmethod
    async def get_snapshot(session: AsyncSession, scan_run_id: UUID) -> Optional[ScopeSnapshot]:
        result = await session.execute(
            select(ScopeSnapshot).where(ScopeSnapshot.scan_run_id == scan_run_id)
        )
        return result.scalar_one_or_none()

    @staticmethod
    def is_url_in_scope(url: str, snapshot: ScopeSnapshot) -> bool:
        data = snapshot.snapshot_data if isinstance(snapshot.snapshot_data, dict) else {}
        rules = data.get("rules", [])
        include_patterns = [r["pattern"] for r in rules if r.get("is_include", True)]
        exclude_patterns = [r["pattern"] for r in rules if not r.get("is_include", True)]

        if exclude_patterns and is_within_scope(url, exclude_patterns):
            return False
        if not include_patterns:
            return True
        return is_within_scope(url, include_patterns)
