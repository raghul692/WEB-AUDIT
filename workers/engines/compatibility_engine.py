"""Cross-Browser Compatibility Smoke Engine Adapter (Chromium, Firefox, WebKit)."""

from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any, Dict, List

from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import (
    build_raw_result,
    not_tested_finding,
    redact_evidence,
    safe_url_check,
)
from workers.engines._snapshot import is_benign_aborted_request, navigate_and_settle

BROWSER_MATRIX = ("chromium", "firefox", "webkit")


async def _run_browser_smoke(
    playwright_obj,
    browser_name: str,
    url: str,
    proxy_url: str = "",
    allow_local: bool = False,
) -> Dict[str, Any]:
    launcher = getattr(playwright_obj, browser_name)
    launch_kwargs: Dict[str, Any] = {"headless": True}
    if browser_name == "chromium":
        launch_kwargs["args"] = ["--disable-dev-shm-usage", "--no-sandbox"]
    if proxy_url and not allow_local:
        launch_kwargs["proxy"] = {"server": proxy_url}
    try:
        browser = await launcher.launch(**launch_kwargs)
    except Exception as exc:
        return {"browser": browser_name, "status": "not_tested", "reason": f"Binary unavailable: {exc}"}

    page_errors: List[str] = []
    failed_requests: List[str] = []
    try:
        context = await browser.new_context(viewport={"width": 1280, "height": 720})
        page = await context.new_page()

        def _on_request_failed(req) -> None:
            reason = str(req.failure or "failed")
            if not is_benign_aborted_request(req.url, reason):
                failed_requests.append(req.url)

        page.on("pageerror", lambda err: page_errors.append(str(err)[:200]))
        page.on("requestfailed", _on_request_failed)
        await navigate_and_settle(page, url, timeout_ms=25000, settle_ms=1000)
        overflow = await page.evaluate("() => document.documentElement.scrollWidth > window.innerWidth")
        await context.close()
        await browser.close()
        return {
            "browser": browser_name,
            "status": "completed",
            "page_errors": page_errors,
            "failed_requests": failed_requests,
            "overflow": bool(overflow),
        }
    except Exception as exc:
        await browser.close()
        return {"browser": browser_name, "status": "failed", "reason": str(exc)}


class CompatibilityEngine(EngineAdapter):
    """Runs smoke checks across Chromium, Firefox, and WebKit, marking missing binaries not_tested."""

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
                [CheckResult("CMP-000", "frontend_ux", "not_tested", err)],
            )

        try:
            from playwright.async_api import async_playwright
        except ImportError as exc:
            return build_raw_result(
                self.engine_name, plan.target_url, "not_tested",
                {"error": str(exc)}, ["Playwright unavailable"], started_at,
                [CheckResult(f"CMP-{b.upper()}", "frontend_ux", "not_tested", "Playwright unavailable") for b in BROWSER_MATRIX],
            )

        results: Dict[str, Dict[str, Any]] = {}
        checks: List[CheckResult] = []
        proxy_url = os.environ.get("EGRESS_PROXY_URL", "").strip()
        allow_local = bool(self.config.allow_local_hosts)
        async with async_playwright() as p:
            for bname in BROWSER_MATRIX:
                if self.is_cancelled():
                    results[bname] = {"browser": bname, "status": "not_tested", "reason": "Cancelled"}
                    checks.append(CheckResult(f"CMP-{bname.upper()}", "frontend_ux", "not_tested", "Cancelled"))
                    continue
                res = await _run_browser_smoke(p, bname, plan.target_url, proxy_url=proxy_url, allow_local=allow_local)
                results[bname] = res
                if res["status"] != "completed":
                    checks.append(CheckResult(f"CMP-{bname.upper()}", "frontend_ux", "not_tested", res.get("reason")))
                else:
                    has_defect = bool(res.get("page_errors") or res.get("failed_requests") or res.get("overflow"))
                    checks.append(CheckResult(f"CMP-{bname.upper()}", "frontend_ux", "failed" if has_defect else "passed"))

        any_completed = any(r["status"] == "completed" for r in results.values())
        overall_status = "completed" if any_completed else "not_tested"
        return build_raw_result(self.engine_name, plan.target_url, overall_status, {"matrix": results}, [], started_at, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "No configured browser binaries executed"
            return [not_tested_finding(self.engine_name, "CMP-000", "frontend_ux", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        matrix = raw.data.get("matrix", {})
        for bname, res in matrix.items():
            if res.get("status") != "completed":
                findings.append(not_tested_finding(
                    self.engine_name, f"CMP-{bname.upper()}", "frontend_ux", raw.target_url,
                    f"Browser '{bname}' not tested: {res.get('reason', 'binary unavailable')}", res,
                ))
                continue
            if res.get("page_errors") or res.get("failed_requests") or res.get("overflow"):
                findings.append(Finding(
                    engine=self.engine_name, rule_id=f"CMP-{bname.upper()}", rule_version="1.0.0",
                    severity="medium", confidence="high", verification="confirmed",
                    title=f"Cross-browser defect observed in {bname}",
                    description=f"Errors={len(res.get('page_errors', []))}, failed_requests={len(res.get('failed_requests', []))}, overflow={res.get('overflow')}.",
                    recommendation="Investigate browser-specific script or CSS layout incompatibilities.",
                    target_url=raw.target_url, evidence=redact_evidence(res),
                    coverage_completed=True, category="frontend_ux", affected_asset=raw.target_url,
                    location_pointer=f"browser:{bname}", confidence_rationale=f"Observed directly in headless {bname}.",
                ))
        return findings
