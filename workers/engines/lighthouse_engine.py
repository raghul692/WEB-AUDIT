"""Chromium Lab Core Web Vitals (PerformanceObserver) & HTTP Lab Probe Engine Adapter."""

from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from bs4 import BeautifulSoup
from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import (
    build_raw_result,
    not_tested_finding,
    redact_evidence,
    safe_fetch,
    safe_url_check,
)
from workers.engines._snapshot import get_hydrated_snapshot

_TTFB_THRESHOLD_MS = 1800.0
_FCP_THRESHOLD_MS = 1800.0
_LCP_THRESHOLD_MS = 2500.0
_CLS_THRESHOLD = 0.1
_TBT_THRESHOLD_MS = 200.0


def _cwv_evidence_summary(data: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "measurement_mode": data.get("measurement_mode"),
        "measurement_label": data.get("measurement_label"),
        "ttfb_ms": data.get("ttfb_ms"),
        "fcp_ms": data.get("fcp_ms"),
        "lcp_ms": data.get("lcp_ms"),
        "lcp_element": data.get("lcp_element"),
        "cls": data.get("cls"),
        "tbt_ms": data.get("tbt_ms"),
        "long_task_count": data.get("long_task_count"),
        "field_data_separate": True,
    }


def _metric_check(rule_id: str, value: Optional[float], threshold: float, unit: str) -> CheckResult:
    if value is None:
        return CheckResult(rule_id, "performance", "not_tested", "Metric unavailable in current lab probe")
    state = "failed" if value > threshold else "passed"
    return CheckResult(rule_id, "performance", state, f"{value}{unit} (threshold <= {threshold}{unit})")


