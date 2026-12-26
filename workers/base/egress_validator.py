"""SSRF & DNS Rebinding Defense for outbound HTTP requests.

Validates URLs, resolves DNS, blocks private/reserved/metadata IPs,
pins validated IPs at connection time, streams responses with strict byte caps
(resisting decompression bombs), and revalidates every redirect hop.
"""

from __future__ import annotations

import ipaddress
import os
import socket
from typing import Dict, List, Optional, Set, Tuple
from urllib.parse import urljoin, urlparse, urlunparse

import httpx

ALLOWED_SCHEMES: Set[str] = {"http", "https"}
ALLOWED_PORTS: Set[int] = {80, 443}
ABNORMAL_PORTS: Set[int] = {22, 25, 3306, 3389, 5432, 6379, 11211, 27017, 9200, 9300}

BLOCKED_HOSTNAMES: Set[str] = {
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
    "metadata.google.internal",
    "metadata.goog",
    "169.254.169.254",
}

BLOCKED_SUFFIXES: Tuple[str, ...] = (
    ".localhost",
    ".local",
    ".internal",
    ".localdomain",
    ".arpa",
)

BLOCKED_RANGES = [
    ipaddress.ip_network("0.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("100.64.0.0/10"),
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("169.254.0.0/16"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.0.0.0/24"),
    ipaddress.ip_network("192.0.2.0/24"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("198.18.0.0/15"),
    ipaddress.ip_network("198.51.100.0/24"),
    ipaddress.ip_network("203.0.113.0/24"),
    ipaddress.ip_network("224.0.0.0/4"),
    ipaddress.ip_network("240.0.0.0/4"),
    ipaddress.ip_network("255.255.255.255/32"),
    ipaddress.ip_network("::/128"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("fe80::/10"),
    ipaddress.ip_network("ff00::/8"),
    ipaddress.ip_network("::ffff:0:0/96"),
]

METADATA_IPS = [
    ipaddress.ip_network("169.254.169.254/32"),
    ipaddress.ip_network("fd00:ec2::254/128"),
]

_NAT64_NETWORK = ipaddress.ip_network("64:ff9b::/96")


class SSRFError(Exception):
    """Raised when a URL or destination fails SSRF validation."""


def _is_blocked_ip(ip_str: str) -> bool:
    cleaned = ip_str.split("%", 1)[0].strip()
    try:
        ip = ipaddress.ip_address(cleaned)
    except ValueError:
        return True

    if isinstance(ip, ipaddress.IPv6Address) and ip in _NAT64_NETWORK:
        candidates = [ipaddress.IPv4Address(int(ip) & 0xFFFFFFFF)]
    else:
        candidates = [ip]
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
            candidates.append(ip.ipv4_mapped)

    for candidate in candidates:
        if (
            candidate.is_private
            or candidate.is_loopback
            or candidate.is_link_local
            or candidate.is_multicast
            or candidate.is_reserved
            or candidate.is_unspecified
        ):
            return True
        for network in BLOCKED_RANGES + METADATA_IPS:
            if candidate in network:
                return True
    return False


def _canonicalize_host(host: str) -> str:
    stripped = host.strip().lower().rstrip(".")
    if not stripped:
        return ""
    try:
        return stripped.encode("idna").decode("ascii").lower()
    except UnicodeError:
        return stripped


def _is_blocked_hostname(host: str) -> bool:
    norm = _canonicalize_host(host)
    if norm in BLOCKED_HOSTNAMES:
        return True
    return any(norm.endswith(suffix) for suffix in BLOCKED_SUFFIXES)


def resolve_dns(host: str) -> List[str]:
    ips: List[str] = []
    try:
        addr_info = socket.getaddrinfo(host, None, family=socket.AF_UNSPEC)
        for item in addr_info:
            ip = str(item[4][0]).split("%", 1)[0]
            if ip not in ips:
                ips.append(ip)
    except socket.gaierror:
        pass
    return ips


def validate_host(host: str, resolve_external: bool = True) -> List[str]:
    if not host:
        raise SSRFError("Empty hostname")

    norm_host = _canonicalize_host(host)

    try:
        ipaddress.ip_address(norm_host)
        if _is_blocked_ip(norm_host):
            raise SSRFError(f"Blocked IP address: {norm_host} (host: {host})")
        return [norm_host]
    except ValueError:
        pass

    if _is_blocked_hostname(norm_host):
        raise SSRFError(f"Blocked IP/internal hostname: {host}")

    if not resolve_external:
        return []

    ips = resolve_dns(norm_host)
    if not ips:
        raise SSRFError(f"Could not resolve host: {host}")

    for ip in ips:
        if _is_blocked_ip(ip):
            raise SSRFError(f"Blocked IP address: {ip} (host: {host})")

    return ips


def validate_url(
    url: str,
    allowed_ports: Optional[Set[int]] = None,
    resolve_external: bool = True,
) -> Tuple[str, str, List[str], int]:
    if not url or any(ch.isspace() for ch in url.strip()):
        raise SSRFError("Malformed URL")

    parsed = urlparse(url.strip())
    scheme = (parsed.scheme or "").lower()
    if scheme not in ALLOWED_SCHEMES:
        raise SSRFError(f"Invalid scheme: {parsed.scheme}. Only http/https allowed.")

    if parsed.username or parsed.password:
        raise SSRFError("Embedded credentials in URL are not allowed")

    host = parsed.hostname
    if not host:
        raise SSRFError("Missing hostname")

    port = parsed.port or (443 if scheme == "https" else 80)
    if port in ABNORMAL_PORTS:
        raise SSRFError(f"Abnormal port: {port}")

    permitted_ports = allowed_ports if allowed_ports is not None else ALLOWED_PORTS
    if port not in permitted_ports:
        raise SSRFError(f"Disallowed port: {port}")

    resolved_ips = validate_host(host, resolve_external=resolve_external)
    return scheme, _canonicalize_host(host), resolved_ips, port


def check_redirect_hop(
    url: str,
    pinned_ips: List[str],
    allowed_ports: Optional[Set[int]] = None,
) -> bool:
    """Revalidate a redirect hop against SSRF policy AND original pinned IPs."""
    try:
        _, _, resolved_ips, _ = validate_url(url, allowed_ports=allowed_ports)
    except SSRFError:
        return False
    return any(ip in pinned_ips for ip in resolved_ips)


def _build_pinned_url(original_url: str, pinned_ip: str) -> Tuple[str, str]:
    parsed = urlparse(original_url)
    ip_host = f"[{pinned_ip}]" if ":" in pinned_ip else pinned_ip
    port_suffix = f":{parsed.port}" if parsed.port else ""
    pinned_url = urlunparse(
        (
            parsed.scheme.lower(),
            f"{ip_host}{port_suffix}",
            parsed.path or "/",
            parsed.params,
            parsed.query,
            "",
        )
    )
    return pinned_url, parsed.netloc


class SSRFSafeHttpClient:
    """SSRF-safe HTTP client with connect-time IP pinning and streaming byte caps."""

    def __init__(
        self,
        max_redirects: int = 5,
        max_response_size_mb: int = 5,
        timeout: float = 30.0,
        allowed_ports: Optional[Set[int]] = None,
        allow_local_hosts: Optional[Set[str]] = None,
        user_agent: Optional[str] = None,
    ):
        if allow_local_hosts and os.environ.get("APP_ENV", "").strip().lower() == "production":
            raise SSRFError("allow_local_hosts is strictly forbidden when APP_ENV=production")
        self.max_redirects = max_redirects
        self.max_response_size = max_response_size_mb * 1024 * 1024
        self.timeout = timeout
        self.allowed_ports = allowed_ports
        self.allow_local_hosts = {h.lower() for h in (allow_local_hosts or set())}
        self.user_agent = user_agent or os.environ.get("SCAN_USER_AGENT", "WebsiteAudit/1.1 (+https://audit.yourdomain.com)")
        self.egress_proxy_url = os.environ.get("EGRESS_PROXY_URL", "").strip() or None
        self._client: Optional[httpx.AsyncClient] = None

    async def __aenter__(self):
        use_proxy = self.egress_proxy_url if not self.allow_local_hosts else None
        self._client = httpx.AsyncClient(
            timeout=self.timeout,
            follow_redirects=False,
            trust_env=False,
            proxy=use_proxy,
        )
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        if self._client:
            await self._client.aclose()

    def _validate_destination(self, url: str) -> Tuple[str, str, List[str], int]:
        parsed = urlparse(url.strip())
        if parsed.hostname and parsed.hostname.lower() in self.allow_local_hosts:
            scheme = (parsed.scheme or "").lower()
            if scheme not in ALLOWED_SCHEMES:
                raise SSRFError(f"Invalid scheme: {parsed.scheme}. Only http/https allowed.")
            if parsed.username or parsed.password:
                raise SSRFError("Embedded credentials in URL are not allowed")
            port = parsed.port or (443 if scheme == "https" else 80)
            if port in ABNORMAL_PORTS:
                raise SSRFError(f"Abnormal port: {port}")
            return scheme, parsed.hostname.lower(), ["127.0.0.1"], port
        return validate_url(
            url,
            allowed_ports=self.allowed_ports,
            resolve_external=not bool(self.egress_proxy_url),
        )

    async def _send_bounded(
        self,
        method: str,
        target_url: str,
        headers: Dict[str, str],
        content: Optional[bytes],
        extensions: Dict[str, object],
    ) -> httpx.Response:
        assert self._client is not None
        req_headers = {"Accept-Encoding": "identity", **headers}
        async with self._client.stream(
            method,
            target_url,
            headers=req_headers,
            content=content,
            extensions=extensions,
        ) as stream_resp:
            content_length = stream_resp.headers.get("content-length")
            if content_length and content_length.isdigit() and int(content_length) > self.max_response_size:
                raise SSRFError(f"Response too large: {content_length} bytes")
            chunks: List[bytes] = []
            total = 0
            async for chunk in stream_resp.aiter_bytes():
                total += len(chunk)
                if total > self.max_response_size:
                    raise SSRFError(f"Response body exceeds cap: >{self.max_response_size} bytes")
                chunks.append(chunk)
            body = b"".join(chunks)
            resp = httpx.Response(
                status_code=stream_resp.status_code,
                headers=stream_resp.headers,
                content=body,
                request=stream_resp.request,
            )
            return resp

    async def request(
        self,
        method: str,
        url: str,
        headers: Optional[Dict[str, str]] = None,
        content: Optional[bytes] = None,
    ) -> httpx.Response:
        if self._client is None:
            raise RuntimeError("Client not initialized. Use async context manager.")

        scheme, host, pinned_ips, _port = self._validate_destination(url)
        current_url = url
        redirect_count = 0

        while True:
            if self.egress_proxy_url and not self.allow_local_hosts:
                req_headers = {"User-Agent": self.user_agent}
                if headers:
                    req_headers.update(headers)
                response = await self._send_bounded(method.upper(), current_url, req_headers, content, {})
                if response.status_code == 403 and "Egress Policy Blocked" in response.text:
                    raise SSRFError(f"Blocked by egress proxy: {current_url}")
            else:
                pinned_url, host_header = _build_pinned_url(current_url, pinned_ips[0])
                req_headers = {"Host": host_header, "User-Agent": self.user_agent}
                if headers:
                    req_headers.update(headers)
                extensions: Dict[str, object] = {"sni_hostname": host} if scheme == "https" else {}
                response = await self._send_bounded(method.upper(), pinned_url, req_headers, content, extensions)

            if not response.is_redirect:
                return response

            redirect_count += 1
            if redirect_count > self.max_redirects:
                raise SSRFError(f"Too many redirects (max: {self.max_redirects})")

            redirect_location = response.headers.get("location")
            if not redirect_location:
                return response

            redirect_url = urljoin(current_url, redirect_location)
            if self.egress_proxy_url and not self.allow_local_hosts:
                scheme, host, _next_ips, _ = validate_url(
                    redirect_url, allowed_ports=self.allowed_ports, resolve_external=False
                )
            elif self.allow_local_hosts:
                scheme, next_host, next_ips, _ = self._validate_destination(redirect_url)
                if next_host not in self.allow_local_hosts and not check_redirect_hop(
                    redirect_url, pinned_ips, allowed_ports=self.allowed_ports
                ):
                    raise SSRFError(f"Redirect to blocked or rebinding URL: {redirect_url}")
                pinned_ips = next_ips
                host = next_host
            else:
                if not check_redirect_hop(redirect_url, pinned_ips, allowed_ports=self.allowed_ports):
                    raise SSRFError(f"Redirect to blocked or rebinding URL: {redirect_url}")
                scheme, host, _, _ = validate_url(
                    redirect_url, allowed_ports=self.allowed_ports, resolve_external=False
                )

            current_url = redirect_url

    async def get(self, url: str, headers: Optional[Dict[str, str]] = None) -> httpx.Response:
        return await self.request("GET", url, headers=headers)

    async def post(
        self,
        url: str,
        headers: Optional[Dict[str, str]] = None,
        content: Optional[bytes] = None,
    ) -> httpx.Response:
        return await self.request("POST", url, headers=headers, content=content)
