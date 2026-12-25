"""Local API security guards (mission §6.1).

The host only listens on loopback. On top of that:
- `Host` header must be a loopback name or IP with the server port (defeats DNS rebinding:
  a malicious site resolving evil.example to 127.0.0.1 sends `Host: evil.example`).
- Browser requests carrying an `Origin` header must come from the same origin
  (http://localhost:<port>, http://127.0.0.1:<port>); cross-site `fetch`/WebSocket from
  other websites is rejected with 403.
- Mutating requests (POST/PUT/PATCH/DELETE) and WebSocket connections must carry the
  session token in `X-Avakit-Token` (REST) or `?token=` (WebSocket). The token is generated
  per server start (or taken from AVAKIT_TOKEN) and printed by run.sh; this stops other local
  users/processes and stray browser requests from driving the API.
"""
from __future__ import annotations

import hmac
import os
import secrets
from urllib.parse import urlsplit

LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "::1", "[::1]"}


def new_token() -> str:
    return secrets.token_urlsafe(32)


def token_from_env() -> str | None:
    t = os.environ.get("AVAKIT_TOKEN")
    return t if t else None


def host_header_allowed(host_header: str | None, port: int) -> bool:
    if not host_header:
        return False
    host = host_header.strip().lower()
    # allow optional port
    if host.startswith("["):  # IPv6 literal [::1]:8765
        end = host.find("]")
        name, rest = host[: end + 1], host[end + 1 :]
    elif ":" in host:
        name, _, _ = host.partition(":")
        rest = ":" + host.partition(":")[2]
    else:
        name, rest = host, ""
    if name not in LOOPBACK_HOSTS:
        return False
    if rest:
        p = rest[1:]
        return p == str(port)
    return True


def origin_allowed(origin: str | None, port: int) -> bool:
    if origin is None:
        return True  # non-browser clients (curl, tests) have no Origin
    try:
        u = urlsplit(origin)
    except ValueError:
        return False
    if u.scheme not in ("http", "https") or not u.hostname:
        return False
    host = u.hostname.lower()
    if host not in LOOPBACK_HOSTS:
        return False
    if u.port is not None and u.port != port:
        return False
    return True


def token_valid(expected: str | None, provided: str | None) -> bool:
    if expected is None:
        return True  # token disabled (tests only)
    if not provided:
        return False
    return hmac.compare_digest(expected, provided)
