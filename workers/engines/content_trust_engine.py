"""Content Quality & Trust Engine Adapter."""

from __future__ import annotations

import re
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

_PLACEHOLDER_RE = re.compile(r"(lorem ipsum|coming soon|todo:|tbd|placeholder text|insert text here)", re.IGNORECASE)
_COPYRIGHT_RE = re.compile(r"(?:©|&copy;|copyright)\s*(?:20\d{2}\s*[-–—]\s*)?(20\d{2})", re.IGNORECASE)


class ContentTrustEngine(EngineAdapter):
    """Scans rendered text for placeholder strings, stale copyright years, broken # anchors, and policy links."""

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
                [CheckResult("CNT-000", "frontend_ux", "not_tested", err)],
            )

        try:
            resp = await safe_fetch(plan.target_url, self.config)
        except Exception as exc:
            return build_raw_result(
                self.engine_name, plan.target_url, "failed",
                {"error": str(exc)}, [str(exc)], started_at,
                [CheckResult("CNT-000", "frontend_ux", "not_tested", str(exc))],
            )

        soup = BeautifulSoup(resp.text, "html.parser")
        text = soup.get_text(" ", strip=True)
        placeholders = _PLACEHOLDER_RE.findall(text)

        current_year = datetime.now(timezone.utc).year
        years = [int(y) for y in _COPYRIGHT_RE.findall(resp.text)]
        stale_years = [y for y in years if y < current_year - 1]

        element_ids = {el.get("id") for el in soup.find_all(id=True)}
        broken_anchors = [
            a["href"]
            for a in soup.find_all("a", href=True)
            if a["href"].startswith("#") and len(a["href"]) > 1 and a["href"][1:] not in element_ids
        ]

        links_text = " ".join(
            (a.get_text(" ", strip=True) + " " + a.get("href", "")).lower()
            for a in soup.find_all("a", href=True)
        )
        has_privacy_link = any(
            kw in links_text
            for kw in ("privacy", "data protection", "data-protection", "gdpr", "cookie policy")
        )
        has_terms_link = any(
            kw in links_text
            for kw in ("terms", "legal", "tos", "conditions of use", "acceptable use", "imprint", "impressum")
        )

        checks = [
            CheckResult("CNT-001", "frontend_ux", "failed" if placeholders else "passed"),
            CheckResult("CNT-002", "frontend_ux", "failed" if stale_years else ("passed" if years else "not_applicable")),
            CheckResult("CNT-003", "frontend_ux", "failed" if broken_anchors else "passed"),
            CheckResult("CNT-004", "frontend_ux", "passed" if (has_privacy_link and has_terms_link) else "failed"),
        ]
        data = {
            "placeholders_found": placeholders[:10],
            "stale_copyright_years": stale_years,
            "broken_anchors": broken_anchors[:15],
            "has_privacy_link": has_privacy_link,
            "has_terms_link": has_terms_link,
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "Content trust scan did not complete"
            return [not_tested_finding(self.engine_name, "CNT-000", "frontend_ux", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        d = raw.data
        if d.get("placeholders_found"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="CNT-001", rule_version="1.0.0",
                severity="medium", confidence="high", verification="confirmed",
                title="Placeholder or unfinished copy detected",
                description=f"Found placeholder text markers: {', '.join(set(d['placeholders_found']))}.",
                recommendation="Replace placeholder copy with finalized production content.",
                target_url=raw.target_url, evidence=redact_evidence({"placeholders": d["placeholders_found"]}),
                coverage_completed=True, category="frontend_ux", affected_asset=raw.target_url,
                location_pointer="body:text", confidence_rationale="Matched deterministic placeholder regex in visible text.",
            ))
        if d.get("stale_copyright_years"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="CNT-002", rule_version="1.0.0",
                severity="informational", confidence="high", verification="confirmed",
                title="Stale copyright year in page content",
                description=f"Detected copyright year(s) {d['stale_copyright_years']} older than current cycle.",
                recommendation="Update footer copyright notice to the current year.",
                target_url=raw.target_url, evidence=redact_evidence({"stale_years": d["stale_copyright_years"]}),
                coverage_completed=True, category="frontend_ux", affected_asset=raw.target_url,
                location_pointer="footer:copyright", confidence_rationale="Matched copyright year pattern in HTML.",
            ))
        if d.get("broken_anchors"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="CNT-003", rule_version="1.0.0",
                severity="low", confidence="high", verification="confirmed",
                title="Broken in-page anchor targets (#fragment)",
                description=f"Found {len(d['broken_anchors'])} anchor link(s) pointing to missing DOM IDs.",
                recommendation="Ensure every #fragment anchor matches a valid element id.",
                target_url=raw.target_url, evidence=redact_evidence({"broken_anchors": d["broken_anchors"]}),
                coverage_completed=True, category="frontend_ux", affected_asset=raw.target_url,
                location_pointer="dom:a[href^='#']", confidence_rationale="Checked #fragment targets against DOM IDs.",
            ))
        if not (d.get("has_privacy_link") and d.get("has_terms_link")):
            findings.append(Finding(
                engine=self.engine_name, rule_id="CNT-004", rule_version="1.0.0",
                severity="informational", confidence="medium", verification="likely",
                title="Missing Privacy Policy or Terms of Service navigation link",
                description="Page does not expose clear links to both Privacy Policy and Terms of Service (advisory observation).",
                recommendation="Add accessible footer links to your Privacy Policy and Terms of Service.",
                target_url=raw.target_url,
                evidence=redact_evidence({"has_privacy_link": d.get("has_privacy_link"), "has_terms_link": d.get("has_terms_link")}),
                coverage_completed=True, category="frontend_ux", affected_asset=raw.target_url,
                location_pointer="nav:legal_links", confidence_rationale="Inspected anchor href/text for policy links.",
            ))
        return findings
