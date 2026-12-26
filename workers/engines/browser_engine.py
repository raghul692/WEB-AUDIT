"""Frontend Browser & Responsive Viewport Engine Adapter (Playwright)."""

from __future__ import annotations

import hashlib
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


async def _inspect_viewport(page, viewport: Dict[str, int]) -> Dict[str, Any]:
    await page.set_viewport_size(viewport)
    return await page.evaluate("""() => {
        const doc = document.documentElement;
        const viewportMeta = document.querySelector('meta[name="viewport"]');
        return {
            scrollWidth: doc ? doc.scrollWidth : 0,
            innerWidth: window.innerWidth,
            overflow: doc ? doc.scrollWidth > window.innerWidth : false,
            hasViewportMeta: Boolean(viewportMeta),
            viewportContent: viewportMeta ? viewportMeta.getAttribute('content') || '' : ''
        };
    }""")


class BrowserEngine(EngineAdapter):
    """Uses isolated Playwright Chromium browser contexts to observe real rendering."""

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
                [CheckResult("BRW-000", "frontend_ux", "not_tested", err)],
            )

        try:
            from playwright.async_api import async_playwright
        except ImportError as exc:
            return build_raw_result(
                self.engine_name, plan.target_url, "not_tested",
                {"error": str(exc)}, ["Playwright unavailable"], started_at,
                [CheckResult("BRW-000", "frontend_ux", "not_tested", "Playwright unavailable")],
            )

        console_errors: List[str] = []
        page_errors: List[str] = []
        failed_requests: List[Dict[str, Any]] = []

        try:
            proxy_url = os.environ.get("EGRESS_PROXY_URL", "").strip()
            launch_kwargs: Dict[str, Any] = {
                "headless": True,
                "args": ["--disable-dev-shm-usage", "--no-sandbox"],
            }
            if proxy_url and not self.config.allow_local_hosts:
                launch_kwargs["proxy"] = {"server": proxy_url}
            async with async_playwright() as p:
                browser = await p.chromium.launch(**launch_kwargs)
                context = await browser.new_context(viewport={"width": 1440, "height": 900})
                page = await context.new_page()

                def _on_request_failed(req) -> None:
                    reason = str(req.failure or "failed")
                    if not is_benign_aborted_request(req.url, reason):
                        failed_requests.append({"url": req.url, "reason": reason})

                page.on("console", lambda msg: console_errors.append(msg.text[:300]) if msg.type == "error" else None)
                page.on("pageerror", lambda exc: page_errors.append(str(exc)[:300]))
                page.on("requestfailed", _on_request_failed)

                response = await navigate_and_settle(page, plan.target_url, timeout_ms=25000, settle_ms=1200)
                desktop_metrics = await _inspect_viewport(page, {"width": 1440, "height": 900})
                mobile_metrics = await _inspect_viewport(page, {"width": 375, "height": 812})
                screenshot_bytes = await page.screenshot(full_page=False)
                await context.close()
                await browser.close()
        except Exception as exc:
            return build_raw_result(
                self.engine_name, plan.target_url, "not_tested",
                {"error": str(exc)}, [f"Browser launch/navigation failed: {exc}"], started_at,
                [CheckResult("BRW-000", "frontend_ux", "not_tested", str(exc))],
            )

        checks = [
            CheckResult("BRW-002", "frontend_ux", "failed" if console_errors else "passed"),
            CheckResult("BRW-003", "frontend_ux", "failed" if page_errors else "passed"),
            CheckResult("BRW-004", "frontend_ux", "failed" if failed_requests else "passed"),
            CheckResult("BRW-005", "frontend_ux", "passed" if mobile_metrics["hasViewportMeta"] else "failed"),
            CheckResult("BRW-006", "frontend_ux", "failed" if (desktop_metrics["overflow"] or mobile_metrics["overflow"]) else "passed"),
        ]
        data = {
            "status_code": response.status if response else None,
            "console_errors": console_errors[:20],
            "page_errors": page_errors[:20],
            "failed_requests": failed_requests[:20],
            "desktop": desktop_metrics,
            "mobile": mobile_metrics,
            "screenshot_sha256": hashlib.sha256(screenshot_bytes).hexdigest(),
            "screenshot_bytes_len": len(screenshot_bytes),
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "Browser execution unavailable"
            return [not_tested_finding(self.engine_name, "BRW-000", "frontend_ux", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        if raw.data.get("console_errors"):
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="BRW-002",
                rule_version="1.0.0",
                severity="medium",
                confidence="high",
                verification="confirmed",
                title="Browser console errors detected",
                description=f"Observed {len(raw.data['console_errors'])} console error(s) during page load.",
                recommendation="Inspect browser console errors and fix broken scripts or failed API calls.",
                target_url=raw.target_url,
                evidence=redact_evidence({"console_errors": raw.data["console_errors"]}),
                coverage_completed=True,
                category="frontend_ux",
                affected_asset=raw.target_url,
                location_pointer="browser:console",
                confidence_rationale="Captured directly from headless Chromium console listener.",
            ))

        if raw.data.get("page_errors"):
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="BRW-003",
                rule_version="1.0.0",
                severity="high",
                confidence="high",
                verification="confirmed",
                title="Uncaught JavaScript runtime exceptions",
                description=f"Observed {len(raw.data['page_errors'])} uncaught exception(s) in rendered page.",
                recommendation="Resolve uncaught JavaScript exceptions and add error boundaries.",
                target_url=raw.target_url,
                evidence=redact_evidence({"page_errors": raw.data["page_errors"]}),
                coverage_completed=True,
                category="frontend_ux",
                affected_asset=raw.target_url,
                location_pointer="browser:pageerror",
                confidence_rationale="Captured directly from Playwright pageerror handler.",
            ))

        if raw.data.get("failed_requests"):
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="BRW-004",
                rule_version="1.0.0",
                severity="medium",
                confidence="high",
                verification="confirmed",
                title="Failed subresource network requests",
                description=f"Observed {len(raw.data['failed_requests'])} failed subresource request(s).",
                recommendation="Fix broken asset URLs or blocked subresource endpoints.",
                target_url=raw.target_url,
                evidence=redact_evidence({"failed_requests": raw.data["failed_requests"]}),
                coverage_completed=True,
                category="frontend_ux",
                affected_asset=raw.target_url,
                location_pointer="browser:network",
                confidence_rationale="Observed failed network request events in Chromium.",
            ))

        mobile = raw.data.get("mobile", {})
        desktop = raw.data.get("desktop", {})
        if not mobile.get("hasViewportMeta", True):
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="BRW-005",
                rule_version="1.0.0",
                severity="medium",
                confidence="high",
                verification="confirmed",
                title="Missing responsive viewport meta tag",
                description="Page lacks <meta name=\"viewport\"> for mobile rendering control.",
                recommendation="Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">.",
                target_url=raw.target_url,
                evidence=redact_evidence({"mobile": mobile}),
                coverage_completed=True,
                category="frontend_ux",
                affected_asset=raw.target_url,
                location_pointer="head:meta[name=viewport]",
                confidence_rationale="Inspected live DOM head metadata in Chromium.",
            ))

        if desktop.get("overflow") or mobile.get("overflow"):
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="BRW-006",
                rule_version="1.0.0",
                severity="low",
                confidence="high",
                verification="confirmed",
                title="Horizontal viewport overflow detected",
                description="Rendered scrollWidth exceeds innerWidth on desktop or 375px mobile viewport.",
                recommendation="Constrain wide containers and ensure responsive wrapping on small screens.",
                target_url=raw.target_url,
                evidence=redact_evidence({"desktop": desktop, "mobile": mobile}),
                coverage_completed=True,
                category="frontend_ux",
                affected_asset=raw.target_url,
                location_pointer="viewport:overflow",
                confidence_rationale="Measured scrollWidth > innerWidth in headless Chromium.",
            ))

        return findings
