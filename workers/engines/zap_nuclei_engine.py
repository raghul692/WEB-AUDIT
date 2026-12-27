"""Passive Security Exposure & Optional Nuclei Engine Adapter."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from datetime import datetime, timezone
from typing import Any, Dict, List

from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import (
    build_raw_result,
    not_tested_finding,
    redact_evidence,
    safe_fetch,
    safe_url_check,
)

_DIR_LISTING_RE = re.compile(r"<title>\s*Index of\s*/", re.IGNORECASE)


def _run_nuclei_safe(url: str) -> tuple[bool, List[Dict[str, Any]], str]:
    binary = shutil.which("nuclei")
    if not binary:
        return False, [], "nuclei CLI binary not installed"
    proc = subprocess.run(
        [
            binary,
            "-u", url,
            "-tags", "misconfig,headers,exposure",
            "-severity", "info,low,medium,high,critical",
            "-jsonl",
            "-silent",
            "-no-interactsh",
        ],
        capture_output=True,
        text=True,
        timeout=90,
        check=False,
    )
    items: List[Dict[str, Any]] = []
    for line in proc.stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            items.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    return True, items, ""


class ZapNucleiEngine(EngineAdapter):
    """Executes passive exposure checks (open directory indexing); runs optional Nuclei CLI only when installed."""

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
            estimated_duration_seconds=90,
            work_items=[target_url],
        )

    async def execute(self, plan: Plan) -> RawResult:
        started_at = datetime.now(timezone.utc)
        ok, err = safe_url_check(plan.target_url, self.config)
        if not ok:
            return build_raw_result(
                self.engine_name, plan.target_url, "not_tested",
                {"error": err}, [err or "URL validation failed"], started_at,
                [CheckResult("SEC-ZN-000", "security", "not_tested", err)],
            )

        try:
            resp = await safe_fetch(plan.target_url, self.config)
        except Exception as exc:
            return build_raw_result(
                self.engine_name, plan.target_url, "failed",
                {"error": str(exc)}, [str(exc)], started_at,
                [CheckResult("SEC-ZN-000", "security", "not_tested", str(exc))],
            )

        dir_listing = bool(_DIR_LISTING_RE.search(resp.text))
        nuclei_ran, nuclei_items, nuclei_note = (False, [], "Disabled for local fixture host") if self.config.allow_local_hosts else _run_nuclei_safe(plan.target_url)

        checks = [
            CheckResult("SEC-ZN-001", "security", "failed" if dir_listing else "passed"),
            CheckResult("SEC-ZN-NUCLEI", "security", ("failed" if nuclei_items else "passed") if nuclei_ran else "not_tested", nuclei_note or None),
        ]
        data = {
            "execution_mode": "nuclei_cli_and_passive" if nuclei_ran else "passive_signatures_only",
            "passive_checks_executed": ["open_directory_indexing"],
            "directory_listing_detected": dir_listing,
            "nuclei_ran": nuclei_ran,
            "nuclei_note": nuclei_note,
            "nuclei_findings": nuclei_items[:25],
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "Passive security check did not complete"
            return [not_tested_finding(self.engine_name, "SEC-ZN-000", "security", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        if raw.data.get("directory_listing_detected"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="SEC-ZN-001", rule_version="1.0.0",
                severity="medium", confidence="high", verification="confirmed",
                title="Open directory listing exposed",
                description="HTTP response indicates an auto-generated directory index ('Index of /').",
                recommendation="Disable directory indexing (AutoIndex off) on the web server.",
                target_url=raw.target_url, evidence=redact_evidence({"directory_listing": True}),
                coverage_completed=True, category="security", affected_asset=raw.target_url,
                location_pointer="response:title", confidence_rationale="Matched directory index signature in HTML.",
            ))
        for item in raw.data.get("nuclei_findings", []):
            info = item.get("info", {})
            sev = str(info.get("severity", "informational")).lower()
            if sev == "info":
                sev = "informational"
            findings.append(Finding(
                engine=self.engine_name, rule_id=f"NUC-{item.get('template-id', 'unknown')}", rule_version="1.0.0",
                severity=sev if sev in ("critical", "high", "medium", "low", "informational") else "informational",
                confidence="medium", verification="likely",
                title=str(info.get("name", "Nuclei passive observation"))[:255],
                description=str(info.get("description", "Curated Nuclei safe template match.")),
                recommendation="Review template match and verify configuration.",
                target_url=raw.target_url, evidence=redact_evidence(item),
                coverage_completed=True, category="security", affected_asset=item.get("matched-at", raw.target_url),
                location_pointer=str(item.get("template-id", "")), confidence_rationale="Curated safe Nuclei template match.",
            ))
        return findings
