"""Reliability, Routing & Error-State Engine Adapter."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List
from urllib.parse import urljoin

from bs4 import BeautifulSoup
from workers.base.egress_validator import SSRFError
from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import (
    build_origin,
    build_raw_result,
    not_tested_finding,
    redact_evidence,
    safe_fetch,
    safe_url_check,
)


class ReliabilityEngine(EngineAdapter):
    """Checks broken internal links, redirect loops, custom 404s, and safe form error states."""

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
            estimated_pages=10,
            estimated_duration_seconds=60,
            work_items=self.config.discovered_urls or [target_url],
        )

    async def execute(self, plan: Plan) -> RawResult:
        started_at = datetime.now(timezone.utc)
        ok, err = safe_url_check(plan.target_url, self.config)
        if not ok:
            return build_raw_result(
                self.engine_name, plan.target_url, "not_tested",
                {"error": err}, [err or "URL validation failed"], started_at,
                [CheckResult("REL-000", "reliability", "not_tested", err)],
            )

        origin = build_origin(plan.target_url)
        try:
            root_resp = await safe_fetch(plan.target_url, self.config)
        except Exception as exc:
            return build_raw_result(
                self.engine_name, plan.target_url, "failed",
                {"error": str(exc)}, [str(exc)], started_at,
                [CheckResult("REL-000", "reliability", "not_tested", str(exc))],
            )

        final_origin = build_origin(str(root_resp.url))
        soup = BeautifulSoup(root_resp.text, "html.parser")
        links = self._collect_internal_links(soup, str(root_resp.url), final_origin)
        for u in plan.work_items:
            if u not in links:
                links.append(u)

        broken_links: List[Dict[str, Any]] = []
        blocked_links: List[Dict[str, Any]] = []
        redirect_loops: List[str] = []
        for link in links[:20]:
            try:
                r = await safe_fetch(link, self.config)
                if r.status_code in (403, 429):
                    blocked_links.append({"url": link, "status_code": r.status_code})
                elif r.status_code >= 400:
                    broken_links.append({"url": link, "status_code": r.status_code})
            except SSRFError as exc:
                if "Too many redirects" in str(exc):
                    redirect_loops.append(link)
            except Exception as exc:
                broken_links.append({"url": link, "error": str(exc)})

        custom_404_ok = await self._check_custom_404(final_origin)
        forms_count = len(soup.find_all("form"))
        forms_missing_validation = sum(
            1 for f in soup.find_all("form")
            if f.has_attr("novalidate") and not f.find(attrs={"aria-live": True})
        )

        rel1_state = "failed" if broken_links else ("not_tested" if (blocked_links and not links) else "passed")
        checks = [
            CheckResult("REL-001", "reliability", rel1_state),
            CheckResult("REL-002", "reliability", "failed" if redirect_loops else "passed"),
            CheckResult("REL-003", "reliability", "passed" if custom_404_ok else "failed"),
            CheckResult("REL-004", "reliability", "failed" if forms_missing_validation else ("passed" if forms_count else "not_applicable")),
        ]
        if blocked_links:
            checks.append(CheckResult("REL-WAF", "reliability", "not_tested", "WAF/bot rate-limit blocked probe (403/429)"))
        data = {
            "checked_links_count": len(links[:20]),
            "broken_links": broken_links,
            "blocked_links": blocked_links,
            "redirect_loops": redirect_loops,
            "custom_404_ok": custom_404_ok,
            "forms_count": forms_count,
            "forms_missing_validation": forms_missing_validation,
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    @staticmethod
    def _collect_internal_links(soup: BeautifulSoup, base_url: str, origin: str) -> List[str]:
        found: List[str] = []
        for a in soup.find_all("a", href=True):
            href = a["href"].strip()
            if href.startswith(("#", "mailto:", "tel:", "javascript:")):
                continue
            full = urljoin(base_url, href)
            if full.startswith(origin) and full not in found:
                found.append(full)
        return found

    async def _check_custom_404(self, origin: str) -> bool:
        try:
            r = await safe_fetch(urljoin(origin, "/__audit_missing_route_check"), self.config)
            return r.status_code == 404 and len(r.text.strip()) > 0
        except Exception:
            return False

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "Reliability checks did not complete"
            return [not_tested_finding(self.engine_name, "REL-000", "reliability", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        d = raw.data
        if d.get("broken_links"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="REL-001", rule_version="1.0.0",
                severity="medium", confidence="high", verification="confirmed",
                title="Broken internal links returning 4xx/5xx",
                description=f"Found {len(d['broken_links'])} broken internal link(s).",
                recommendation="Repair or remove broken routes and add automated link checks in CI.",
                target_url=raw.target_url, evidence=redact_evidence({"broken_links": d["broken_links"]}),
                coverage_completed=True, category="reliability", affected_asset=raw.target_url,
                location_pointer="links:internal", confidence_rationale="Directly observed 4xx/5xx HTTP status codes.",
            ))
        if d.get("redirect_loops"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="REL-002", rule_version="1.0.0",
                severity="high", confidence="high", verification="confirmed",
                title="Excessive redirect chain or redirect loop (>5 hops)",
                description=f"Redirect chain exceeded 5 hops on {len(d['redirect_loops'])} URL(s).",
                recommendation="Eliminate circular or multi-hop redirects.",
                target_url=raw.target_url, evidence=redact_evidence({"redirect_loops": d["redirect_loops"]}),
                coverage_completed=True, category="reliability", affected_asset=raw.target_url,
                location_pointer="http:redirects", confidence_rationale="Observed redirect hop ceiling exceeded.",
            ))
        if not d.get("custom_404_ok", True):
            findings.append(Finding(
                engine=self.engine_name, rule_id="REL-003", rule_version="1.0.0",
                severity="low", confidence="high", verification="confirmed",
                title="Missing or soft-200 custom 404 error page",
                description="Missing route probe did not return a proper HTTP 404 with recovery content.",
                recommendation="Return HTTP 404 status with helpful navigation links on unknown routes.",
                target_url=raw.target_url, evidence=redact_evidence({"custom_404_ok": False}),
                coverage_completed=True, category="reliability", affected_asset=raw.target_url,
                location_pointer="route:404", confidence_rationale="Probed synthetic nonexistent route.",
            ))
        return findings
