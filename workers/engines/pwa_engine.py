"""Progressive Web App (PWA) Engine Adapter."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, List
from urllib.parse import urljoin

from bs4 import BeautifulSoup
from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import (
    build_origin,
    build_raw_result,
    not_tested_finding,
    redact_evidence,
    safe_fetch,
    safe_url_check,
)
from workers.engines._snapshot import get_hydrated_snapshot

_REQUIRED_MANIFEST_FIELDS = ("name", "short_name", "icons", "start_url", "display")
_SW_REGISTER_RE = re.compile(r"navigator\.serviceWorker\.register\s*\(", re.IGNORECASE)


class PwaEngine(EngineAdapter):
    """Audits web app manifest and service worker registration; marks optional/not_applicable on standard sites."""

    def __init__(self, config: EngineConfig):
        super().__init__(config)

    async def validate_config(self, config: Dict[str, Any]) -> bool:
        return True

    async def plan(self, target_url: str, scope_patterns: List[str]) -> Plan:
        return Plan(
            engine=self.engine_name,
            target_url=target_url,
            scope_patterns=scope_patterns,
            config=self.config,
            estimated_pages=1,
            estimated_duration_seconds=30,
            work_items=[target_url],
        )

    async def execute(self, plan: Plan) -> RawResult:
        started_at = datetime.now(timezone.utc)
        ok, err = safe_url_check(plan.target_url, self.config)
        if not ok:
            return build_raw_result(
                self.engine_name, plan.target_url, "not_tested",
                {"error": err}, [err or "URL validation failed"], started_at,
                [CheckResult("PWA-000", "frontend_ux", "not_tested", err)],
            )

        snap = get_hydrated_snapshot(self.config)
        html_source = snap.get("rendered_html") if snap else None
        if not html_source:
            try:
                resp = await safe_fetch(plan.target_url, self.config)
                html_source = resp.text
            except Exception as exc:
                return build_raw_result(
                    self.engine_name, plan.target_url, "failed",
                    {"error": str(exc)}, [str(exc)], started_at,
                    [CheckResult("PWA-000", "frontend_ux", "not_tested", str(exc))],
                )

        soup = BeautifulSoup(html_source, "html.parser")
        manifest_link = soup.find("link", attrs={"rel": lambda v: v and "manifest" in [x.lower() for x in (v if isinstance(v, list) else [v])]})
        origin = build_origin(plan.target_url)
        snap_manifest_href = snap.get("manifest_href") if snap else None
        if manifest_link and manifest_link.get("href"):
            candidate_manifests = [urljoin(plan.target_url, manifest_link["href"])]
        elif snap_manifest_href:
            candidate_manifests = [urljoin(plan.target_url, snap_manifest_href)]
        else:
            candidate_manifests = [urljoin(origin, "/manifest.webmanifest"), urljoin(origin, "/manifest.json")]

        manifest_url = candidate_manifests[0]
        manifest_json: Dict[str, Any] | None = None
        manifest_status: int | None = None
        for cand_url in candidate_manifests:
            try:
                m_resp = await safe_fetch(cand_url, self.config)
                manifest_status = m_resp.status_code
                manifest_url = cand_url
                if m_resp.status_code == 200:
                    manifest_json = json.loads(m_resp.text)
                    break
            except Exception:
                manifest_json = None

        sw_regs = int((snap or {}).get("service_worker_registrations") or 0)
        sw_detected = sw_regs > 0 or bool(_SW_REGISTER_RE.search(html_source))
        if manifest_json is None and not sw_detected:
            checks = [
                CheckResult("PWA-001", "frontend_ux", "not_applicable", "Standard site without PWA manifest or service worker"),
                CheckResult("PWA-002", "frontend_ux", "not_applicable", "Optional PWA capability"),
            ]
            return build_raw_result(
                self.engine_name, plan.target_url, "not_applicable",
                {"pwa_applicable": False, "manifest_status": manifest_status, "service_worker_detected": False},
                [], started_at, checks,
            )

        missing_fields = [f for f in _REQUIRED_MANIFEST_FIELDS if not (manifest_json or {}).get(f)]
        checks = [
            CheckResult("PWA-001", "frontend_ux", "failed" if missing_fields else "passed"),
            CheckResult("PWA-002", "frontend_ux", "passed" if sw_detected else "skipped", "Optional service worker"),
        ]
        data = {
            "pwa_applicable": True,
            "manifest_url": manifest_url,
            "manifest_status": manifest_status,
            "missing_manifest_fields": missing_fields,
            "service_worker_detected": sw_detected,
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status == "not_applicable":
            return []
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "PWA audit did not complete"
            return [not_tested_finding(self.engine_name, "PWA-000", "frontend_ux", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        missing = raw.data.get("missing_manifest_fields", [])
        if missing:
            findings.append(Finding(
                engine=self.engine_name, rule_id="PWA-001", rule_version="1.0.0",
                severity="low", confidence="high", verification="confirmed",
                title="Web App Manifest missing required fields",
                description=f"Manifest at {raw.data.get('manifest_url')} is missing: {', '.join(missing)}.",
                recommendation="Include name, short_name, icons, start_url, and display in the web app manifest.",
                target_url=raw.target_url, evidence=redact_evidence(raw.data),
                coverage_completed=True, category="frontend_ux", affected_asset=raw.target_url,
                location_pointer="manifest:json", confidence_rationale="Parsed Web App Manifest JSON directly.",
            ))
        return findings
