"""Hardened Policy-Enforcing Egress Proxy for Isolated Worker Subnet.

- IDN canonicalization & connect-time DNS A/AAAA validation + IP pinning
- Blocks RFC1918, loopback, link-local, multicast, reserved, IPv4-mapped IPv6,
  cloud metadata, and non-HTTP(S) ports
- Streaming response byte cap (resists oversized bodies & decompression bombs)
- Does NOT silently follow redirects (returns 3xx so caller enforces scope checks)
- Caps POST request body size, concurrent threads, CONNECT bytes, and handles SIGTERM
"""

from __future__ import annotations

import ipaddress
import logging
import select
import signal
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Set
from urllib.parse import urlparse

import httpx

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("egress-proxy")

ALLOWED_PORTS: Set[int] = {80, 443}
MAX_RESPONSE_BYTES = 5 * 1024 * 1024
MAX_REQUEST_BYTES = 1 * 1024 * 1024
MAX_TUNNEL_BYTES = 10 * 1024 * 1024
MAX_CONCURRENT_REQUESTS = 64
TUNNEL_IDLE_SECONDS = 30.0

_CONN_SEMAPHORE = threading.BoundedSemaphore(MAX_CONCURRENT_REQUESTS)

BLOCKED_NETWORKS = [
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
    ipaddress.ip_network("::/128"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("fe80::/10"),
    ipaddress.ip_network("ff00::/8"),
    ipaddress.ip_network("::ffff:0:0/96"),
]

BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
    "169.254.169.254",
    "metadata.google.internal",
    "metadata.goog",
}


_NAT64_NETWORK = ipaddress.ip_network("64:ff9b::/96")


class EgressBlockedError(Exception):
    """Raised when destination or payload violates egress policy."""


def _canonicalize_host(host: str) -> str:
    cleaned = (host or "").strip().lower().rstrip(".")
    if not cleaned:
        return ""
    try:
        return cleaned.encode("idna").decode("ascii").lower()
    except UnicodeError:
        return cleaned


def is_ip_blocked(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str.split("%", 1)[0])
    except ValueError:
        return True
    if isinstance(ip, ipaddress.IPv6Address) and ip in _NAT64_NETWORK:
        candidates = [ipaddress.IPv4Address(int(ip) & 0xFFFFFFFF)]
    else:
        candidates = [ip]
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
            candidates.append(ip.ipv4_mapped)
    for c in candidates:
        if c.is_private or c.is_loopback or c.is_link_local or c.is_multicast or c.is_reserved or c.is_unspecified:
            return True
        if any(c in net for net in BLOCKED_NETWORKS):
            return True
    return False


