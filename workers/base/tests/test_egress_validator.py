"""Unit tests for SSRF egress validator."""

import pytest
from workers.base.egress_validator import (
    validate_url,
    validate_host,
    resolve_dns,
    check_redirect_hop,
    SSRFSafeHttpClient,
    SSRFError,
    ALLOWED_SCHEMES,
    ABNORMAL_PORTS,
)
import socket
from unittest.mock import patch, MagicMock


class TestValidateUrl:
    """Tests for URL validation."""

    def test_valid_https_url(self):
        with patch("workers.base.egress_validator.resolve_dns", return_value=["93.184.216.34"]):
            scheme, host, ips, port = validate_url("https://example.com")
        assert scheme == "https"
        assert host == "example.com"
        assert port == 443
        assert len(ips) > 0

    def test_valid_http_url(self):
        with patch("workers.base.egress_validator.resolve_dns", return_value=["93.184.216.34"]):
            scheme, host, ips, port = validate_url("http://example.com")
        assert scheme == "http"
        assert port == 80

    def test_invalid_scheme(self):
        with pytest.raises(SSRFError, match="Invalid scheme"):
            validate_url("ftp://example.com")

    def test_invalid_scheme_file(self):
        with pytest.raises(SSRFError, match="Invalid scheme"):
            validate_url("file:///etc/passwd")

    def test_embedded_credentials(self):
        with pytest.raises(SSRFError, match="Embedded credentials"):
            validate_url("http://user:pass@example.com")

    def test_missing_hostname(self):
        with pytest.raises(SSRFError, match="Missing hostname"):
            validate_url("http://")

    def test_abnormal_ports(self):
        for port in ABNORMAL_PORTS:
            with pytest.raises(SSRFError, match="Abnormal port"):
                validate_url(f"http://example.com:{port}/")

    def test_private_ip_rfc1918_10(self):
        with pytest.raises(SSRFError, match="Blocked IP"):
            validate_url("http://10.0.0.1")

    def test_private_ip_rfc1918_172(self):
        with pytest.raises(SSRFError, match="Blocked IP"):
            validate_url("http://172.16.0.1")

    def test_private_ip_rfc1918_192(self):
        with pytest.raises(SSRFError, match="Blocked IP"):
            validate_url("http://192.168.1.1")

    def test_loopback_ipv4(self):
        with pytest.raises(SSRFError, match="Blocked IP"):
            validate_url("http://127.0.0.1")

    def test_loopback_ipv6(self):
        with pytest.raises(SSRFError, match="Blocked IP"):
            validate_url("http://[::1]")

    def test_link_local(self):
        with pytest.raises(SSRFError, match="Blocked IP"):
            validate_url("http://169.254.0.1")

    def test_metadata_ip(self):
        with pytest.raises(SSRFError, match="Blocked IP"):
            validate_url("http://169.254.169.254")

    def test_multicast(self):
        with pytest.raises(SSRFError, match="Blocked IP"):
            validate_url("http://224.0.0.1")

    def test_reserved_ip(self):
        with pytest.raises(SSRFError, match="Blocked IP"):
            validate_url("http://240.0.0.1")

    def test_ipv4_mapped_ipv6(self):
        with pytest.raises(SSRFError, match="Blocked IP"):
            validate_url("http://[::ffff:10.0.0.1]")

    def test_nat64_public_ipv4_allowed(self):
        with patch(
            "workers.base.egress_validator.resolve_dns",
            return_value=["216.198.79.1", "64:ff9b::d8c6:4f01"],
        ):
            scheme, host, ips, port = validate_url("https://raghulraja.is-a.dev/")
        assert scheme == "https"
        assert host == "raghulraja.is-a.dev"
        assert port == 443
        assert "216.198.79.1" in ips

    def test_nat64_private_or_metadata_blocked(self):
        for bad_nat64 in ("64:ff9b::10.0.0.1", "64:ff9b::169.254.169.254", "64:ff9b::127.0.0.1"):
            with patch("workers.base.egress_validator.resolve_dns", return_value=[bad_nat64]):
                with pytest.raises(SSRFError, match="Blocked IP"):
                    validate_url("https://evil.example/")


class TestResolveDns:
    """Tests for DNS resolution."""

    @patch("socket.getaddrinfo")
    def test_resolve_dns_returns_ips(self, mock_getaddrinfo):
        mock_getaddrinfo.return_value = [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 80)),
        ]
        ips = resolve_dns("example.com")
        assert "93.184.216.34" in ips

    @patch("socket.getaddrinfo")
    def test_resolve_dns_failure(self, mock_getaddrinfo):
        mock_getaddrinfo.side_effect = socket.gaierror("Name does not resolve")
        ips = resolve_dns("nonexistent.domain.invalid")
        assert ips == []

class TestCheckRedirectHop:
    """Tests for redirect hop validation."""

    @patch("workers.base.egress_validator.validate_url")
    def test_safe_redirect_same_ip(self, mock_validate):
        mock_validate.return_value = ("https", "example.com", ["93.184.216.34"], 443)
        result = check_redirect_hop("https://example.com/page", ["93.184.216.34"])
        assert result is True

    @patch("workers.base.egress_validator.validate_url")
    def test_dns_rebinding_redirect_blocked(self, mock_validate):
        mock_validate.return_value = ("https", "example.com", ["10.0.0.1"], 443)
        result = check_redirect_hop("https://example.com/page", ["93.184.216.34"])
        assert result is False

    @patch("workers.base.egress_validator.validate_url")
    def test_redirect_to_private_ip_blocked(self, mock_validate):
        mock_validate.return_value = ("https", "internal", ["192.168.1.1"], 443)
        result = check_redirect_hop("https://internal/page", ["93.184.216.34"])
        assert result is False

    @patch("workers.base.egress_validator.validate_url")
    def test_redirect_to_metadata_ip_blocked(self, mock_validate):
        mock_validate.return_value = ("https", "evil.com", ["169.254.169.254"], 443)
        result = check_redirect_hop("https://evil.com/metadata", ["93.184.216.34"])
        assert result is False

    @patch("workers.base.egress_validator.validate_url")
    def test_invalid_redirect_url_blocked(self, mock_validate):
        mock_validate.side_effect = SSRFError("Blocked IP")
        result = check_redirect_hop("http://10.0.0.1", ["93.184.216.34"])
        assert result is False

    @patch("workers.base.egress_validator.validate_url")
    def test_redirect_multiple_pinned_ips(self, mock_validate):
        mock_validate.return_value = ("https", "example.com", ["10.0.0.1", "93.184.216.34"], 443)
        result = check_redirect_hop("https://example.com/page", ["93.184.216.34", "1.2.3.4"])
        assert result is True


class TestSSRFSafeHttpClient:
    """Tests for SSRFSafeHttpClient."""

    @patch("workers.base.egress_validator.validate_url")
    @patch("workers.base.egress_validator.check_redirect_hop")
    def test_client_initialization(self, mock_check_redirect, mock_validate):
        mock_validate.return_value = ("https", "example.com", ["93.184.216.34"], 443)
        client = SSRFSafeHttpClient(max_redirects=5, max_response_size_mb=5, timeout=30.0)
        assert client.max_redirects == 5
        assert client.max_response_size == 5 * 1024 * 1024
        assert client.timeout == 30.0