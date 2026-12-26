"""Infrastructure, DNS & TLS Posture Engine Adapter."""

from __future__ import annotations

import asyncio
import errno
import json
import os
import socket
import ssl
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote, urlparse

from workers.base.engine_adapter import CheckResult, EngineAdapter, EngineConfig, Finding, Plan, RawResult
from workers.engines._helpers import (
    build_raw_result,
    not_tested_finding,
    redact_evidence,
    safe_fetch,
    safe_url_check,
)


def _open_tcp_socket(host: str, port: int) -> socket.socket:
    proxy_url = os.environ.get("EGRESS_PROXY_URL", "").strip()
    if not proxy_url:
        return socket.create_connection((host, port), timeout=12)
    parsed = urlparse(proxy_url)
    proxy_host = parsed.hostname or "egress-proxy"
    proxy_port = parsed.port or 8888
    sock = socket.create_connection((proxy_host, proxy_port), timeout=12)
    connect_req = f"CONNECT {host}:{port} HTTP/1.1\r\nHost: {host}:{port}\r\n\r\n".encode("ascii")
    sock.sendall(connect_req)
    buf = b""
    while b"\r\n\r\n" not in buf:
        chunk = sock.recv(4096)
        if not chunk:
            sock.close()
            raise OSError("Egress proxy closed connection during CONNECT")
        buf += chunk
    status_line = buf.split(b"\r\n", 1)[0].decode("ascii", errors="replace")
    if " 200 " not in status_line:
        sock.close()
        raise OSError(f"Egress proxy rejected CONNECT: {status_line}")
    return sock


def _is_transient_tls_timeout(exc: BaseException) -> bool:
    """Distinguish transient socket/proxy timeouts from genuine cert/protocol failures."""
    if isinstance(exc, ssl.SSLCertVerificationError):
        return False
    if isinstance(exc, (TimeoutError, socket.timeout)):
        return True
    msg = str(exc).lower()
    if isinstance(exc, ssl.SSLError):
        return "timed out" in msg
    if isinstance(exc, OSError):
        return getattr(exc, "errno", None) == errno.ETIMEDOUT or any(
            marker in msg for marker in ("timed out", "connect timeout", " 504 ")
        )
    return False


async def _inspect_tls_with_retry(host: str, port: int) -> Dict[str, Any]:
    """Perform TLS inspection with 1 bounded retry on transient connect timeout."""
    try:
        return await asyncio.to_thread(_inspect_tls, host, port)
    except Exception as exc:
        if not _is_transient_tls_timeout(exc):
            raise
        await asyncio.sleep(0.5)
        return await asyncio.to_thread(_inspect_tls, host, port)


def _inspect_tls(host: str, port: int) -> Dict[str, Any]:
    ctx = ssl.create_default_context()
    with _open_tcp_socket(host, port) as sock:
        with ctx.wrap_socket(sock, server_hostname=host) as ssock:
            cert = ssock.getpeercert()
            cipher = ssock.cipher()
            protocol = ssock.version()
    not_after = cert.get("notAfter") if cert else None
    days_remaining: Optional[int] = None
    if not_after:
        exp = datetime.strptime(not_after, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=timezone.utc)
        days_remaining = (exp - datetime.now(timezone.utc)).days
    return {
        "protocol": protocol,
        "cipher": cipher[0] if cipher else None,
        "cipher_bits": cipher[2] if cipher and len(cipher) > 2 else None,
        "days_remaining": days_remaining,
        "not_after": not_after,
        "san_count": len(cert.get("subjectAltName", [])) if cert else 0,
    }


_DOH_ENDPOINTS = (
    ("https://cloudflare-dns.com/dns-query", {"Accept": "application/dns-json"}),
    ("https://dns.google/resolve", {"Accept": "application/json"}),
)
_DNS_TYPE_CODES = {"A": 1, "AAAA": 28, "CAA": 257}


def _caa_candidate_domains(host: str) -> List[str]:
    """Return host followed by parent labels down to 2-label suffix per RFC 8659."""
    parts = [p for p in host.strip(".").lower().split(".") if p]
    if len(parts) <= 2:
        return [".".join(parts)] if parts else []
    return [".".join(parts[i:]) for i in range(len(parts) - 1)]


