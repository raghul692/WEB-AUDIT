"""Async frozen snapshot PDF report renderer (marks failed on storage error)."""

from __future__ import annotations

import asyncio
import logging
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from services.orchestrator.app.dispatcher import celery_app
    from services.orchestrator.app.reporting import generate_frozen_pdf_report, store_artifact_bytes
except ImportError:
    from app.dispatcher import celery_app  # type: ignore
    from app.reporting import generate_frozen_pdf_report, store_artifact_bytes  # type: ignore

logger = logging.getLogger("orchestrator.reports")


async def render_report_async(db: AsyncSession, report_id: UUID) -> dict:
    from app.models.governance import ReportSnapshot
    from app.models.report import Report

    report = (await db.execute(select(Report).where(Report.id == report_id))).scalar_one_or_none()
    if not report:
        return {"status": "missing", "report_id": str(report_id)}
    if report.status == "ready":
        return {"status": "ready", "report_id": str(report.id), "sha256": report.sha256}

    snap = (await db.execute(select(ReportSnapshot).where(ReportSnapshot.report_id == report.id))).scalar_one_or_none()
    if not snap:
        report.status = "failed"
        await db.commit()
        return {"status": "failed", "reason": "missing_snapshot"}

    try:
        pdf_bytes, sha256 = generate_frozen_pdf_report(snap.snapshot_payload)
        store_artifact_bytes(report.storage_key, pdf_bytes)
        report.sha256 = sha256
        report.status = "ready"
        await db.commit()
        return {"status": "ready", "report_id": str(report.id), "sha256": sha256}
    except Exception as exc:
        logger.error("Report generation failed for %s: %s", report.id, type(exc).__name__)
        report.status = "failed"
        await db.commit()
        return {"status": "failed", "reason": type(exc).__name__}


@celery_app.task(name="app.tasks.report_tasks.generate_report")
def generate_report(report_id: str) -> dict:
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from sqlalchemy.pool import NullPool
    from app.core.config import settings

    async def _runner():
        engine = create_async_engine(settings.database_url, poolclass=NullPool, echo=False)
        maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
        try:
            async with maker() as session:
                return await render_report_async(session, UUID(report_id))
        finally:
            await engine.dispose()

    return asyncio.run(_runner())
