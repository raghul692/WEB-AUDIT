"""Individual Engine Task Execution Helper & Celery Task (public/deep queue aware)."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import asdict
from datetime import datetime
from typing import Any, Dict, List, Optional, Set

try:
    from services.orchestrator.app.dispatcher import celery_app
except ImportError:
    from app.dispatcher import celery_app  # type: ignore
from workers.base.engine_adapter import CheckResult, EngineConfig, Finding, RawResult
from workers.engines import get_engine

logger = logging.getLogger("orchestrator")


def serialize_engine_output(raw: RawResult, findings: List[Finding]) -> Dict[str, Any]:
    raw_dict = {
        "engine": raw.engine,
        "target_url": raw.target_url,
        "status": raw.status,
        "data": raw.data,
        "errors": list(raw.errors),
        "started_at": raw.started_at.isoformat(),
        "completed_at": raw.completed_at.isoformat(),
        "duration_seconds": raw.duration_seconds,
        "engine_version": raw.engine_version,
        "rule_pack_digest": raw.rule_pack_digest,
        "checks": [asdict(c) for c in raw.checks],
    }
    return {
        "status": raw.status,
        "engine": raw.engine,
        "findings_count": len(findings),
        "checks_count": len(raw.checks),
        "raw": raw_dict,
        "findings": [asdict(f) for f in findings],
    }


def deserialize_engine_output(payload: Dict[str, Any]) -> tuple[RawResult, List[Finding]]:
    r = payload["raw"]
    raw = RawResult(
        engine=r["engine"],
        target_url=r["target_url"],
        status=r["status"],
        data=r.get("data"),
        errors=list(r.get("errors", [])),
        started_at=datetime.fromisoformat(r["started_at"]),
        completed_at=datetime.fromisoformat(r["completed_at"]),
        duration_seconds=float(r.get("duration_seconds", 0.0)),
        engine_version=r.get("engine_version", "1.0.0"),
        rule_pack_digest=r.get("rule_pack_digest", "sha256:v1.0.0"),
        checks=[CheckResult(**c) for c in r.get("checks", [])],
    )
    findings = [Finding(**f) for f in payload.get("findings", [])]
    return raw, findings


async def execute_single_engine(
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
) -> tuple[RawResult, List[Finding]]:
    """Run one EngineAdapter end-to-end: validate -> plan -> execute -> normalize."""
    cfg_kwargs: Dict[str, Any] = {
        "engine": engine_name,
        "mode": mode,
        "discovered_urls": discovered_urls or [],
        "integration_context": integration_context or {},
        "allowed_ports": allowed_ports,
        "allow_local_hosts": allow_local_hosts,
    }
    if max_pages is not None:
        cfg_kwargs["max_pages"] = max_pages
    if max_depth is not None:
        cfg_kwargs["max_depth"] = max_depth
    if max_requests is not None:
        cfg_kwargs["max_requests"] = max_requests
    cfg = EngineConfig(**cfg_kwargs)
    adapter = get_engine(engine_name, cfg)
    await adapter.validate_config({"timeout_seconds": cfg.timeout_seconds})
    plan = await adapter.plan(target_url, scope_patterns)
    raw = await adapter.execute(plan)
    findings = await adapter.normalize(raw)
    return raw, findings


@celery_app.task(bind=True, name="app.tasks.engine_tasks.run_engine")
def run_engine(
    self,
    scan_run_id: str,
    engine: str,
    target_url: str,
    scope_patterns: Optional[List[str]] = None,
    mode: str = "public",
    discovered_urls: Optional[List[str]] = None,
    integration_context: Optional[Dict[str, Any]] = None,
    allowed_ports: Optional[List[int]] = None,
    allow_local_hosts: Optional[List[str]] = None,
    max_pages: Optional[int] = None,
    max_depth: Optional[int] = None,
    max_requests: Optional[int] = None,
) -> Dict[str, Any]:
    """Celery task executing a single engine adapter on the isolated worker plane."""
    try:
        raw, findings = asyncio.run(
            execute_single_engine(
                engine,
                target_url,
                scope_patterns or [],
                mode=mode,
                discovered_urls=discovered_urls,
                integration_context=integration_context,
                allowed_ports=set(allowed_ports) if allowed_ports is not None else None,
                allow_local_hosts=set(allow_local_hosts) if allow_local_hosts is not None else None,
                max_pages=max_pages,
                max_depth=max_depth,
                max_requests=max_requests,
            )
        )
        out = serialize_engine_output(raw, findings)
        out["scan_run_id"] = scan_run_id
        return out
    except (ValueError, PermissionError) as exc:
        logger.error("Non-retryable engine error '%s' for scan %s: %s", engine, scan_run_id, type(exc).__name__)
        raise
    except Exception as exc:
        logger.error("Engine '%s' failed for scan %s: %s", engine, scan_run_id, type(exc).__name__)
        raise self.retry(exc=exc, countdown=10, max_retries=1)