async def _query_doh_record(qname: str, rtype: str, config: EngineConfig) -> Tuple[str, List[str]]:
    """Query A/AAAA/CAA via HTTPS DoH through egress-proxy; return (status, records)."""
    expected_code = _DNS_TYPE_CODES[rtype]
    for base_url, headers in _DOH_ENDPOINTS:
        url = f"{base_url}?name={quote(qname)}&type={rtype}"
        try:
            resp = await safe_fetch(url, config, headers=headers)
            if resp.status_code != 200:
                continue
            payload = json.loads(resp.text)
            if payload.get("Status") not in (0, 3):
                continue
            answers = [
                str(ans.get("data", "")).strip()
                for ans in (payload.get("Answer") or [])
                if ans.get("type") in (None, expected_code) and ans.get("data")
            ]
            return "ok", answers
        except Exception:
            continue
    return "error", []


async def _resolve_records(host: str, config: EngineConfig) -> Dict[str, Any]:
    if not host or config.allow_local_hosts:
        return {"A": [], "AAAA": [], "CAA": [], "a_status": "not_tested", "caa_status": "not_tested"}

    a_status, a_recs = await _query_doh_record(host, "A", config)
    aaaa_status, aaaa_recs = await _query_doh_record(host, "AAAA", config)
    addr_ok = (a_status == "ok") or (aaaa_status == "ok")

    caa_recs: List[str] = []
    caa_status = "error"
    for candidate in _caa_candidate_domains(host):
        st, recs = await _query_doh_record(candidate, "CAA", config)
        if st == "ok":
            caa_status = "ok"
            if recs:
                caa_recs = recs
                break
        elif caa_status != "ok":
            caa_status = "error"

    return {
        "A": a_recs,
        "AAAA": aaaa_recs,
        "CAA": caa_recs,
        "a_status": "ok" if addr_ok else "error",
        "caa_status": caa_status,
    }


