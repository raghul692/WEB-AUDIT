"""Truth-only frozen report snapshot builder from real PostgreSQL scan rows."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional, Tuple

from workers.base.sanitizer import EvidenceSanitizer

_SANITIZER = EvidenceSanitizer(strict_mode=True)

SEVERITY_ORDER: Dict[str, int] = {
    "critical": 0,
    "high": 1,
    "medium": 2,
    "low": 3,
    "informational": 4,
}

CATEGORY_META: List[Tuple[str, str, int]] = [
    ("security", "Security", 30),
    ("reliability", "Reliability", 15),
    ("performance", "Performance", 15),
    ("accessibility", "Accessibility", 10),
    ("seo", "SEO & Indexability", 10),
    ("frontend_ux", "Frontend UX & Mobile", 10),
    ("api", "API Contracts", 5),
    ("privacy", "Privacy & Consent", 5),
]

ENGINE_METADATA: Dict[str, Tuple[str, str]] = {
    "crawler": ("Bounded Asset Crawler", "discovery"),
    "http_headers": ("HTTP Security Headers", "security"),
    "dns_tls": ("DNS, CAA & TLS Posture", "security"),
    "zap_nuclei": ("Passive Signatures & Exposure", "security"),
    "backend_runtime": ("Backend Runtime & App Behavior", "security"),
    "browser": ("Headless Browser & DOM", "frontend_ux"),
    "compatibility": ("Cross-Browser Matrix", "frontend_ux"),
    "content_trust": ("Content Quality & Trust", "frontend_ux"),
    "pwa": ("Progressive Web App", "frontend_ux"),
    "lighthouse": ("Chromium Lab CWV (PerformanceObserver)", "performance"),
    "axe": ("Accessibility (Offline axe-core)", "accessibility"),
    "seo": ("SEO & Indexability Matrix", "seo"),
    "reliability": ("Reliability, Routing & 404", "reliability"),
    "privacy": ("Privacy, Cookies & Trackers", "privacy"),
    "deep_audit": ("Deep Source / API / DB Audit", "security"),
    "cloud_iac": ("Cloud & IaC Analyzer", "security"),
}


def format_utc_pair(value: Any) -> Tuple[str, str]:
    """Return (readable_utc, iso_utc) from a datetime or ISO string."""
    dt: Optional[datetime] = None
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, str) and value.strip():
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return value.strip(), value.strip()
    if dt is None:
        dt = datetime.now(timezone.utc)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%d %H:%M:%S UTC"), dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _extract_cwv_telemetry(
    findings_data: List[Dict[str, Any]],
    engine_jobs_data: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Extract real PerformanceObserver CWV metrics from PERF-* findings if recorded."""
    lh_job = next((j for j in engine_jobs_data if j.get("engine") == "lighthouse"), None)
    for item in findings_data:
        if not str(item.get("rule_id", "")).upper().startswith("PERF-"):
            continue
        ev = item.get("evidence_summary")
        if not isinstance(ev, dict):
            continue
        if any(ev.get(k) is not None for k in ("ttfb_ms", "fcp_ms", "lcp_ms", "cls", "tbt_ms")):
            return {
                "available": True,
                "measurement_mode": ev.get("measurement_mode") or "chromium_performance_observer",
                "measurement_label": ev.get("measurement_label") or "Chromium Lab PerformanceObserver",
                "ttfb_ms": ev.get("ttfb_ms"),
                "fcp_ms": ev.get("fcp_ms"),
                "lcp_ms": ev.get("lcp_ms"),
                "cls": ev.get("cls"),
                "tbt_ms": ev.get("tbt_ms"),
                "long_task_count": ev.get("long_task_count"),
                "lcp_element": ev.get("lcp_element"),
                "engine_state": (lh_job or {}).get("state", "completed"),
                "engine_error": (lh_job or {}).get("error"),
            }
    return {
        "available": False,
        "measurement_mode": None,
        "measurement_label": "Chromium Lab PerformanceObserver",
        "engine_state": (lh_job or {}).get("state", "not_tested"),
        "engine_error": (lh_job or {}).get("error"),
    }


