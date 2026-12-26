"""Privacy, Consent & Data Exposure Engine Adapter."""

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
from workers.engines._snapshot import get_hydrated_snapshot

TRACKER_DOMAINS = (
    "google-analytics.com",
    "googletagmanager.com",
    "doubleclick.net",
    "connect.facebook.net",
    "facebook.com/tr",
    "hotjar.com",
    "mixpanel.com",
    "segment.com",
)

_CONSENT_MARKERS = ("cookie", "consent", "gdpr", "privacy preferences", "accept all")
_EMAIL_IN_URL_RE = re.compile(r"[?&][^=]+=[^&]*[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_TOKEN_IN_URL_RE = re.compile(r"[?&](?:token|api_key|apikey|secret|password)=[^&]+", re.IGNORECASE)


class PrivacyEngine(EngineAdapter):
    """Audits cookies, third-party trackers, consent markers, and PII/tokens in URLs."""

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
                [CheckResult("PRV-000", "privacy", "not_tested", err)],
            )

        try:
            resp = await safe_fetch(plan.target_url, self.config)
        except Exception as exc:
            return build_raw_result(
                self.engine_name, plan.target_url, "failed",
                {"error": str(exc)}, [str(exc)], started_at,
                [CheckResult("PRV-000", "privacy", "not_tested", str(exc))],
            )

        snap = get_hydrated_snapshot(self.config)
        html_source = (snap.get("rendered_html") if snap else None) or resp.text
        soup = BeautifulSoup(html_source, "html.parser")
        set_cookies = resp.headers.get_list("set-cookie") if hasattr(resp.headers, "get_list") else []
        cookie_names = [c.split("=", 1)[0].strip() for c in set_cookies]

        trackers: List[str] = []
        for s in soup.find_all("script", src=True):
            src = s["src"]
            if any(td in src.lower() for td in TRACKER_DOMAINS) and src not in trackers:
                trackers.append(src)
        for src in (snap or {}).get("script_srcs", []):
            if any(td in str(src).lower() for td in TRACKER_DOMAINS) and src not in trackers:
                trackers.append(str(src))
        for host in (snap or {}).get("network_hosts", []):
            if any(td in str(host).lower() for td in TRACKER_DOMAINS) and host not in trackers:
                trackers.append(str(host))

        text_lower = soup.get_text(" ", strip=True).lower()
        has_consent_marker = any(marker in text_lower for marker in _CONSENT_MARKERS)

        pii_urls: List[str] = []
        for a in soup.find_all("a", href=True):
            href = a["href"]
            if _EMAIL_IN_URL_RE.search(href) or _TOKEN_IN_URL_RE.search(href):
                pii_urls.append(href)

        checks = [
            CheckResult("PRV-001", "privacy", "failed" if (trackers and not has_consent_marker) else "passed"),
            CheckResult("PRV-002", "privacy", "failed" if pii_urls else "passed"),
            CheckResult("PRV-003", "privacy", "passed" if resp.headers.get("referrer-policy") else "failed"),
        ]
        data = {
            "cookie_names": cookie_names,
            "third_party_trackers": trackers[:20],
            "consent_marker_detected": has_consent_marker,
            "pii_or_token_urls_count": len(pii_urls),
            "referrer_policy": resp.headers.get("referrer-policy", ""),
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "Privacy audit did not complete"
            return [not_tested_finding(self.engine_name, "PRV-000", "privacy", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        d = raw.data
        if d.get("third_party_trackers") and not d.get("consent_marker_detected"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="PRV-001", rule_version="1.0.0",
                severity="medium", confidence="medium", verification="likely",
                title="Third-party tracking scripts loaded without visible consent controls",
                description="Observed analytics/tracking script tags without visible cookie/consent UI markers (technical observation, not legal advice).",
                recommendation="Gate non-essential analytics and marketing trackers behind explicit user consent controls.",
                target_url=raw.target_url,
                evidence=redact_evidence({"trackers": d["third_party_trackers"]}),
                coverage_completed=True, category="privacy", affected_asset=raw.target_url,
                location_pointer="html:script[src]", confidence_rationale="Detected tracker script URLs and absence of consent DOM text.",
            ))
        if d.get("pii_or_token_urls_count", 0) > 0:
            findings.append(Finding(
                engine=self.engine_name, rule_id="PRV-002", rule_version="1.0.0",
                severity="high", confidence="high", verification="confirmed",
                title="PII or secret tokens detected in URL query parameters",
                description=f"Detected {d['pii_or_token_urls_count']} URL(s) containing email or token-like query parameters.",
                recommendation="Move personal identifiers and tokens out of URL query strings into POST bodies or headers.",
                target_url=raw.target_url,
                evidence=redact_evidence({"pii_or_token_urls_count": d["pii_or_token_urls_count"]}),
                coverage_completed=True, category="privacy", affected_asset=raw.target_url,
                location_pointer="url:query", confidence_rationale="Matched email/token pattern in anchor URLs (redacted).",
            ))
        return findings