class DnsTlsEngine(EngineAdapter):
    """Inspects TLS protocol, certificate expiry, SAN match, DNS A/AAAA/CAA, and HTTPS redirect."""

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
                [CheckResult("TLS-000", "security", "not_tested", err)],
            )

        parsed = urlparse(plan.target_url)
        host = parsed.hostname or ""
        port = parsed.port or (443 if parsed.scheme == "https" else 80)

        dns_records = await _resolve_records(host, self.config)
        tls_info: Optional[Dict[str, Any]] = None
        tls_error: Optional[str] = None
        tls_timeout_error: Optional[str] = None
        http_redirects_to_https: Optional[bool] = None

        if parsed.scheme == "https":
            try:
                tls_info = await _inspect_tls_with_retry(host, port)
            except Exception as exc:
                if _is_transient_tls_timeout(exc):
                    tls_timeout_error = str(exc) or "TLS socket connection timed out"
                else:
                    tls_error = str(exc)
        else:
            http_redirects_to_https = False

        if parsed.scheme == "https" and not self.config.allow_local_hosts:
            http_redirects_to_https = await self._check_http_redirect(host)

        has_addr = bool(dns_records["A"] or dns_records["AAAA"])
        if dns_records.get("a_status") != "ok":
            dns1_state = "not_tested"
        else:
            dns1_state = "passed" if has_addr else "failed"

        if dns_records.get("caa_status") != "ok":
            dns2_state = "not_tested"
        else:
            dns2_state = "passed" if dns_records["CAA"] else "failed"

        checks: List[CheckResult] = [
            CheckResult("DNS-001", "security", dns1_state),
            CheckResult("DNS-002", "security", dns2_state),
        ]
        if parsed.scheme != "https":
            checks.append(CheckResult("TLS-001", "security", "failed", "Target uses plain HTTP without TLS"))
            checks.append(CheckResult("TLS-002", "security", "not_applicable", "Plain HTTP target"))
        elif tls_timeout_error:
            checks.append(CheckResult("TLS-003", "security", "not_tested", f"Transient TLS timeout: {tls_timeout_error}"))
        elif tls_error:
            checks.append(CheckResult("TLS-003", "security", "failed", tls_error))
        else:
            proto = (tls_info or {}).get("protocol") or ""
            days = (tls_info or {}).get("days_remaining")
            checks.append(CheckResult("TLS-001", "security", "failed" if proto in ("TLSv1", "TLSv1.1") else "passed"))
            checks.append(CheckResult("TLS-002", "security", "failed" if (days is not None and days < 30) else "passed"))

        data = {
            "scheme": parsed.scheme,
            "host": host,
            "dns_records": dns_records,
            "tls_info": tls_info,
            "tls_error": tls_error,
            "tls_timeout_error": tls_timeout_error,
            "http_redirects_to_https": http_redirects_to_https,
        }
        return build_raw_result(self.engine_name, plan.target_url, "completed", data, [], started_at, checks)

    async def _check_http_redirect(self, host: str) -> bool:
        try:
            r = await safe_fetch(f"http://{host}/", self.config)
            loc = r.headers.get("location", "")
            return r.is_redirect and loc.lower().startswith("https://")
        except Exception:
            return False

    async def normalize(self, raw: RawResult) -> List[Finding]:
        if raw.status != "completed":
            reason = "; ".join(raw.errors) or "DNS/TLS probe did not complete"
            return [not_tested_finding(self.engine_name, "TLS-000", "security", raw.target_url, reason, raw.data)]

        findings: List[Finding] = []
        d = raw.data
        if d.get("scheme") != "https":
            findings.append(Finding(
                engine=self.engine_name, rule_id="TLS-001", rule_version="1.0.0",
                severity="high", confidence="high", verification="confirmed",
                title="Target served over unencrypted HTTP",
                description="Target URL scheme is HTTP rather than HTTPS.",
                recommendation="Serve the site exclusively over HTTPS (TLS 1.2+) and redirect HTTP to HTTPS.",
                target_url=raw.target_url, evidence=redact_evidence(d),
                coverage_completed=True, category="security", affected_asset=raw.target_url,
                location_pointer="transport:scheme", confidence_rationale="Target URL uses http:// scheme.",
            ))
        elif d.get("tls_timeout_error"):
            findings.append(
                not_tested_finding(
                    self.engine_name,
                    "TLS-000",
                    "security",
                    raw.target_url,
                    f"TLS inspection timed out after retry: {d['tls_timeout_error']}",
                    redact_evidence(d),
                )
            )
        elif d.get("tls_error"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="TLS-003", rule_version="1.0.0",
                severity="critical", confidence="high", verification="confirmed",
                title="TLS handshake or certificate validation failure",
                description=f"TLS connection failed: {d['tls_error']}",
                recommendation="Install a valid certificate chain matching the hostname and enable TLS 1.2/1.3.",
                target_url=raw.target_url, evidence=redact_evidence(d),
                coverage_completed=True, category="security", affected_asset=raw.target_url,
                location_pointer="transport:tls", confidence_rationale="Direct Python ssl handshake failed.",
            ))
        elif d.get("tls_info"):
            tls = d["tls_info"]
            if tls.get("protocol") in ("TLSv1", "TLSv1.1"):
                findings.append(Finding(
                    engine=self.engine_name, rule_id="TLS-004", rule_version="1.0.0",
                    severity="high", confidence="high", verification="confirmed",
                    title=f"Deprecated TLS protocol negotiated ({tls.get('protocol')})",
                    description="Server negotiated legacy TLS 1.0 or 1.1.",
                    recommendation="Disable TLS 1.0/1.1 and enforce TLS 1.2 and TLS 1.3.",
                    target_url=raw.target_url, evidence=redact_evidence(tls),
                    coverage_completed=True, category="security", affected_asset=raw.target_url,
                    location_pointer="transport:tls_version", confidence_rationale="Observed negotiated protocol in ssl socket.",
                ))
            days = tls.get("days_remaining")
            if days is not None and days < 30:
                findings.append(Finding(
                    engine=self.engine_name, rule_id="TLS-002", rule_version="1.0.0",
                    severity="critical" if days <= 0 else "medium",
                    confidence="high", verification="confirmed",
                    title="TLS certificate expired or expiring within 30 days",
                    description=f"Certificate expires in {days} day(s) ({tls.get('not_after')}).",
                    recommendation="Renew the TLS certificate and automate renewal (e.g., ACME).",
                    target_url=raw.target_url, evidence=redact_evidence(tls),
                    coverage_completed=True, category="security", affected_asset=raw.target_url,
                    location_pointer="transport:cert_expiry", confidence_rationale="Parsed peer certificate notAfter field.",
                ))

        dns_info = d.get("dns_records") or {}
        if dns_info.get("caa_status", "ok") == "ok" and not dns_info.get("CAA"):
            findings.append(Finding(
                engine=self.engine_name, rule_id="DNS-002", rule_version="1.0.0",
                severity="informational", confidence="high", verification="confirmed",
                title="Missing DNS CAA record",
                description="Domain does not publish a Certification Authority Authorization (CAA) DNS record.",
                recommendation="Add a DNS CAA record restricting which CAs may issue certificates for this domain.",
                target_url=raw.target_url, evidence=redact_evidence({"dns_records": d.get("dns_records")}),
                coverage_completed=True, category="security", affected_asset=raw.target_url,
                location_pointer="dns:CAA", confidence_rationale="Queried DNS CAA records directly.",
            ))
        return findings