def _extract_axe_telemetry(
    findings_data: List[Dict[str, Any]],
    engine_jobs_data: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Extract real axe-core v4.14.1 counts from AXE-* findings and axe EngineJob state."""
    axe_job = next((j for j in engine_jobs_data if j.get("engine") == "axe"), None)
    axe_findings = [f for f in findings_data if str(f.get("rule_id", "")).upper().startswith("AXE-")]
    if axe_findings:
        version = None
        passes_count = None
        total_nodes = 0
        for f in axe_findings:
            ev = f.get("evidence_summary") or {}
            if not isinstance(ev, dict):
                continue
            version = version or ev.get("axe_core_version")
            if passes_count is None and ev.get("passes_count") is not None:
                passes_count = int(ev["passes_count"])
            total_nodes += int(ev.get("nodes_count") or 0)
        return {
            "available": True,
            "engine_state": (axe_job or {}).get("state", "completed"),
            "axe_core_version": version or "4.14.1",
            "violations_count": len(axe_findings),
            "passes_count": passes_count,
            "nodes_count": total_nodes,
            "engine_error": (axe_job or {}).get("error"),
        }

    return {
        "available": False,
        "engine_state": (axe_job or {}).get("state", "not_tested"),
        "axe_core_version": None,
        "violations_count": 0 if (axe_job or {}).get("state") in ("completed", "passed") else None,
        "passes_count": None,
        "nodes_count": 0,
        "engine_error": (axe_job or {}).get("error"),
    }


def _compute_engine_outcome(state: str, findings_count: int) -> str:
    st = (state or "not_tested").lower()
    if st == "not_applicable":
        return "N/A"
    if st in ("failed", "not_tested", "skipped"):
        return "Not tested" if st == "not_tested" else ("Skipped" if st == "skipped" else "Failed")
    if st in ("completed", "passed"):
        return "Findings detected" if findings_count > 0 else "Passed"
    return st.replace("_", " ").title()


def _duration_seconds(started_at: Any, completed_at: Any) -> Optional[float]:
    if not isinstance(started_at, datetime) or not isinstance(completed_at, datetime):
        return None
    delta = (completed_at - started_at).total_seconds()
    return round(max(0.0, delta), 2)


def _serialize_finding_pair(finding: Any, occurrence: Any) -> Dict[str, Any]:
    raw_ev = getattr(occurrence, "evidence_summary", None) if occurrence is not None else None
    sanitized_ev = _SANITIZER.redact_json(raw_ev if isinstance(raw_ev, (dict, list)) else {})
    sev = str(getattr(finding, "severity", "informational")).lower()
    orig_sev = str(getattr(finding, "original_severity", sev)).lower()
    affected = str(
        getattr(finding, "affected_asset", "")
        or (getattr(occurrence, "target_url", "") if occurrence is not None else "")
    )
    location = str(
        getattr(finding, "location_pointer", "")
        or (getattr(occurrence, "location", "") if occurrence is not None else "")
    )
    selector = str(getattr(occurrence, "selector", "") or "") if occurrence is not None else ""
    return {
        "id": str(getattr(finding, "id", "")),
        "engine": str(getattr(finding, "engine", "")),
        "rule_id": str(getattr(finding, "rule_id", "")),
        "category": str(getattr(finding, "category", "security")).lower(),
        "severity": sev,
        "original_severity": orig_sev,
        "verification": str(getattr(finding, "verification", "not_tested")).lower(),
        "confidence": str(getattr(finding, "confidence", "medium")).lower(),
        "status": str(getattr(finding, "status", "new")).lower(),
        "title": str(getattr(finding, "title", "")),
        "description": str(getattr(finding, "description", "")),
        "recommendation": str(getattr(finding, "recommendation", "") or ""),
        "remediation_guidance": getattr(finding, "remediation_guidance", None),
        "affected_asset": affected,
        "location_pointer": location,
        "selector": selector,
        "evidence_source": str(getattr(finding, "evidence_source", "public_observation")),
        "evidence_summary": sanitized_ev,
    }


def _serialize_engine_jobs(
    engine_jobs: Iterable[Any],
    findings_by_engine: Dict[str, int],
) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    for job in engine_jobs:
        eng = str(getattr(job, "engine", ""))
        state = str(getattr(job, "state", "not_tested")).lower()
        cnt = int(findings_by_engine.get(eng, 0))
        label, default_cat = ENGINE_METADATA.get(eng, (eng.replace("_", " ").title(), "security"))
        rows.append(
            {
                "engine": eng,
                "label": label,
                "category": default_cat,
                "version": str(getattr(job, "engine_version", "1.0.0")),
                "state": state,
                "outcome": _compute_engine_outcome(state, cnt),
                "findings_count": cnt,
                "duration_seconds": _duration_seconds(
                    getattr(job, "started_at", None),
                    getattr(job, "completed_at", None),
                ),
                "error": str(getattr(job, "error", "") or "")[:240] or None,
            }
        )
    rows.sort(key=lambda r: (0 if r["engine"] == "crawler" else 1, r["engine"]))
    return rows


def build_report_snapshot_payload(
    *,
    report_id: str,
    report_version: int,
    generated_at: datetime,
    scan_run: Any,
    target: Any,
    workspace: Any = None,
    project: Any = None,
    brand_profile: Any = None,
    engine_jobs: Iterable[Any] = (),
    assets_count: int = 0,
    finding_pairs: Iterable[Tuple[Any, Any]] = (),
) -> Dict[str, Any]:
    """Assemble the canonical, truth-only v2 frozen report snapshot dictionary."""
    findings_list = [_serialize_finding_pair(f, occ) for f, occ in finding_pairs]
    findings_list.sort(
        key=lambda f: (
            SEVERITY_ORDER.get(f["severity"], 9),
            f["rule_id"],
            f["affected_asset"],
        )
    )

    findings_by_engine: Dict[str, int] = {}
    for item in findings_list:
        eng = item.get("engine") or ""
        if eng:
            findings_by_engine[eng] = findings_by_engine.get(eng, 0) + 1

    jobs_list = _serialize_engine_jobs(engine_jobs, findings_by_engine)
    cat_scores = dict(getattr(scan_run, "category_scores", None) or {})
    prof_snap = dict(getattr(scan_run, "profile_snapshot", None) or {})
    _, iso_utc = format_utc_pair(generated_at)

    cov_raw = getattr(scan_run, "coverage_pct", None)
    risk_raw = getattr(scan_run, "risk_score", None)

    return {
        "snapshot_version": 2,
        "report_id": report_id,
        "report_version": int(report_version),
        "generated_at": iso_utc,
        "scan_run_id": str(getattr(scan_run, "id", "")),
        "workspace_name": str(getattr(workspace, "name", "") or "") if workspace else None,
        "project_name": str(getattr(project, "name", "") or "") if project else None,
        "target_url": str(getattr(target, "url", "")),
        "target_domain": str(getattr(target, "domain", "")),
        "canonical_host": str(getattr(target, "canonical_host", "") or getattr(target, "domain", "")),
        "target_verified": bool(getattr(target, "verified", False)),
        "mode": str(getattr(scan_run, "mode", "public")),
        "state": str(getattr(scan_run, "state", "completed")),
        "stop_reason": getattr(scan_run, "stop_reason", None),
        "formula_version": str(getattr(scan_run, "formula_version", "1.0.0")),
        "coverage_pct": float(cov_raw) if cov_raw is not None else None,
        "coverage_status": cat_scores.get("coverage_status") or ("measured" if cov_raw is not None else "not_applicable"),
        "completed_applicable": int(cat_scores.get("completed_applicable") or 0),
        "planned_applicable": int(cat_scores.get("planned_applicable") or 0),
        "risk_score": float(risk_raw) if risk_raw is not None else None,
        "category_scores": cat_scores.get("categories") or {},
        "scope_hash": str(getattr(scan_run, "scope_hash", "") or ""),
        "assets_count": int(assets_count),
        "profile_snapshot": {
            "profile_name": prof_snap.get("profile_name") or "public-standard",
            "max_pages": prof_snap.get("max_pages"),
            "max_depth": prof_snap.get("max_depth"),
            "max_requests": prof_snap.get("max_requests"),
        },
        "engine_versions": dict(getattr(scan_run, "engine_versions_snapshot", None) or {}),
        "engine_jobs": jobs_list,
        "cwv_telemetry": _extract_cwv_telemetry(findings_list, jobs_list),
        "axe_telemetry": _extract_axe_telemetry(findings_list, jobs_list),
        "brand_profile": (
            {
                "agency_name": brand_profile.agency_name,
                "accent_hex": brand_profile.accent_hex,
                "footer_disclaimer": brand_profile.footer_disclaimer,
            }
            if brand_profile
            else None
        ),
        "findings": findings_list,
    }
