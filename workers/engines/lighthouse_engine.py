"""Performance & Core Web Vitals Lab Probe Engine Adapter."""

from __future__ import annotations

import json
import shutil
import subprocess
import time
from datetime import datetime, timezone
from typing import Any, Dict, List

from bs4 import BeautifulSoup
from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import (
    build_raw_result,
    not_tested_finding,
    redact_evidence,
    safe_fetch,
    safe_url_check,
)
from workers.engines._snapshot import get_hydrated_html


def _run_lighthouse_cli(url: str) -> Dict[str, Any] | None:
    binary = shutil.which("lighthouse")
    if not binary:
        return None
    proc = subprocess.run(
        [
            binary,
            url,
            "--output=json",
            "--output-path=stdout",
            "--quiet",
            "--chrome-flags=--headless --no-sandbox",
        ],
        capture_output=True,
        text=True,
        timeout=90,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        return None
    try:
        return json.loads(proc.stdout)
    except json.JSONDecodeError:
        return None


class LighthouseEngine(EngineAdapter):
    """Measures lab performance metrics via Lighthouse CLI or real HTTP/Playwright timing."""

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
                [CheckResult("PERF-000", "performance", "not_tested", err)],
            )

        lh_json = _run_lighthouse_cli(plan.target_url) if not self.config.allow_local_hosts else None
        t0 = time.perf_counter()
        try:
            resp = await safe_fetch(plan.target_url, self.config)
            ttfb_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        except Exception as exc:
            return build_raw_result(
                self.engine_name, plan.target_url, "failed",
                {"error": str(exc)}, [str(exc)], started_at,
                [CheckResult("PERF-000", "performance", "not_tested", str(exc))],
            )

        soup = BeautifulSoup(get_hydrated_html(self.config) or resp.text, "html.parser")
        blocking_scripts = [
            s.get("src", "")
            for s in soup.select("head script[src]")
            if not s.has_attr("async") and not s.has_attr("defer") and s.get("type") != "module"
        ]
        imgs_missing_dims = [
            img.get("src", "")
            for img in soup.find_all("img")
            if not (img.get("width") and img.get("height"))
        ]
        cache_control = resp.headers.get("cache-control", "")
        transfer_bytes = len(resp.content)

        checks = [
            CheckResult("PERF-001", "performance", "failed" if ttfb_ms > 1800 else "passed"),
            CheckResult("PERF-002", "performance", "failed" if blocking_scripts else "passed"),
            CheckResult("PERF-003", "performance", "failed" if imgs_missing_dims else "passed"),
            CheckResult("PERF-004", "performance", "passed" if cache_control else "failed"),
        ]

        metrics: Dict[str, Any] = {
            "measurement_mode": "lighthouse_cli" if lh_json else "http_lab_probe",
            "field_data_separate": True,
            "ttfb_ms": ttfb_ms,
            "html_bytes": transfer_bytes,
            "render_blocking_scripts": blocking_scripts[:15],
            "images_missing_dimensions": imgs_missing_dims[:15],
            "cache_control": cache_control,
            "lighthouse_available": bool(lh_json),
        }
        if lh_json:
            cats = lh_json.get("categories", {})
            metrics["lighthouse_performance_score"] = round((cats.get("performance", {}).get("score") or 0) * 100, 2)
        else:
            checks.append(CheckResult("PERF-CWV", "performance", "not_tested", "Lighthouse CLI binary not installed"))

        return build_raw_result(self.engine_name, plan.target_url, "completed", metrics, [], started_at, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "Performance measurement did not complete"
            return [not_tested_finding(self.engine_name, "PERF-000", "performance", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        if raw.data.get("ttfb_ms", 0) > 1800:
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="PERF-001",
                rule_version="1.0.0",
                severity="medium",
                confidence="high",
                verification="confirmed",
                title="Slow Time to First Byte (TTFB > 1800ms)",
                description=f"Observed TTFB of {raw.data['ttfb_ms']} ms in lab measurement.",
                recommendation="Add server-side caching, CDN edge caching, or optimize backend query latency.",
                target_url=raw.target_url,
                evidence=redact_evidence({"ttfb_ms": raw.data["ttfb_ms"]}),
                coverage_completed=True,
                category="performance",
                affected_asset=raw.target_url,
                location_pointer="timing:ttfb",
                confidence_rationale="Measured HTTP response timing directly.",
            ))

        if raw.data.get("render_blocking_scripts"):
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="PERF-002",
                rule_version="1.0.0",
                severity="medium",
                confidence="high",
                verification="confirmed",
                title="Render-blocking scripts in document <head>",
                description=f"Found {len(raw.data['render_blocking_scripts'])} synchronous script tag(s) without async/defer.",
                recommendation="Add defer or async attributes to non-critical head scripts.",
                target_url=raw.target_url,
                evidence=redact_evidence({"render_blocking_scripts": raw.data["render_blocking_scripts"]}),
                coverage_completed=True,
                category="performance",
                affected_asset=raw.target_url,
                location_pointer="head:script",
                confidence_rationale="Directly parsed <head> script elements from HTML.",
            ))

        if raw.data.get("images_missing_dimensions"):
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="PERF-003",
                rule_version="1.0.0",
                severity="low",
                confidence="high",
                verification="confirmed",
                title="Images missing explicit width and height attributes",
                description=f"{len(raw.data['images_missing_dimensions'])} image(s) lack width/height attributes, increasing CLS risk.",
                recommendation="Set explicit width and height attributes or CSS aspect-ratio on images.",
                target_url=raw.target_url,
                evidence=redact_evidence({"images_missing_dimensions": raw.data["images_missing_dimensions"]}),
                coverage_completed=True,
                category="performance",
                affected_asset=raw.target_url,
                location_pointer="html:img",
                confidence_rationale="Directly parsed <img> attributes in HTML.",
            ))

        if not raw.data.get("cache_control"):
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="PERF-004",
                rule_version="1.0.0",
                severity="informational",
                confidence="high",
                verification="confirmed",
                title="Missing Cache-Control response header",
                description="Document response does not specify Cache-Control policy.",
                recommendation="Configure appropriate Cache-Control directives for cacheable assets and HTML.",
                target_url=raw.target_url,
                evidence=redact_evidence({"cache_control": raw.data.get("cache_control", "")}),
                coverage_completed=True,
                category="performance",
                affected_asset=raw.target_url,
                location_pointer="header:cache-control",
                confidence_rationale="Directly observed HTTP response headers.",
            ))

        return findings
