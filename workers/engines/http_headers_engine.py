"""HTTP Security Headers, CORS & Mixed Content Engine Adapter."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Dict, List

from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.base.sanitizer import EvidenceSanitizer
from workers.engines._helpers import (
    build_raw_result,
    not_tested_finding,
    redact_evidence,
    safe_fetch,
    safe_url_check,
)

_HEADER_RULES = [
    ("HDR-005", "content-security-policy", "critical", "Missing Content-Security-Policy header",
     "The response lacks a Content-Security-Policy header, weakening browser-side XSS mitigation.",
     "Configure a restrictive Content-Security-Policy header appropriate for your application."),
    ("HDR-001", "x-frame-options", "high", "Missing X-Frame-Options header",
     "The response lacks X-Frame-Options (and frame-ancestors), exposing pages to clickjacking.",
     "Set X-Frame-Options: DENY or SAMEORIGIN, or CSP frame-ancestors."),
    ("HDR-002", "x-content-type-options", "medium", "Missing X-Content-Type-Options header",
     "The response lacks X-Content-Type-Options: nosniff, allowing MIME-type sniffing.",
     "Add X-Content-Type-Options: nosniff to all HTTP responses."),
    ("HDR-003", "strict-transport-security", "medium", "Missing Strict-Transport-Security (HSTS) header",
     "The response does not enforce HTTPS via Strict-Transport-Security.",
     "Set Strict-Transport-Security: max-age=31536000; includeSubDomains on HTTPS responses."),
    ("HDR-006", "referrer-policy", "low", "Missing Referrer-Policy header",
     "The response does not set a Referrer-Policy header, risking referrer URL leakage.",
     "Add Referrer-Policy: strict-origin-when-cross-origin."),
    ("HDR-007", "permissions-policy", "informational", "Missing Permissions-Policy header",
     "The response does not restrict powerful browser features via Permissions-Policy.",
     "Define Permissions-Policy directives for camera, microphone, and geolocation."),
]

_MIXED_CONTENT_RE = re.compile(r"""(?:src|href)\s*=\s*["'](http://[^"']+)["']""", re.IGNORECASE)


class HttpHeadersEngine(EngineAdapter):
    """Evaluates security headers, CORS policy, and mixed-content indicators."""

    def __init__(self, config: EngineConfig):
        super().__init__(config)
        self._sanitizer = EvidenceSanitizer(strict_mode=True)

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
                [CheckResult("HDR-000", "security", "not_tested", err)],
            )

        try:
            resp = await safe_fetch(plan.target_url, self.config)
        except Exception as exc:
            return build_raw_result(
                self.engine_name, plan.target_url, "failed",
                {"error": str(exc)}, [str(exc)], started_at,
                [CheckResult("HDR-000", "security", "not_tested", str(exc))],
            )

        headers_lower = {k.lower(): v for k, v in resp.headers.items()}
        redacted_headers = self._sanitizer.redact_headers(dict(resp.headers))
        final_url = str(resp.url)
        mixed_urls = _MIXED_CONTENT_RE.findall(resp.text) if final_url.startswith("https://") else []

        checks: List[CheckResult] = []
        missing_rules: List[str] = []
        for rule_id, header_name, *_ in _HEADER_RULES:
            present = bool(headers_lower.get(header_name))
            if rule_id == "HDR-001" and not present:
                csp = headers_lower.get("content-security-policy", "")
                present = "frame-ancestors" in csp.lower()
            checks.append(CheckResult(rule_id, "security", "passed" if present else "failed"))
            if not present:
                missing_rules.append(rule_id)

        acao = headers_lower.get("access-control-allow-origin", "")
        acac = headers_lower.get("access-control-allow-credentials", "")
        cors_wild_creds = acao.strip() == "*" and acac.strip().lower() == "true"
        checks.append(CheckResult("CORS-001", "security", "failed" if cors_wild_creds else "passed"))
        checks.append(CheckResult("MIX-001", "security", "failed" if mixed_urls else "passed"))

        data = {
            "status_code": resp.status_code,
            "final_url": str(resp.url),
            "security_headers": redacted_headers,
            "missing_rules": missing_rules,
            "cors_wildcard_with_credentials": cors_wild_creds,
            "mixed_content_urls": mixed_urls[:10],
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "HTTP headers probe did not complete"
            return [not_tested_finding(self.engine_name, "HDR-000", "security", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        missing = set(raw.data.get("missing_rules", []))
        evidence = redact_evidence({
            "status_code": raw.data.get("status_code"),
            "final_url": raw.data.get("final_url"),
            "headers": raw.data.get("security_headers", {}),
        })

        for rule_id, header_name, severity, title, desc, rec in _HEADER_RULES:
            if rule_id in missing:
                findings.append(Finding(
                    engine=self.engine_name,
                    rule_id=rule_id,
                    rule_version="1.0.0",
                    severity=severity,
                    confidence="high",
                    verification="confirmed",
                    title=title,
                    description=desc,
                    recommendation=rec,
                    target_url=raw.target_url,
                    evidence=evidence,
                    coverage_completed=True,
                    category="security",
                    affected_asset=raw.target_url,
                    location_pointer=f"header:{header_name}",
                    confidence_rationale="Directly observed absence of response header.",
                ))

        if raw.data.get("cors_wildcard_with_credentials"):
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="CORS-001",
                rule_version="1.0.0",
                severity="high",
                confidence="high",
                verification="confirmed",
                title="Permissive CORS wildcard with credentials",
                description="Access-Control-Allow-Origin: * is combined with Access-Control-Allow-Credentials: true.",
                recommendation="Restrict Access-Control-Allow-Origin to an explicit allowlist of trusted origins.",
                target_url=raw.target_url,
                evidence=evidence,
                coverage_completed=True,
                category="security",
                affected_asset=raw.target_url,
                location_pointer="header:access-control-allow-origin",
                confidence_rationale="Directly observed CORS headers on HTTP response.",
            ))

        if raw.data.get("mixed_content_urls"):
            findings.append(Finding(
                engine=self.engine_name,
                rule_id="MIX-001",
                rule_version="1.0.0",
                severity="medium",
                confidence="high",
                verification="confirmed",
                title="Mixed HTTP subresource references on HTTPS page",
                description=f"Found {len(raw.data['mixed_content_urls'])} insecure http:// asset reference(s) on an HTTPS page.",
                recommendation="Serve all scripts, stylesheets, and media over HTTPS.",
                target_url=raw.target_url,
                evidence=redact_evidence({"mixed_content_urls": raw.data["mixed_content_urls"]}),
                coverage_completed=True,
                category="security",
                affected_asset=raw.target_url,
                location_pointer="html:mixed-content",
                confidence_rationale="Insecure http:// attribute detected in HTML response.",
            ))

        return findings
