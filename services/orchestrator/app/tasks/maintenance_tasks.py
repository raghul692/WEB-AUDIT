"""Async maintenance Beat tasks: stale lease recovery, accepted-risk expiry & cron schedules."""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime, timezone

from croniter import croniter
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from services.orchestrator.app.dispatcher import celery_app
    from services.orchestrator.app.dlq import record_dlq_entry
    from services.orchestrator.app.leases import release_scan_lease
except ImportError:
    from app.dispatcher import celery_app  # type: ignore
    from app.dlq import record_dlq_entry  # type: ignore
    from app.leases import release_scan_lease  # type: ignore

logger = logging.getLogger("orchestrator.maintenance")


async def reclaim_stale_leases_async(db: AsyncSession, max_retries: int = 2) -> int:
    from app.db.rls import list_stale_scan_run_refs, set_rls_context
    from app.models.scan_run import ScanRun

    refs = await list_stale_scan_run_refs(db, datetime.now(timezone.utc))
    reclaimed = 0
    for scan_run_id, ws_id in refs:
        await set_rls_context(db, workspace_id=ws_id)
        sr = (await db.execute(select(ScanRun).where(ScanRun.id == scan_run_id))).scalar_one_or_none()
        if not sr:
            continue
        await release_scan_lease(db, sr.id)
        if (sr.retry_count or 0) >= max_retries:
            sr.state = "failed"
            sr.stop_reason = "lease_expired_max_retries"
            sr.completed_at = datetime.now(timezone.utc)
            await record_dlq_entry(
                db,
                queue_name="orchestrator",
                task_name="app.tasks.scan_tasks.run_scan_pipeline",
                payload={"scan_run_id": str(sr.id)},
                error="Lease expired after max retries",
                attempts=(sr.retry_count or 0) + 1,
                workspace_id=sr.workspace_id,
            )
        else:
            sr.retry_count = (sr.retry_count or 0) + 1
            sr.state = "queued"
        reclaimed += 1
    await db.commit()
    return reclaimed


async def expire_accepted_risks_async(db: AsyncSession) -> int:
    from app.db.rls import list_expired_accepted_risk_refs, set_rls_context
    from app.models.finding import Finding, FindingStatusHistory

    now = datetime.now(timezone.utc)
    refs = await list_expired_accepted_risk_refs(db, now)
    count = 0
    for finding_id, ws_id in refs:
        await set_rls_context(db, workspace_id=ws_id)
        f = (await db.execute(select(Finding).where(Finding.id == finding_id))).scalar_one_or_none()
        if not f:
            continue
        f.status = "reopened"
        f.version = (f.version or 1) + 1
        if f.resolved_by or f.assignee_user_id:
            db.add(
                FindingStatusHistory(
                    id=uuid.uuid4(),
                    workspace_id=f.workspace_id,
                    finding_id=f.id,
                    old_status="accepted_risk",
                    new_status="reopened",
                    changed_by=f.resolved_by or f.assignee_user_id,
                    rationale="Risk acceptance window expired automatically",
                )
            )
        count += 1
    await db.commit()
    return count


async def evaluate_due_schedules_async(db: AsyncSession) -> int:
    from app.db.rls import list_due_schedule_refs, set_rls_context
    from app.models.ops import ScanSchedule
    from app.models.scan_run import ScanRun
    from app.models.target import Target

    now = datetime.now(timezone.utc)
    refs = await list_due_schedule_refs(db, now)
    triggered = 0
    for schedule_id, ws_id in refs:
        await set_rls_context(db, workspace_id=ws_id)
        sch = (await db.execute(select(ScanSchedule).where(ScanSchedule.id == schedule_id))).scalar_one_or_none()
        if not sch:
            continue
        nxt = sch.next_run_at
        if nxt is not None and nxt.tzinfo is None:
            nxt = nxt.replace(tzinfo=timezone.utc)
        if nxt is not None and nxt > now:
            continue
        target = (await db.execute(select(Target).where(Target.id == sch.target_id))).scalar_one_or_none()
        if not target:
            continue
        db.add(
            ScanRun(
                id=uuid.uuid4(),
                workspace_id=sch.workspace_id,
                project_id=target.project_id,
                target_id=target.id,
                mode=sch.mode,
                state="queued",
                profile_snapshot={"profile_name": sch.profile_name, "schedule_id": str(sch.id)},
                authorization_record={"authorized": True, "scheduled": True, "schedule_id": str(sch.id)},
            )
        )
        sch.last_run_at = now
        sch.next_run_at = croniter(sch.cron_expression, now).get_next(datetime)
        triggered += 1
    await db.commit()
    return triggered


def _run_with_fresh_session(coro_fn):
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from sqlalchemy.pool import NullPool
    from app.core.config import settings

    async def _runner():
        engine = create_async_engine(settings.database_url, poolclass=NullPool, echo=False)
        maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
        try:
            async with maker() as session:
                return await coro_fn(session)
        finally:
            await engine.dispose()

    return asyncio.run(_runner())


@celery_app.task(name="app.tasks.maintenance_tasks.reclaim_stale_leases")
def reclaim_stale_leases() -> dict:
    return {"reclaimed": _run_with_fresh_session(reclaim_stale_leases_async)}


@celery_app.task(name="app.tasks.maintenance_tasks.expire_accepted_risks")
def expire_accepted_risks() -> dict:
    return {"expired_reopened": _run_with_fresh_session(expire_accepted_risks_async)}


@celery_app.task(name="app.tasks.maintenance_tasks.dispatch_due_schedules")
def dispatch_due_schedules() -> dict:
    return {"triggered": _run_with_fresh_session(evaluate_due_schedules_async)}