def validate_host_port(host: str, port: int) -> str:
    cleaned = _canonicalize_host(host)
    if (
        not cleaned
        or cleaned in BLOCKED_HOSTNAMES
        or cleaned.endswith((".local", ".internal", ".localhost", ".localdomain", ".arpa"))
    ):
        raise EgressBlockedError(f"Blocked hostname: {cleaned}")
    if port not in ALLOWED_PORTS:
        raise EgressBlockedError(f"Disallowed port: {port}")

    try:
        ipaddress.ip_address(cleaned)
        if is_ip_blocked(cleaned):
            raise EgressBlockedError(f"Destination IP blocked: {cleaned}")
        return cleaned
    except ValueError:
        pass

    try:
        infos = socket.getaddrinfo(cleaned, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise EgressBlockedError(f"DNS failure for {cleaned}: {exc}") from exc

    ips = [info[4][0].split("%", 1)[0] for info in infos]
    if not ips or any(is_ip_blocked(ip) for ip in ips):
        raise EgressBlockedError(f"Destination IP blocked for {cleaned}: {ips}")
    return next((ip for ip in ips if "." in ip), ips[0])


def resolve_and_pin(url: str) -> tuple[str, str, str, int]:
    parsed = urlparse(url)
    scheme = (parsed.scheme or "").lower()
    if scheme not in ("http", "https"):
        raise EgressBlockedError(f"Unsupported scheme: {scheme}")
    if parsed.username or parsed.password:
        raise EgressBlockedError("Embedded credentials prohibited")
    host = _canonicalize_host(parsed.hostname or "")
    port = parsed.port or (443 if scheme == "https" else 80)
    pinned_ip = validate_host_port(host, port)
    return scheme, host, pinned_ip, port


def fetch_with_egress_policy(
    method: str,
    url: str,
    headers: dict[str, str],
    body: bytes | None = None,
) -> tuple[int, dict[str, str], bytes]:
    """Execute a SINGLE HTTP hop pinned to validated IP with streaming byte cap."""
    scheme, host, pinned_ip, port = resolve_and_pin(url)
    parsed = urlparse(url)
    ip_host = f"[{pinned_ip}]" if ":" in pinned_ip else pinned_ip
    pinned_url = f"{scheme}://{ip_host}:{port}{parsed.path or '/'}"
    if parsed.query:
        pinned_url += f"?{parsed.query}"

    fwd_headers = {
        k: v
        for k, v in headers.items()
        if k.lower() not in ("host", "proxy-connection", "content-length", "accept-encoding")
    }
    fwd_headers["Host"] = parsed.netloc
    fwd_headers["Accept-Encoding"] = "identity"
    ext = {"sni_hostname": host} if scheme == "https" else {}

    with httpx.Client(timeout=20.0, follow_redirects=False, trust_env=False) as client:
        with client.stream(method, pinned_url, headers=fwd_headers, content=body, extensions=ext) as resp:
            cl = resp.headers.get("content-length")
            if cl and cl.isdigit() and int(cl) > MAX_RESPONSE_BYTES:
                raise EgressBlockedError("Response exceeds 5 MiB limit")
            chunks: list[bytes] = []
            total = 0
            for chunk in resp.iter_bytes():
                total += len(chunk)
                if total > MAX_RESPONSE_BYTES:
                    raise EgressBlockedError("Response exceeds 5 MiB limit")
                chunks.append(chunk)
            return resp.status_code, dict(resp.headers), b"".join(chunks)


class EgressProxyHandler(BaseHTTPRequestHandler):
    """HTTP/HTTPS forward proxy enforcing SSRF egress policy."""

    server_version = ""
    sys_version = ""

    def version_string(self) -> str:
        return ""

    def send_response(self, code: int, message: str | None = None) -> None:
        self.log_request(code)
        self.send_response_only(code, message)

    def do_GET(self) -> None:
        self._handle_http("GET")

    def do_HEAD(self) -> None:
        self._handle_http("HEAD")

    def do_POST(self) -> None:
        self._handle_http("POST")

    def do_OPTIONS(self) -> None:
        self._handle_http("OPTIONS")

    def do_CONNECT(self) -> None:
        if not _CONN_SEMAPHORE.acquire(blocking=False):
            self.send_error(503, "Proxy concurrency limit reached")
            return
        try:
            host_part, _, port_part = self.path.rpartition(":")
            host = (host_part or self.path).strip("[]")
            port = int(port_part) if port_part.isdigit() else 443
            pinned_ip = validate_host_port(host, port)
            upstream = socket.create_connection((pinned_ip, port), timeout=15.0)
        except EgressBlockedError as exc:
            _CONN_SEMAPHORE.release()
            self.send_error(403, f"Egress Policy Blocked: {exc}")
            return
        except Exception as exc:
            _CONN_SEMAPHORE.release()
            self.send_error(502, f"Proxy Tunnel Error: {type(exc).__name__}")
            return

        try:
            self.send_response(200, "Connection Established")
            self.end_headers()
            self._relay(self.connection, upstream)
        finally:
            _CONN_SEMAPHORE.release()

    @staticmethod
    def _relay(client_sock: socket.socket, upstream_sock: socket.socket) -> None:
        sockets = [client_sock, upstream_sock]
        relayed = 0
        try:
            while relayed < MAX_TUNNEL_BYTES:
                readable, _, exceptional = select.select(sockets, [], sockets, TUNNEL_IDLE_SECONDS)
                if exceptional or not readable:
                    break
                for sock in readable:
                    other = upstream_sock if sock is client_sock else client_sock
                    data = sock.recv(65536)
                    if not data:
                        return
                    relayed += len(data)
                    if relayed > MAX_TUNNEL_BYTES:
                        return
                    other.sendall(data)
        except OSError:
            pass
        finally:
            try:
                upstream_sock.close()
            except OSError:
                pass

    def _handle_http(self, method: str) -> None:
        if not _CONN_SEMAPHORE.acquire(blocking=False):
            self.send_error(503, "Proxy concurrency limit reached")
            return
        try:
            raw_len = self.headers.get("Content-Length", "0") or "0"
            if not raw_len.isdigit():
                self.send_error(400, "Invalid Content-Length")
                return
            content_len = int(raw_len)
            if content_len > MAX_REQUEST_BYTES:
                self.send_error(413, "Egress Policy Blocked: Request body exceeds 1 MiB limit")
                return
            body = self.rfile.read(content_len) if content_len > 0 else None
            status_code, resp_headers, content = fetch_with_egress_policy(
                method, self.path, dict(self.headers), body=body
            )
            self.send_response(status_code)
            for k, v in resp_headers.items():
                if k.lower() not in ("transfer-encoding", "content-encoding", "connection", "content-length"):
                    self.send_header(k, v)
            self.send_header("Content-Length", str(len(content)))
            self.end_headers()
            if method != "HEAD":
                self.wfile.write(content)
        except EgressBlockedError as exc:
            self.send_error(403, f"Egress Policy Blocked: {exc}")
        except Exception as exc:
            self.send_error(502, f"Proxy Upstream Error: {type(exc).__name__}")
        finally:
            _CONN_SEMAPHORE.release()

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        logger.info("%s - %s", self.address_string(), format % args)


def main() -> None:
    server = ThreadingHTTPServer(("0.0.0.0", 8888), EgressProxyHandler)

    def _handle_shutdown(_signum, _frame) -> None:
        logger.info("Egress proxy shutting down gracefully")
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, _handle_shutdown)
    signal.signal(signal.SIGINT, _handle_shutdown)
    logger.info("Egress proxy listening on :8888")
    server.serve_forever()


if __name__ == "__main__":
    main()
