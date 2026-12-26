"""Backend Runtime & Application Behavior Engine Adapter (Public Edge)."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Dict, List
from urllib.parse import urljoin

from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import (
    build_origin,
    build_raw_result,
    not_tested_finding,
    redact_evidence,
    safe_fetch,
    safe_url_check,
)

_STACK_TRACE_RE = re.compile(
    r"(Traceback \(most recent call last\)|at [A-Za-z0-9_.$]+\([^)]+:\d+:\d+\)|SQLSTATE\[|Fatal error:|System\.NullReferenceException)",
    re.IGNORECASE,
)


def _inspect_cookie_flags(set_cookie_values: List[str], is_https: bool) -> List[Dict[str, Any]]:
    issues: List[Dict[str, Any]] = []
    for raw_cookie in set_cookie_values:
        name = raw_cookie.split("=", 1)[0].strip()
        lower = raw_cookie.lower()
        missing: List[str] = []
        if is_https and "secure" not in lower:
            missing.append("Secure")
        if "httponly" not in lower:
            missing.append("HttpOnly")
        if "samesite" not in lower:
            missing.append("SameSite")
        if missing:
            issues.append({"cookie_name": name, "missing_flags": missing})
    return issues


class BackendRuntimeEngine(EngineAdapter):
    """Probes public routes and a synthetic 404 route for server/stack leaks and cookie flags."""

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
            estimated_pages=2,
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
                [CheckResult("BCK-000", "security", "not_tested", err)],
            )

        try:
            resp = await safe_fetch(plan.target_url, self.config)
            not_found_url = urljoin(build_origin(plan.target_url), "/__website_audit_nonexistent_probe_404")
            resp_404 = await safe_fetch(not_found_url, self.config)
        except Exception as exc:
            return build_raw_result(
                self.engine_name, plan.target_url, "failed",
                {"error": str(exc)}, [str(exc)], started_at,
                [CheckResult("BCK-000", "security", "not_tested", str(exc))],
            )

        server_hdr = resp.headers.get("server", "")
        powered_by = resp.headers.get("x-powered-by", "")
        version_leak = bool(re.search(r"\d+\.\d+", server_hdr) or powered_by)
        stack_leaks = bool(_STACK_TRACE_RE.search(resp.text) or _STACK_TRACE_RE.search(resp_404.text))

        set_cookies = resp.headers.get_list("set-cookie") if hasattr(resp.headers, "get_list") else []
        cookie_issues = _inspect_cookie_flags(set_cookies, plan.target_url.startswith("https://"))

        cache_hdr = resp.headers.get("cache-control", "").lower()
        sensitive_cache = any(tok in plan.target_url.lower() for tok in ("/login", "/account", "/admin", "/auth"))
        cache_misconfig = sensitive_cache and ("no-store" not in cache_hdr)

        checks = [
            CheckResult("BCK-001", "security", "failed" if version_leak else "passed"),
            CheckResult("BCK-002", "security", "failed" if stack_leaks else "passed"),
            CheckResult("BCK-003", "security", "failed" if cookie_issues else ("passed" if set_cookies else "not_applicable")),
            CheckResult("BCK-004", "security", "failed" if cache_misconfig else "passed"),
        ]
        data = {
            "server_header": server_hdr,
            "x_powered_by": powered_by,
            "version_leak": version_leak,
            "stack_trace_leak": stack_leaks,
            "cookie_issues": cookie_issues,
            "cache_misconfig": cache_misconfig,
            "probe_404_status": resp_404.status_code,
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "Backend runtime probe failed"
            return [not_tested_finding(self.engine_name, "BCK-000", "security", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        d = raw.data
        if d.get("version_leak"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="BCK-001", rule_version="1.0.0",
                severity="low", confidence="high", verification="confirmed",
                title="Server or framework version disclosed in response headers",
                description=f"Exposed Server='{d.get('server_header')}' X-Powered-By='{d.get('x_powered_by')}'.",
                recommendation="Suppress or strip detailed Server and X-Powered-By headers at the edge/server.",
                target_url=raw.target_url,
                evidence=redact_evidence({"server": d.get("server_header"), "x_powered_by": d.get("x_powered_by")}),
                coverage_completed=True, category="security", affected_asset=raw.target_url,
                location_pointer="header:server", confidence_rationale="Directly observed version banner in HTTP response.",
            ))
        if d.get("stack_trace_leak"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="BCK-002", rule_version="1.0.0",
                severity="high", confidence="high", verification="confirmed",
                title="Verbose error or stack trace disclosed in HTTP response",
                description="A public or synthetic 404 route exposed stack-trace or framework error details.",
                recommendation="Disable debug mode in production and serve generic error pages.",
                target_url=raw.target_url,
                evidence=redact_evidence({"probe_404_status": d.get("probe_404_status")}),
                coverage_completed=True, category="security", affected_asset=raw.target_url,
                location_pointer="response:error_body", confidence_rationale="Matched stack trace pattern in HTTP body.",
            ))
        if d.get("cookie_issues"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="BCK-003", rule_version="1.0.0",
                severity="medium", confidence="high", verification="confirmed",
                title="Cookies missing Secure, HttpOnly, or SameSite attributes",
                description=f"{len(d['cookie_issues'])} Set-Cookie header(s) lack recommended security attributes.",
                recommendation="Set Secure, HttpOnly, and SameSite=Lax/Strict on session cookies.",
                target_url=raw.target_url,
                evidence=redact_evidence({"cookie_issues": d["cookie_issues"]}),
                coverage_completed=True, category="security", affected_asset=raw.target_url,
                location_pointer="header:set-cookie", confidence_rationale="Parsed Set-Cookie attributes (cookie values redacted).",
            ))
        if d.get("cache_misconfig"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="BCK-004", rule_version="1.0.0",
                severity="medium", confidence="medium", verification="likely",
                title="Sensitive path lacks Cache-Control: no-store",
                description="Sensitive-looking route did not specify no-store cache directive.",
                recommendation="Set Cache-Control: no-store on authenticated or credential-handling routes.",
                target_url=raw.target_url,
                evidence=redact_evidence({"url": raw.target_url}),
                coverage_completed=True, category="security", affected_asset=raw.target_url,
                location_pointer="header:cache-control", confidence_rationale="Observed Cache-Control on sensitive path.",
            ))
        return findings
