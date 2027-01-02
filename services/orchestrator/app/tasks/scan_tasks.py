"""Durable Orchestrator Pipeline (idempotent, leased, circuit-broken, RLS-aware)."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from services.orchestrator.app.budget import BudgetEnforcer, BudgetLimits
    from services.orchestrator.app.circuit_breaker import check_circuit_breakers
    from services.orchestrator.app.dispatcher import celery_app, select_engine_queue
    from services.orchestrator.app.dlq import record_dlq_entry
    from services.orchestrator.app.leases import acquire_scan_lease, release_scan_lease, renew_scan_lease
    from services.orchestrator.app.normalizer import compute_finding_fingerprint
    from services.orchestrator.app.reporting import (
        build_report_snapshot_payload,
        generate_frozen_pdf_report,
        store_artifact_bytes,
    )
    from services.orchestrator.app.scoring import compute_ieee_scores
    from services.orchestrator.app.state_machine import ScanState, ScanStateMachine, TERMINAL_STATES
    from services.orchestrator.app.tasks.engine_tasks import deserialize_engine_output, execute_single_engine
    from services.orchestrator.app.webhooks import deliver_webhook
except ImportError:
    from app.budget import BudgetEnforcer, BudgetLimits  # type: ignore
    from app.circuit_breaker import check_circuit_breakers  # type: ignore
    from app.dispatcher import celery_app, select_engine_queue  # type: ignore
    from app.dlq import record_dlq_entry  # type: ignore
    from app.leases import acquire_scan_lease, release_scan_lease, renew_scan_lease  # type: ignore
    from app.normalizer import compute_finding_fingerprint  # type: ignore
    from app.reporting import (  # type: ignore
        build_report_snapshot_payload,
        generate_frozen_pdf_report,
        store_artifact_bytes,
    )
    from app.scoring import compute_ieee_scores  # type: ignore
    from app.state_machine import ScanState, ScanStateMachine, TERMINAL_STATES  # type: ignore
    from app.tasks.engine_tasks import deserialize_engine_output, execute_single_engine  # type: ignore
    from app.webhooks import deliver_webhook  # type: ignore

from workers.base.egress_validator import SSRFError, validate_url
from workers.base.sanitizer import EvidenceSanitizer
from workers.engines import PUBLIC_DEFAULT_ENGINES

logger = logging.getLogger("orchestrator")
_SANITIZER = EvidenceSanitizer(strict_mode=True)


async def _record_event(
    db: AsyncSession,
    workspace_id: UUID,
    scan_run_id: UUID,
    event_type: str,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    from app.models.scan_run import ScanEvent

    db.add(
        ScanEvent(
            id=uuid.uuid4(),
            workspace_id=workspace_id,
            scan_run_id=scan_run_id,
            event_type=event_type,
            actor_service="orchestrator",
            event_metadata=metadata or {},
        )
    )
    await db.flush()


async def _transition_scan(
    db: AsyncSession,
    sm: ScanStateMachine,
    scan_run: Any,
    to_state: ScanState,
    reason: str = "",
) -> None:
    from_state = ScanState(scan_run.state)
    sm.transition(from_state, to_state)
    scan_run.state = to_state.value
    scan_run.updated_at = datetime.now(timezone.utc)
    if to_state in TERMINAL_STATES:
        scan_run.completed_at = datetime.now(timezone.utc)
        if reason:
            scan_run.stop_reason = reason[:120]
    await _record_event(
        db,
        scan_run.workspace_id,
        scan_run.id,
        f"scan.{to_state.value}",
        {"from": from_state.value, "to": to_state.value, "reason": reason},
    )


async def _is_cancelled(db: AsyncSession, scan_run_id: UUID) -> bool:
    from app.models.scan_run import ScanRun

    res = await db.execute(select(ScanRun.state).where(ScanRun.id == scan_run_id))
    return res.scalar_one_or_none() == ScanState.CANCELLED.value


async def _persist_findings_and_evidence(
    db: AsyncSession,
    scan_run: Any,
    findings_list: List[Any],
) -> List[Dict[str, Any]]:
    from app.models.evidence_artifact import EvidenceArtifact
    from app.models.finding import Finding, FindingStatusHistory
    from app.models.occurrence import Occurrence

    persisted_summaries: List[Dict[str, Any]] = []
    now = datetime.now(timezone.utc)

    for f in findings_list:
        sanitized_ev = _SANITIZER.redact_json(f.evidence or {})
        ev_bytes = json.dumps(sanitized_ev, sort_keys=True, default=str).encode("utf-8")
        ev_sanitized = _SANITIZER.sanitize(ev_bytes)
        storage_key = f"workspaces/{scan_run.workspace_id}/scans/{scan_run.id}/{uuid.uuid4()}.json"
        store_artifact_bytes(storage_key, ev_sanitized.data)

        fp = compute_finding_fingerprint(
            str(scan_run.workspace_id), f.rule_id, f.affected_asset or f.target_url, f.location_pointer
        )
        existing = (
            await db.execute(
                select(Finding).where(Finding.workspace_id == scan_run.workspace_id, Finding.fingerprint == fp)
            )
        ).scalar_one_or_none()

        ev_source = getattr(f, "evidence_source", None) or (
            "source_review" if f.engine in ("deep_audit", "cloud_iac") and f.category != "api" else "public_observation"
        )

        if existing:
            existing.latest_scan_run_id = scan_run.id
            existing.last_seen_at = now
            existing.verification = f.verification
            existing.confidence = f.confidence
            if existing.status in ("resolved", "false_positive") and f.verification in ("confirmed", "likely", "potential"):
                old_st = existing.status
                existing.status = "reopened"
                existing.version = (existing.version or 1) + 1
                if scan_run.requested_by:
                    db.add(
                        FindingStatusHistory(
                            id=uuid.uuid4(),
                            workspace_id=scan_run.workspace_id,
                            finding_id=existing.id,
                            old_status=old_st,
                            new_status="reopened",
                            changed_by=scan_run.requested_by,
                            rationale="Re-observed in subsequent scan run with new evidence",
                        )
                    )
            finding_row = existing
        else:
            finding_row = Finding(
                id=uuid.uuid4(),
                workspace_id=scan_run.workspace_id,
                project_id=scan_run.project_id,
                latest_scan_run_id=scan_run.id,
                engine=f.engine,
                rule_id=f.rule_id,
                rule_version=f.rule_version,
                category=f.category,
                severity=f.severity,
                original_severity=f.severity,
                confidence=f.confidence,
                confidence_rationale=f.confidence_rationale,
                verification=f.verification,
                status="new",
                evidence_source=ev_source,
                title=f.title[:255],
                description=f.description,
                recommendation=f.recommendation,
                affected_asset=f.affected_asset or f.target_url,
                location_pointer=f.location_pointer[:500],
                coverage_completed=f.coverage_completed,
                fingerprint=fp,
                first_seen_at=now,
                last_seen_at=now,
            )
            db.add(finding_row)
            await db.flush()

        # Idempotent occurrence guard per (finding_id, scan_run_id)
        existing_occ = (
            await db.execute(
                select(Occurrence).where(
                    Occurrence.finding_id == finding_row.id,
                    Occurrence.scan_run_id == scan_run.id,
                )
            )
        ).scalar_one_or_none()
        if existing_occ:
            existing_occ.last_seen_at = now
            occ = existing_occ
        else:
            occ = Occurrence(
                id=uuid.uuid4(),
                workspace_id=scan_run.workspace_id,
                finding_id=finding_row.id,
                scan_run_id=scan_run.id,
                target_url=f.target_url,
                location=f.location_pointer[:500],
                evidence_ref=storage_key,
                evidence_summary=sanitized_ev,
                engine_version=f.engine_version,
                evidence_source=ev_source,
                verification=f.verification,
                first_seen_at=now,
                last_seen_at=now,
            )
            db.add(occ)
            await db.flush()

            db.add(
                EvidenceArtifact(
                    id=uuid.uuid4(),
                    workspace_id=scan_run.workspace_id,
                    scan_run_id=scan_run.id,
                    occurrence_id=occ.id,
                    content_type="application/json",
                    sanitized=True,
                    redaction_state="redacted",
                    storage_key=storage_key,
                    size_bytes=len(ev_sanitized.data),
                    sha256=ev_sanitized.sha256,
                )
            )
        persisted_summaries.append(
            {
                "id": str(finding_row.id),
                "rule_id": finding_row.rule_id,
                "severity": finding_row.severity,
                "verification": finding_row.verification,
                "confidence": finding_row.confidence,
                "category": finding_row.category,
                "title": finding_row.title,
            }
        )

    await db.flush()
    return persisted_summaries


async def _dispatch_workspace_webhooks(
    db: AsyncSession,
    workspace_id: UUID,
    event_type: str,
    payload: Dict[str, Any],
    allow_local_hosts: Optional[Set[str]] = None,
) -> None:
    from app.models.operations import WebhookDelivery, WebhookEndpoint
    from app.services.secret_broker import decrypt_secret, resolve_secret

    endpoints = (
        await db.execute(
            select(WebhookEndpoint).where(
                WebhookEndpoint.workspace_id == workspace_id,
                WebhookEndpoint.is_active.is_(True),
            )
        )
    ).scalars().all()
    for ep in endpoints:
        if ep.event_types and event_type not in ep.event_types:
            continue
        raw_secret = decrypt_secret(ep.encrypted_secret) if getattr(ep, "encrypted_secret", None) else None
        if not raw_secret and ep.secret_ref:
            raw_secret = await resolve_secret(db, workspace_id, ep.secret_ref)
        if not raw_secret:
            logger.warning("Skipping webhook %s: signing secret unavailable", ep.id)
            continue

        delivery_id = str(uuid.uuid4())
        outcome = await deliver_webhook(
            url=ep.url,
            secret=raw_secret,
            event_type=event_type,
            delivery_id=delivery_id,
            payload=payload,
            allow_local_hosts=allow_local_hosts,
        )
        db.add(
            WebhookDelivery(
                id=uuid.uuid4(),
                workspace_id=workspace_id,
                webhook_endpoint_id=ep.id,
                event_id=UUID(delivery_id),
                event_type=event_type,
                payload_hash=outcome["payload_hash"],
                status=outcome["status"],
                response_code=outcome.get("response_code"),
                response_body=outcome.get("response_body"),
                attempt_number=1,
                completed_at=datetime.now(timezone.utc),
            )
        )


async def _run_engine_step(
    scan_run_id: UUID,
    engine_name: str,
    target_url: str,
    scope_patterns: List[str],
    mode: str = "public",
    discovered_urls: Optional[List[str]] = None,
    integration_context: Optional[Dict[str, Any]] = None,
    allowed_ports: Optional[Set[int]] = None,
    allow_local_hosts: Optional[Set[str]] = None,
    max_pages: Optional[int] = None,
    max_depth: Optional[int] = None,
    max_requests: Optional[int] = None,
):
    if os.environ.get("DISTRIBUTED_ENGINE_WORKERS", "false").lower() == "true":
        queue_name = select_engine_queue(mode, engine_name)
        async_res = celery_app.send_task(
            "app.tasks.engine_tasks.run_engine",
            kwargs={
                "scan_run_id": str(scan_run_id),
                "engine": engine_name,
                "target_url": target_url,
                "scope_patterns": scope_patterns,
                "mode": mode,
                "discovered_urls": discovered_urls or [],
                "integration_context": integration_context or {},
                "allowed_ports": sorted(allowed_ports) if allowed_ports is not None else None,
                "allow_local_hosts": sorted(allow_local_hosts) if allow_local_hosts is not None else None,
                "max_pages": max_pages,
                "max_depth": max_depth,
                "max_requests": max_requests,
            },
            queue=queue_name,
        )
        # Non-blocking asyncio poll loop with bounded timeout (no Celery thread deadlock)
        deadline = asyncio.get_event_loop().time() + 180.0
        while not async_res.ready():
            if asyncio.get_event_loop().time() >= deadline:
                celery_app.control.revoke(async_res.id, terminate=True)
                raise TimeoutError(f"Engine '{engine_name}' timed out after 180s")
            await asyncio.sleep(0.5)
        payload = async_res.get(propagate=True, disable_sync_subtasks=False)
        return deserialize_engine_output(payload)

    return await execute_single_engine(
        engine_name,
        target_url,
        scope_patterns,
        mode=mode,
        discovered_urls=discovered_urls,
        integration_context=integration_context,
        allowed_ports=allowed_ports,
        allow_local_hosts=allow_local_hosts,
        max_pages=max_pages,
        max_depth=max_depth,
        max_requests=max_requests,
    )


async def execute_scan_pipeline(
    db: AsyncSession,
    scan_run_id: UUID,
    engines_override: Optional[List[str]] = None,
    allowed_ports: Optional[Set[int]] = None,
    allow_local_hosts: Optional[Set[str]] = None,
) -> Dict[str, Any]:
    """Execute the full idempotent, leased ScanRun lifecycle."""
    from app.db.rls import resolve_scan_run_workspace, set_rls_context
    from app.models.engine_job import EngineJob
    from app.models.governance import ReportSnapshot
    from app.models.operations import UsageRecord
    from app.models.report import Report
    from app.models.scan_run import ScanAsset, ScanRun
    from app.models.scope_snapshot import ScopeSnapshot
    from app.models.target import Target

    ws_id = await resolve_scan_run_workspace(db, scan_run_id)
    if not ws_id:
        raise ValueError(f"ScanRun {scan_run_id} not found")
    await set_rls_context(db, workspace_id=ws_id)

    scan_run = (await db.execute(select(ScanRun).where(ScanRun.id == scan_run_id))).scalar_one_or_none()
    if not scan_run:
        raise ValueError(f"ScanRun {scan_run_id} not found")

    # Idempotency guard: duplicate delivery on terminal scan is a safe no-op
    if ScanState(scan_run.state) in TERMINAL_STATES:
        return {"status": scan_run.state, "scan_run_id": str(scan_run.id), "duplicate_delivery": True}

    lease_owner = await acquire_scan_lease(db, scan_run.id)
    if not lease_owner:
        return {"status": "already_leased", "scan_run_id": str(scan_run.id)}

    try:
        target = (await db.execute(select(Target).where(Target.id == scan_run.target_id))).scalar_one()
        pool_name = "engines_deep" if scan_run.mode == "deep" else "engines_public"

        allowed, cb_reason = await check_circuit_breakers(db, scan_run.workspace_id, target.canonical_host, pool=pool_name)
        if not allowed:
            sm = ScanStateMachine()
            await _transition_scan(db, sm, scan_run, ScanState.REJECTED, cb_reason or "circuit_breaker_open")
            await db.commit()
            return {"status": "rejected", "reason": cb_reason}

        snapshot = (await db.execute(select(ScopeSnapshot).where(ScopeSnapshot.scan_run_id == scan_run.id))).scalar_one_or_none()
        scope_patterns: List[str] = []
        if snapshot and isinstance(snapshot.snapshot_data, dict):
            for rule in snapshot.snapshot_data.get("rules", []):
                prefix = "" if rule.get("is_include", True) else "!"
                scope_patterns.append(f"{prefix}{rule['pattern']}")

        sm = ScanStateMachine()
        prof = scan_run.profile_snapshot or {}
        budget = BudgetEnforcer(
            BudgetLimits(
                max_pages=int(prof.get("max_pages", 100)),
                max_depth=int(prof.get("max_depth", 4)),
                max_requests=int(prof.get("max_requests", 500)),
            )
        )

        if scan_run.state == ScanState.QUEUED.value:
            await _transition_scan(db, sm, scan_run, ScanState.VALIDATING, "Starting SSRF and scope validation")
            await db.commit()

        if not allow_local_hosts:
            try:
                validate_url(target.url, allowed_ports=allowed_ports)
            except SSRFError as exc:
                await _transition_scan(db, sm, scan_run, ScanState.REJECTED, str(exc))
                await db.commit()
                return {"status": "rejected", "reason": str(exc)}

        if await _is_cancelled(db, scan_run.id):
            return {"status": "cancelled"}

        if scan_run.state == ScanState.VALIDATING.value:
            await _transition_scan(db, sm, scan_run, ScanState.DISCOVERING, "Running bounded crawler")
            await db.commit()

        crawler_raw, crawler_findings = await _run_engine_step(
            scan_run.id, "crawler", target.url, scope_patterns, mode=scan_run.mode,
            allowed_ports=allowed_ports, allow_local_hosts=allow_local_hosts,
            max_pages=budget.limits.max_pages,
            max_depth=budget.limits.max_depth,
            max_requests=budget.limits.max_requests,
        )
        discovered_urls: List[str] = []
        for asset in (crawler_raw.data or {}).get("assets", [])[: budget.limits.max_pages]:
            discovered_urls.append(asset.get("canonical_url") or asset.get("discovered_url"))
            db.add(
                ScanAsset(
                    id=uuid.uuid4(),
                    workspace_id=scan_run.workspace_id,
                    scan_run_id=scan_run.id,
                    target_id=target.id,
                    asset_type="page",
                    discovered_url=asset.get("discovered_url", target.url),
                    canonical_url=asset.get("canonical_url", target.url),
                    source=asset.get("source", "crawler"),
                    status_code=asset.get("status_code"),
                    content_type=asset.get("content_type"),
                    fetch_status=asset.get("fetch_status", "fetched"),
                    scope_disposition=asset.get("scope_disposition", "include"),
                    depth=min(int(asset.get("depth", 0)), budget.limits.max_depth),
                )
            )
        budget.consume(pages=len(discovered_urls), requests=(crawler_raw.data or {}).get("requests_made", 1))
        await renew_scan_lease(db, scan_run.id, lease_owner)
        await db.commit()

        if scan_run.state == ScanState.DISCOVERING.value:
            await _transition_scan(db, sm, scan_run, ScanState.SCANNING, "Executing planned audit engines")
            await db.commit()

        selected_engines = engines_override or prof.get("engines") or list(PUBLIC_DEFAULT_ENGINES)
        if scan_run.mode == "deep" and "deep_audit" not in selected_engines:
            selected_engines = list(selected_engines) + ["deep_audit"]

        hydrated_snapshot = (crawler_raw.data or {}).get("hydrated_snapshot")
        snapshot_engines = {"seo", "axe", "pwa", "privacy", "lighthouse"}
        all_findings = list(crawler_findings)
        all_checks = list(crawler_raw.checks)
        engine_versions: Dict[str, str] = {"crawler": crawler_raw.engine_version}
        has_warnings = crawler_raw.status in ("failed", "not_tested")

        for eng_name in selected_engines:
            if eng_name == "crawler":
                existing_job = (
                    await db.execute(
                        select(EngineJob).where(EngineJob.scan_run_id == scan_run.id, EngineJob.engine == "crawler")
                    )
                ).scalar_one_or_none()
                if not existing_job:
                    db.add(
                        EngineJob(
                            id=uuid.uuid4(),
                            workspace_id=scan_run.workspace_id,
                            scan_run_id=scan_run.id,
                            engine="crawler",
                            engine_version=crawler_raw.engine_version,
                            state=crawler_raw.status,
                            started_at=crawler_raw.started_at,
                            completed_at=crawler_raw.completed_at,
                        )
                    )
                continue

            if await _is_cancelled(db, scan_run.id):
                return {"status": "cancelled"}

            eng_allowed, eng_reason = await check_circuit_breakers(
                db, scan_run.workspace_id, target.canonical_host, pool=pool_name, engine=eng_name
            )
            job = (
                await db.execute(
                    select(EngineJob).where(EngineJob.scan_run_id == scan_run.id, EngineJob.engine == eng_name)
                )
            ).scalar_one_or_none()
            if not job:
                job = EngineJob(
                    id=uuid.uuid4(),
                    workspace_id=scan_run.workspace_id,
                    scan_run_id=scan_run.id,
                    engine=eng_name,
                    state="queued",
                    attempt_count=0,
                )
                db.add(job)
                await db.flush()

            if not eng_allowed:
                job.state = "skipped"
                job.error = eng_reason
                job.completed_at = datetime.now(timezone.utc)
                has_warnings = True
                continue

            job.state = "running"
            job.attempt_count = (job.attempt_count or 0) + 1
            job.started_at = datetime.now(timezone.utc)
            await db.commit()

            try:
                eng_ctx = (
                    {"hydrated_snapshot": hydrated_snapshot}
                    if (hydrated_snapshot and eng_name in snapshot_engines)
                    else None
                )
                raw, eng_findings = await _run_engine_step(
                    scan_run.id, eng_name, target.url, scope_patterns, mode=scan_run.mode,
                    discovered_urls=discovered_urls, integration_context=eng_ctx,
                    allowed_ports=allowed_ports, allow_local_hosts=allow_local_hosts,
                )
                job.state = raw.status
                job.completed_at = raw.completed_at
                job.engine_version = raw.engine_version
                engine_versions[eng_name] = raw.engine_version
                if raw.errors:
                    job.error = "; ".join(raw.errors)[:1000]
                if raw.status in ("failed", "not_tested"):
                    has_warnings = True
                all_findings.extend(eng_findings)
                all_checks.extend(raw.checks)
                budget.consume(requests=1)
            except Exception as exc:
                job.state = "failed"
                job.error = str(exc)[:1000]
                job.completed_at = datetime.now(timezone.utc)
                has_warnings = True
            await renew_scan_lease(db, scan_run.id, lease_owner)
            await db.commit()

        scan_run.engine_versions_snapshot = engine_versions
        await db.commit()

        await _transition_scan(db, sm, scan_run, ScanState.NORMALIZING, "Sanitizing, deduplicating, and scoring")
        persisted_findings = await _persist_findings_and_evidence(db, scan_run, all_findings)
        score_result = compute_ieee_scores(all_findings, all_checks)
        scan_run.formula_version = score_result.formula_version
        scan_run.coverage_pct = score_result.coverage_pct
        scan_run.risk_score = score_result.overall_score
        scan_run.category_scores = score_result.to_dict()
        scan_run.budget_consumed = budget.get_consumed()
        await db.commit()

        await _transition_scan(db, sm, scan_run, ScanState.REPORTING, "Generating frozen PDF report")
        terminal_state = ScanState.COMPLETED_WITH_WARNINGS if has_warnings else ScanState.COMPLETED

        max_ver = (
            await db.execute(select(func.max(Report.version)).where(Report.scan_run_id == scan_run.id))
        ).scalar() or 0
        next_version = int(max_ver) + 1
        report_id = uuid.uuid4()
        generated_at = datetime.now(timezone.utc)

        from app.models.finding import Finding
        from app.models.governance import ReportBrandProfile
        from app.models.occurrence import Occurrence
        from app.models.project import Project
        from app.models.workspace import Workspace

        workspace = (await db.execute(select(Workspace).where(Workspace.id == scan_run.workspace_id))).scalar_one_or_none()
        project = (await db.execute(select(Project).where(Project.id == scan_run.project_id))).scalar_one_or_none()
        brand_profile = (
            await db.execute(select(ReportBrandProfile).where(ReportBrandProfile.workspace_id == scan_run.workspace_id))
        ).scalar_one_or_none()
        jobs_rows = (
            await db.execute(select(EngineJob).where(EngineJob.scan_run_id == scan_run.id))
        ).scalars().all()
        finding_pairs = (
            await db.execute(
                select(Finding, Occurrence)
                .join(Occurrence, Occurrence.finding_id == Finding.id)
                .where(Occurrence.scan_run_id == scan_run.id, Finding.workspace_id == scan_run.workspace_id)
            )
        ).all()
        snap_payload = build_report_snapshot_payload(
            report_id=str(report_id),
            report_version=next_version,
            generated_at=generated_at,
            scan_run=scan_run,
            target=target,
            workspace=workspace,
            project=project,
            brand_profile=brand_profile,
            engine_jobs=jobs_rows,
            assets_count=len(discovered_urls),
            finding_pairs=[(f, occ) for f, occ in finding_pairs],
        )
        snap_payload["state"] = terminal_state.value

        report_key = f"workspaces/{scan_run.workspace_id}/reports/{scan_run.id}/report-v{next_version}.pdf"
        report = Report(
            id=report_id,
            workspace_id=scan_run.workspace_id,
            scan_run_id=scan_run.id,
            format="pdf",
            version=next_version,
            storage_key=report_key,
            sha256="",
            status="pending",
            generated_at=generated_at,
        )
        db.add(report)
        await db.flush()
        db.add(
            ReportSnapshot(
                id=uuid.uuid4(),
                workspace_id=scan_run.workspace_id,
                report_id=report.id,
                scan_run_id=scan_run.id,
                snapshot_payload=snap_payload,
                snapshot_sha256=hashlib.sha256(json.dumps(snap_payload, sort_keys=True).encode("utf-8")).hexdigest(),
            )
        )
        try:
            pdf_bytes, pdf_sha256 = generate_frozen_pdf_report(snap_payload)
            store_artifact_bytes(report_key, pdf_bytes)
            report.sha256 = pdf_sha256
            report.status = "ready"
        except Exception as exc:
            logger.error("Report storage failed for scan %s: %s", scan_run.id, type(exc).__name__)
            report.status = "failed"
            has_warnings = True
            terminal_state = ScanState.COMPLETED_WITH_WARNINGS

        db.add(
            UsageRecord(
                id=uuid.uuid4(),
                workspace_id=scan_run.workspace_id,
                resource_type="scan_run",
                resource_id=scan_run.id,
                amount=1,
                unit="scan",
            )
        )
        await _transition_scan(db, sm, scan_run, terminal_state, "Scan pipeline completed")
        await _dispatch_workspace_webhooks(
            db,
            scan_run.workspace_id,
            "scan.completed",
            {
                "scan_run_id": str(scan_run.id),
                "state": terminal_state.value,
                "coverage_pct": score_result.coverage_pct,
                "coverage_status": score_result.coverage_status,
            },
            allow_local_hosts=allow_local_hosts,
        )
        await db.commit()

        return {
            "status": terminal_state.value,
            "scan_run_id": str(scan_run.id),
            "report_id": str(report.id),
            "report_status": report.status,
            "findings_count": len(persisted_findings),
            "coverage_pct": score_result.coverage_pct,
            "coverage_status": score_result.coverage_status,
            "risk_score": score_result.overall_score,
        }
    finally:
        await release_scan_lease(db, scan_run.id, lease_owner)
        await db.commit()


@celery_app.task(bind=True, name="app.tasks.scan_tasks.run_scan_pipeline")
def run_scan_pipeline(self, scan_run_id: str):
    """Celery task wrapper opening a loop-isolated async DB session."""
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from sqlalchemy.pool import NullPool
    from app.core.config import settings

    async def _runner():
        task_engine = create_async_engine(settings.database_url, poolclass=NullPool, echo=False)
        maker = async_sessionmaker(task_engine, class_=AsyncSession, expire_on_commit=False)
        try:
            async with maker() as session:
                try:
                    return await execute_scan_pipeline(session, UUID(scan_run_id))
                except Exception as exc:
                    if getattr(self.request, "retries", 0) >= 2:
                        try:
                            from app.db.rls import resolve_scan_run_workspace, set_rls_context
                            from app.models.scan_run import ScanRun

                            sr_uuid = UUID(scan_run_id)
                            ws_id = await resolve_scan_run_workspace(session, sr_uuid)
                            if ws_id:
                                await set_rls_context(session, workspace_id=ws_id)
                                sr = (await session.execute(select(ScanRun).where(ScanRun.id == sr_uuid))).scalar_one_or_none()
                                if sr and ScanState(sr.state) not in TERMINAL_STATES:
                                    await _transition_scan(
                                        session, ScanStateMachine(), sr, ScanState.FAILED,
                                        f"Pipeline retries exhausted ({type(exc).__name__})",
                                    )
                        except Exception:
                            logger.exception("Failed to transition exhausted scan %s to failed", scan_run_id)
                        await record_dlq_entry(
                            session,
                            queue_name="orchestrator",
                            task_name=self.name,
                            payload={"scan_run_id": scan_run_id},
                            error=str(exc),
                            attempts=getattr(self.request, "retries", 0) + 1,
                        )
                        await session.commit()
                    raise
        finally:
            await task_engine.dispose()

    try:
        return asyncio.run(_runner())
    except Exception as exc:
        logger.error("Scan pipeline %s failed: %s", scan_run_id, type(exc).__name__)
        raise self.retry(exc=exc, countdown=30, max_retries=2)
