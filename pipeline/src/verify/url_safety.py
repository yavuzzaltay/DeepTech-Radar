"""SSRF checks for outbound website verification."""

from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlsplit

import httpx

MAX_TIMEOUT_SECONDS = 8.0
MAX_REDIRECTS = 3
MAX_BODY_BYTES = 2_000_000
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
)
_CGNAT = ipaddress.ip_network("100.64.0.0/10")


class UnsafeUrlError(ValueError):
    pass


def _reject_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> None:
    if (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    ):
        raise UnsafeUrlError(f"blocked address {ip}")
    if isinstance(ip, ipaddress.IPv4Address) and ip in _CGNAT:
        raise UnsafeUrlError(f"blocked cgnat address {ip}")


def assert_public_host(host: str) -> None:
    normalized = host.strip().lower().rstrip(".")
    if not normalized or normalized in {"localhost", "localhost.localdomain"}:
        raise UnsafeUrlError("blocked host")
    if normalized.endswith(".local") or normalized.endswith(".internal") or normalized.endswith(".localhost"):
        raise UnsafeUrlError("blocked host suffix")
    try:
        literal = ipaddress.ip_address(normalized)
    except ValueError:
        literal = None
    if literal is not None:
        _reject_ip(literal)
        return
    try:
        infos = socket.getaddrinfo(normalized, None)
    except socket.gaierror as exc:
        raise UnsafeUrlError(f"dns failed for {normalized}") from exc
    if not infos:
        raise UnsafeUrlError(f"dns empty for {normalized}")
    for info in infos:
        _reject_ip(ipaddress.ip_address(info[4][0]))


def validate_request_url(url: str) -> str:
    parts = urlsplit(url.strip())
    if parts.scheme not in {"http", "https"}:
        raise UnsafeUrlError("scheme not allowed")
    if parts.username or parts.password:
        raise UnsafeUrlError("credentials in URL")
    if not parts.hostname:
        raise UnsafeUrlError("missing host")
    assert_public_host(parts.hostname)
    return url.strip()


class GuardedTransport(httpx.AsyncHTTPTransport):
    """Re-check the destination address on every hop, including redirects."""

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        host = request.url.host
        if host:
            assert_public_host(host)
        return await super().handle_async_request(request)
