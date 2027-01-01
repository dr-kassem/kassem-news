"""Guard server-side HTTP fetches against SSRF (private/metadata hosts & redirects)."""
from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urljoin, urlsplit

import httpx


class UnsafeUrlError(ValueError):
    """Raised when a URL is not an allowed public HTTP(S) destination."""


_MAX_REDIRECTS = 5
_REDIRECT_STATUSES = frozenset({301, 302, 303, 307, 308})


def _ip_is_public(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_public_url(url: str) -> str:
    """Validate scheme, credentials, port and resolved addresses of an outbound URL."""
    try:
        parts = urlsplit(url)
    except ValueError as exc:
        raise UnsafeUrlError("invalid URL") from exc
    if parts.scheme.lower() not in ("http", "https"):
        raise UnsafeUrlError("only http/https are allowed")
    if parts.username or parts.password:
        raise UnsafeUrlError("URL credentials are not allowed")
    host = parts.hostname
    if not host:
        raise UnsafeUrlError("missing hostname")
    host = host.rstrip(".")
    if host.lower() in ("localhost", "metadata.google.internal") or host.endswith(".localhost"):
        raise UnsafeUrlError("internal hostname is not allowed")
    try:
        port = parts.port or (443 if parts.scheme.lower() == "https" else 80)
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (socket.gaierror, ValueError) as exc:
        raise UnsafeUrlError("could not resolve hostname") from exc
    if not infos or not all(_ip_is_public(info[4][0]) for info in infos):
        raise UnsafeUrlError("private or reserved destination is not allowed")
    return url


def safe_get(client: httpx.Client, url: str, headers: dict | None = None) -> httpx.Response:
    """Perform GET with explicit, validated redirect handling (no implicit SSRF)."""
    current = url
    for _ in range(_MAX_REDIRECTS + 1):
        validate_public_url(current)
        response = client.get(current, headers=headers, follow_redirects=False)
        if response.status_code not in _REDIRECT_STATUSES:
            return response
        location = response.headers.get("location")
        if not location:
            return response
        current = urljoin(str(response.url), location)
    raise UnsafeUrlError("too many redirects")
