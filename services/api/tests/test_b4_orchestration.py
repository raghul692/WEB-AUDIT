"""Batch B4 tests: EXPIRED state, budget max-depth, queue routing, leases, circuit breakers, DLQ."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import sys
from pathlib import Path

_API_DIR = str(Path(__file__).resolve().parents[2] / "api")
if _API_DIR not in sys.path:
    sys.path.insert(0, _API_DIR)

from app.db.base import Base
import app.models  # noqa: F401
from app.models.ops import CircuitBreaker, DlqEntry
from app.models.project import Project
from app.models.scan_run import ScanRun
from app.models.target import Target
from app.models.workspace import Workspace
from services.orchestrator.app.budget import BudgetEnforcer, BudgetLimits
from services.orchestrator.app.circuit_breaker import check_circuit_breakers
from services.orchestrator.app.dispatcher import select_engine_queue
from services.orchestrator.app.leases import acquire_scan_lease, find_stale_scan_runs, release_scan_lease
from services.orchestrator.app.quotas import check_scan_admission_quota
from services.orchestrator.app.state_machine import ScanState, ScanStateMachine
from services.orchestrator.app.tasks.maintenance_tasks import reclaim_stale_leases_async


def test_state_machine_expired_and_queue_routing():
    sm = ScanStateMachine()
    assert sm.can_transition(ScanState.QUEUED, ScanState.EXPIRED) is True
    assert sm.can_transition(ScanState.COMPLETED, ScanState.EXPIRED) is False
    assert sm.can_transition(ScanState.EXPIRED, ScanState.SCANNING) is False
    assert select_engine_queue("public", "http_headers") == "engines_public"
    assert select_engine_queue("deep", "http_headers") == "engines_deep"
    assert select_engine_queue("public", "deep_audit") == "engines_deep"
    assert select_engine_queue("public", "cloud_iac") == "engines_deep"


def test_budget_uses_max_depth_and_host_slots():
    enforcer = BudgetEnforcer(BudgetLimits(max_depth=3, per_host_concurrency=2))
    assert enforcer.consume(depth=2) is True
    assert enforcer.consume(depth=2) is True
    assert enforcer.consumed.depth == 2  # NOT 4!
    assert enforcer.consume(depth=4) is False
    assert enforcer.acquire_host_slot("example.com") is True
    assert enforcer.acquire_host_slot("example.com") is True
    assert enforcer.acquire_host_slot("example.com") is False
    enforcer.release_host_slot("example.com")
    assert enforcer.acquire_host_slot("example.com") is True


@pytest.mark.asyncio
async def test_leases_stale_recovery_dlq_circuit_breaker_and_quotas():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with maker() as db:
        ws = Workspace(id=uuid.uuid4(), name="Ops", slug="ops-ws")
        proj = Project(id=uuid.uuid4(), workspace_id=ws.id, name="P", slug="p")
        tgt = Target(id=uuid.uuid4(), workspace_id=ws.id, project_id=proj.id, domain="a.test", url="https://a.test", canonical_host="a.test")
        sr = ScanRun(id=uuid.uuid4(), workspace_id=ws.id, project_id=proj.id, target_id=tgt.id, mode="public", state="queued")
        db.add_all([ws, proj, tgt, sr])
        await db.commit()

        # Lease acquire blocks second worker
        owner1 = await acquire_scan_lease(db, sr.id, lease_ttl_seconds=60)
        assert owner1 is not None
        assert await acquire_scan_lease(db, sr.id, lease_ttl_seconds=60) is None
        await release_scan_lease(db, sr.id, owner1)

        # Simulate stale running scan past max retries -> DLQ
        sr.state = "scanning"
        sr.retry_count = 2
        sr.lease_owner = "dead-worker"
        sr.lease_expires_at = datetime.now(timezone.utc) - timedelta(seconds=30)
        await db.commit()
        assert len(await find_stale_scan_runs(db)) == 1
        assert await reclaim_stale_leases_async(db, max_retries=2) == 1
        await db.refresh(sr)
        assert sr.state == "failed"
        assert sr.stop_reason == "lease_expired_max_retries"
        dlq_rows = (await db.execute(DlqEntry.__table__.select())).all()
        assert len(dlq_rows) == 1

        # Circuit breaker blocks domain
        db.add(CircuitBreaker(id=uuid.uuid4(), scope_type="domain", scope_key="a.test", state="open", reason="abuse"))
        await db.commit()
        allowed, reason = await check_circuit_breakers(db, ws.id, "a.test")
        assert allowed is False
        assert "circuit_breaker:domain:a.test" in (reason or "")

        # Quota gate returns retry_after
        sr2 = ScanRun(id=uuid.uuid4(), workspace_id=ws.id, project_id=proj.id, target_id=tgt.id, mode="public", state="queued")
        db.add(sr2)
        await db.commit()
        ok, _msg, retry_after = await check_scan_admission_quota(db, ws.id, max_active_per_workspace=1)
        assert ok is False
        assert retry_after == 30

    await engine.dispose()