class LighthouseEngine(EngineAdapter):
    """Measures Chromium Lab Core Web Vitals (PerformanceObserver) via shared Playwright snapshot or HTTP probe."""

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
            estimated_duration_seconds=60,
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

        snap = get_hydrated_snapshot(self.config)
        perf = (snap or {}).get("performance_metrics") if isinstance(snap, dict) else None
        has_browser_perf = isinstance(perf, dict) and perf.get("measurement_mode") == "chromium_performance_observer"

        http_ttfb_ms: Optional[float] = None
        html_source = (snap or {}).get("rendered_html") if isinstance(snap, dict) else None
        cache_control = (snap or {}).get("cache_control") if isinstance(snap, dict) else None
        transfer_bytes = (snap or {}).get("html_bytes") if isinstance(snap, dict) else None

        if not html_source or cache_control is None:
            t0 = time.perf_counter()
            try:
                resp = await safe_fetch(plan.target_url, self.config)
                http_ttfb_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                html_source = html_source or resp.text
                cache_control = resp.headers.get("cache-control", "") if cache_control is None else cache_control
                transfer_bytes = len(resp.content) if transfer_bytes is None else transfer_bytes
            except Exception as exc:
                if not has_browser_perf:
                    return build_raw_result(
                        self.engine_name, plan.target_url, "failed",
                        {"error": str(exc)}, [str(exc)], started_at,
                        [CheckResult("PERF-000", "performance", "not_tested", str(exc))],
                    )

        soup = BeautifulSoup(html_source or "", "html.parser")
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

        ttfb_ms = perf.get("ttfb_ms") if (has_browser_perf and perf.get("ttfb_ms") is not None) else http_ttfb_ms
        fcp_ms = perf.get("fcp_ms") if has_browser_perf else None
        lcp_ms = perf.get("lcp_ms") if has_browser_perf else None
        cls_val = perf.get("cls") if has_browser_perf else None
        tbt_ms = perf.get("tbt_ms") if has_browser_perf else None

        checks = [
            _metric_check("PERF-001", ttfb_ms, _TTFB_THRESHOLD_MS, "ms"),
            CheckResult("PERF-002", "performance", "failed" if blocking_scripts else "passed"),
            CheckResult("PERF-003", "performance", "failed" if imgs_missing_dims else "passed"),
            CheckResult("PERF-004", "performance", "passed" if cache_control else "failed"),
            _metric_check("PERF-005", lcp_ms, _LCP_THRESHOLD_MS, "ms"),
            _metric_check("PERF-006", cls_val, _CLS_THRESHOLD, ""),
            _metric_check("PERF-007", fcp_ms, _FCP_THRESHOLD_MS, "ms"),
            _metric_check("PERF-008", tbt_ms, _TBT_THRESHOLD_MS, "ms"),
        ]

        metrics: Dict[str, Any] = {
            "measurement_mode": "chromium_performance_observer" if has_browser_perf else "http_lab_probe",
            "measurement_label": (
                "Chromium Lab Core Web Vitals (PerformanceObserver)"
                if has_browser_perf
                else "HTTP lab probe (Chromium PerformanceObserver snapshot unavailable)"
            ),
            "field_data_separate": True,
            "ttfb_ms": ttfb_ms,
            "fcp_ms": fcp_ms,
            "lcp_ms": lcp_ms,
            "lcp_element": perf.get("lcp_element") if has_browser_perf else None,
            "cls": cls_val,
            "tbt_ms": tbt_ms,
            "long_task_count": perf.get("long_task_count") if has_browser_perf else None,
            "dom_content_loaded_ms": perf.get("dom_content_loaded_ms") if has_browser_perf else None,
            "load_event_ms": perf.get("load_event_ms") if has_browser_perf else None,
            "html_bytes": transfer_bytes or 0,
            "render_blocking_scripts": blocking_scripts[:15],
            "images_missing_dimensions": imgs_missing_dims[:15],
            "cache_control": cache_control or "",
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", metrics, [], started_at, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "Performance measurement did not complete"
            return [not_tested_finding(self.engine_name, "PERF-000", "performance", raw.target_url, reason, raw.data)]

        d = raw.data or {}
        cwv = _cwv_evidence_summary(d)
        findings: List[Finding] = []
        self._append_core_findings(raw.target_url, d, cwv, findings)
        self._append_cwv_threshold_findings(raw.target_url, d, cwv, findings)

        if not findings and d.get("measurement_mode") == "chromium_performance_observer":
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="PERF-009",
                rule_version="1.0.0",
                severity="informational",
                confidence="high",
                verification="confirmed",
                title="Chromium Lab Core Web Vitals telemetry (within thresholds)",
                description=(
                    f"Measured lab telemetry: LCP={d.get('lcp_ms')} ms, FCP={d.get('fcp_ms')} ms, "
                    f"CLS={d.get('cls')}, TTFB={d.get('ttfb_ms')} ms, TBT={d.get('tbt_ms')} ms."
                ),
                recommendation="Compare lab metrics periodically with CrUX field telemetry for real-user p75 tracking.",
                target_url=raw.target_url,
                evidence=redact_evidence(cwv),
                coverage_completed=True,
                category="performance",
                affected_asset=raw.target_url,
                location_pointer="timing:cwv",
                confidence_rationale="Captured via Chromium Navigation Timing and PerformanceObserver.",
            ))

        return findings

    def _append_core_findings(
        self,
        target_url: str,
        d: Dict[str, Any],
        cwv: Dict[str, Any],
        findings: List[Finding],
    ) -> None:
        ttfb = d.get("ttfb_ms")
        if isinstance(ttfb, (int, float)) and ttfb > _TTFB_THRESHOLD_MS:
            findings.append(Finding(
                engine=self.engine_name, rule_id="PERF-001", rule_version="1.0.0",
                severity="medium", confidence="high", verification="confirmed",
                title="Slow Time to First Byte (TTFB > 1800ms)",
                description=f"Observed TTFB of {ttfb} ms in lab measurement.",
                recommendation="Add server-side caching, CDN edge caching, or optimize backend query latency.",
                target_url=target_url,
                evidence=redact_evidence({**cwv, "ttfb_ms": ttfb}),
                coverage_completed=True, category="performance", affected_asset=target_url,
                location_pointer="timing:ttfb", confidence_rationale="Measured response timing directly.",
            ))

        if d.get("render_blocking_scripts"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="PERF-002", rule_version="1.0.0",
                severity="medium", confidence="high", verification="confirmed",
                title="Render-blocking scripts in document <head>",
                description=f"Found {len(d['render_blocking_scripts'])} synchronous script tag(s) without async/defer.",
                recommendation="Add defer or async attributes to non-critical head scripts.",
                target_url=target_url,
                evidence=redact_evidence({**cwv, "render_blocking_scripts": d["render_blocking_scripts"]}),
                coverage_completed=True, category="performance", affected_asset=target_url,
                location_pointer="head:script", confidence_rationale="Directly parsed <head> script elements from HTML.",
            ))

        if d.get("images_missing_dimensions"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="PERF-003", rule_version="1.0.0",
                severity="low", confidence="high", verification="confirmed",
                title="Images missing explicit width and height attributes",
                description=f"{len(d['images_missing_dimensions'])} image(s) lack width/height attributes, increasing CLS risk.",
                recommendation="Set explicit width and height attributes or CSS aspect-ratio on images.",
                target_url=target_url,
                evidence=redact_evidence({**cwv, "images_missing_dimensions": d["images_missing_dimensions"]}),
                coverage_completed=True, category="performance", affected_asset=target_url,
                location_pointer="html:img", confidence_rationale="Directly parsed <img> attributes in HTML.",
            ))

        if not d.get("cache_control"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="PERF-004", rule_version="1.0.0",
                severity="informational", confidence="high", verification="confirmed",
                title="Missing Cache-Control response header",
                description="Document response does not specify Cache-Control policy.",
                recommendation="Configure appropriate Cache-Control directives for cacheable assets and HTML.",
                target_url=target_url,
                evidence=redact_evidence({**cwv, "cache_control": d.get("cache_control", "")}),
                coverage_completed=True, category="performance", affected_asset=target_url,
                location_pointer="header:cache-control", confidence_rationale="Directly observed HTTP response headers.",
            ))

    def _append_cwv_threshold_findings(
        self,
        target_url: str,
        d: Dict[str, Any],
        cwv: Dict[str, Any],
        findings: List[Finding],
    ) -> None:
        lcp = d.get("lcp_ms")
        if isinstance(lcp, (int, float)) and lcp > _LCP_THRESHOLD_MS:
            findings.append(Finding(
                engine=self.engine_name, rule_id="PERF-005", rule_version="1.0.0",
                severity="high" if lcp > 4000 else "medium",
                confidence="high", verification="confirmed",
                title=f"Largest Contentful Paint exceeds {_LCP_THRESHOLD_MS:.0f} ms ({lcp} ms)",
                description=f"Chromium PerformanceObserver measured LCP of {lcp} ms (target <= 2500 ms).",
                recommendation="Preload the LCP resource, compress hero media, and minimize critical render path latency.",
                target_url=target_url,
                evidence=redact_evidence(cwv),
                coverage_completed=True, category="performance", affected_asset=target_url,
                location_pointer=f"cwv:lcp:{d.get('lcp_element') or 'document'}",
                confidence_rationale="Measured via Chromium PerformanceObserver (largest-contentful-paint).",
            ))

        cls_val = d.get("cls")
        if isinstance(cls_val, (int, float)) and cls_val > _CLS_THRESHOLD:
            findings.append(Finding(
                engine=self.engine_name, rule_id="PERF-006", rule_version="1.0.0",
                severity="high" if cls_val > 0.25 else "medium",
                confidence="high", verification="confirmed",
                title=f"Cumulative Layout Shift exceeds {_CLS_THRESHOLD} ({cls_val})",
                description=f"Chromium PerformanceObserver measured CLS of {cls_val} (target <= 0.1).",
                recommendation="Reserve explicit space for images, embeds, and dynamic banners to prevent layout jumps.",
                target_url=target_url,
                evidence=redact_evidence(cwv),
                coverage_completed=True, category="performance", affected_asset=target_url,
                location_pointer="cwv:cls",
                confidence_rationale="Measured via Chromium PerformanceObserver (layout-shift session window).",
            ))

        fcp = d.get("fcp_ms")
        if isinstance(fcp, (int, float)) and fcp > _FCP_THRESHOLD_MS:
            findings.append(Finding(
                engine=self.engine_name, rule_id="PERF-007", rule_version="1.0.0",
                severity="medium" if fcp > 3000 else "low",
                confidence="high", verification="confirmed",
                title=f"First Contentful Paint exceeds {_FCP_THRESHOLD_MS:.0f} ms ({fcp} ms)",
                description=f"Chromium PerformanceObserver measured FCP of {fcp} ms (target <= 1800 ms).",
                recommendation="Reduce render-blocking CSS/JS and optimize critical server/font delivery.",
                target_url=target_url,
                evidence=redact_evidence(cwv),
                coverage_completed=True, category="performance", affected_asset=target_url,
                location_pointer="cwv:fcp",
                confidence_rationale="Measured via Chromium PerformanceObserver (first-contentful-paint).",
            ))

        tbt = d.get("tbt_ms")
        if isinstance(tbt, (int, float)) and tbt > _TBT_THRESHOLD_MS:
            findings.append(Finding(
                engine=self.engine_name, rule_id="PERF-008", rule_version="1.0.0",
                severity="high" if tbt > 600 else "medium",
                confidence="high", verification="confirmed",
                title=f"Total Blocking Time exceeds {_TBT_THRESHOLD_MS:.0f} ms ({tbt} ms)",
                description=f"Observed {d.get('long_task_count', 0)} long task(s) totaling {tbt} ms blocking time.",
                recommendation="Split large JavaScript bundles and defer non-critical hydration work off the main thread.",
                target_url=target_url,
                evidence=redact_evidence(cwv),
                coverage_completed=True, category="performance", affected_asset=target_url,
                location_pointer="cwv:tbt",
                confidence_rationale="Measured via Chromium PerformanceObserver (longtask).",
            ))
