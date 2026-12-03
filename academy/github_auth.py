"""Opt-in GitHub App authorization for the local Academy.

The UI supplies an opaque cookie and callback parameters; a one-use in-memory
transaction binds those to a PKCE verifier. The only provider calls are fixed
HTTPS endpoints for token exchange and the authenticated GitHub identity.
Tokens are never returned to the browser or written to disk. This module does
not install an app or use the token for local Git, content APIs, or repository
writes.
"""

from __future__ import annotations

import base64
import hashlib
import http.client
import json
import os
import re
import secrets
import ssl
import threading
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Final, Protocol, TypedDict
from urllib.parse import urlencode

CALLBACK_PATH: Final = "/api/github/callback"
PENDING_TTL: Final = 600
SESSION_TTL: Final = 3600
MAX_PENDING: Final = 8
MAX_SESSIONS: Final = 8
MAX_RESPONSE: Final = 64 * 1024
HTTP_TIMEOUT: Final = 7.0

_AUTHORIZE: Final = "https://github.com/login/oauth/authorize"
_CLIENT: Final = re.compile(r"[A-Za-z0-9._-]{8,256}\Z", re.ASCII)
_LOGIN: Final = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\Z", re.ASCII)
_NONCE: Final = re.compile(r"[A-Za-z0-9_-]{43}\Z", re.ASCII)
_CODE: Final = re.compile(r"[A-Za-z0-9._~-]{1,512}\Z", re.ASCII)
_BEARER: Final = re.compile(r"ghu_[A-Za-z0-9_]{12,500}\Z", re.ASCII)


class OAuthError(ValueError):
    """Expose a stable error code without provider details or credentials."""

    def __init__(self, code: str, status: int = 400) -> None:
        super().__init__(code)
        self.code = code
        self.status = status


@dataclass(frozen=True)
class OAuthConfig:
    client_id: str
    client_secret: str = field(repr=False)
    port: int = 8765
    expected_login: str = "lhajoosten"

    def __post_init__(self) -> None:
        if (
            not _CLIENT.fullmatch(self.client_id)
            or not _CLIENT.fullmatch(self.client_secret)
            or type(self.port) is not int
            or not 1 <= self.port <= 65535
            or not _LOGIN.fullmatch(self.expected_login)
        ):
            raise OAuthError("github_auth_invalid_config")

    @property
    def callback_uri(self) -> str:
        """Generate the one permitted callback, never from untrusted Host or URL input."""
        return f"http://127.0.0.1:{self.port}{CALLBACK_PATH}"

    @classmethod
    def from_env(cls, port: int, environ: Mapping[str, str] | None = None) -> OAuthConfig | None:
        """Leave the capability off unless both explicit GitHub App values are configured."""
        env = os.environ if environ is None else environ
        client_id = env.get("ACADEMY_GITHUB_CLIENT_ID", "")
        secret = env.get("ACADEMY_GITHUB_CLIENT_SECRET", "")
        if not client_id and not secret:
            return None
        return cls(client_id, secret, port, env.get("ACADEMY_GITHUB_EXPECTED_LOGIN", "lhajoosten"))


class UserIdentity(TypedDict):
    """Least-privilege identity view after reading the authenticated /user."""

    login: str
    id: int


@dataclass(frozen=True)
class StartResult:
    authorization_url: str
    browser_nonce: str = field(repr=False)


@dataclass(frozen=True)
class LoginResult:
    session_id: str = field(repr=False)
    identity: UserIdentity
    expires_in: int


@dataclass(frozen=True)
class TokenGrant:
    access_token: str = field(repr=False)
    expires_in: int


@dataclass(frozen=True)
class _Pending:
    browser_digest: bytes
    verifier: str = field(repr=False)
    expires_at: float


@dataclass(frozen=True)
class _Session:
    identity: UserIdentity
    expires_at: float


class OAuthTransport(Protocol):
    """Outbound GitHub operations; tests replace the entire provider."""

    def exchange(self, config: OAuthConfig, code: str, verifier: str) -> TokenGrant: ...

    def get_user(self, token: str) -> UserIdentity: ...


def _digest(value: str) -> bytes:
    return hashlib.sha256(value.encode("ascii")).digest()


def _challenge(verifier: str) -> str:
    """Encode the standard PKCE S256 challenge without base64 padding."""
    return base64.urlsafe_b64encode(_digest(verifier)).rstrip(b"=").decode("ascii")


def _object_response(raw: bytes) -> dict[str, object]:
    """Narrow external JSON before interpreting safety-critical fields."""
    try:
        model: object = json.loads(raw)
    except (ValueError, RecursionError):
        raise OAuthError("github_provider_response_invalid", 502) from None
    if not isinstance(model, dict):
        raise OAuthError("github_provider_response_invalid", 502)
    return {key: value for key, value in model.items() if isinstance(key, str)}


class GitHubHTTP:
    """Direct TLS transport without ambient proxies, redirects, or urllib handlers."""

    @staticmethod
    def _request(
        host: str,
        path: str,
        method: str,
        headers: dict[str, str],
        body: bytes | None = None,
    ) -> dict[str, object]:
        if (host, path, method) not in {
            ("github.com", "/login/oauth/access_token", "POST"),
            ("api.github.com", "/user", "GET"),
        }:
            raise OAuthError("github_provider_destination_rejected", 502)

        deadline = time.monotonic() + HTTP_TIMEOUT
        conn = http.client.HTTPSConnection(
            host, timeout=HTTP_TIMEOUT, context=ssl.create_default_context()
        )
        try:
            # HTTPSConnection has no automatic redirects or proxy discovery.
            conn.request(method, path, body=body, headers=headers)
            response = conn.getresponse()
            if response.status != 200:
                raise OAuthError("github_provider_rejected", 502)
            if response.headers.get_content_type() != "application/json":
                raise OAuthError("github_provider_response_invalid", 502)
            length = response.getheader("Content-Length")
            if length is not None and (
                not length.isascii()
                or not length.isdecimal()
                or len(length) > 10
                or int(length) > MAX_RESPONSE
            ):
                raise OAuthError("github_provider_response_invalid", 502)
            data = bytearray()
            while True:
                left = deadline - time.monotonic()
                if left <= 0:
                    raise OAuthError("github_provider_unavailable", 502)
                if conn.sock is not None:
                    conn.sock.settimeout(left)
                chunk = response.read1(min(4096, MAX_RESPONSE + 1 - len(data)))
                if not chunk:
                    break
                data.extend(chunk)
                if len(data) > MAX_RESPONSE:
                    raise OAuthError("github_provider_response_invalid", 502)
            if time.monotonic() > deadline:
                raise OAuthError("github_provider_unavailable", 502)
            return _object_response(bytes(data))
        except (OSError, http.client.HTTPException):
            raise OAuthError("github_provider_unavailable", 502) from None
        finally:
            conn.close()

    def exchange(self, config: OAuthConfig, code: str, verifier: str) -> TokenGrant:
        """Exchange a one-use code; never place the verifier or secret in a URL."""
        body = urlencode(
            {
                "client_id": config.client_id,
                "client_secret": config.client_secret,
                "code": code,
                "redirect_uri": config.callback_uri,
                "code_verifier": verifier,
            }
        ).encode("ascii")
        model = self._request(
            "github.com",
            "/login/oauth/access_token",
            "POST",
            {
                "Accept": "application/json",
                "Content-Type": "application/x-www-form-urlencoded",
                "User-Agent": "AI-200-Academy-local",
            },
            body,
        )
        token = model.get("access_token")
        expiry = model.get("expires_in")
        if (
            model.get("error")
            or model.get("token_type") != "bearer"
            or not isinstance(token, str)
            or not _BEARER.fullmatch(token)
            or type(expiry) is not int
            or not 1 <= expiry <= 28800
        ):
            raise OAuthError("github_token_not_accepted", 502)
        # Discard any refresh token rather than storing or redeeming it.
        return TokenGrant(token, expiry)

    def get_user(self, token: str) -> UserIdentity:
        """Read only the authenticated user; do not solicit profile fields or email."""
        if not _BEARER.fullmatch(token):
            raise OAuthError("github_token_not_accepted", 502)
        model = self._request(
            "api.github.com",
            "/user",
            "GET",
            {
                "Accept": "application/vnd.github+json",
                "Authorization": f"Bearer {token}",
                "X-GitHub-Api-Version": "2026-03-10",
                "User-Agent": "AI-200-Academy-local",
            },
        )
        login, account_id = model.get("login"), model.get("id")
        if (
            not isinstance(login, str)
            or not _LOGIN.fullmatch(login)
            or type(account_id) is not int
            or account_id < 1
        ):
            raise OAuthError("github_identity_invalid", 502)
        return {"login": login, "id": account_id}


class GitHubAuth:
    """Own in-memory one-use authorizations and browser sessions for one local instance."""

    def __init__(
        self,
        config: OAuthConfig,
        transport: OAuthTransport | None = None,
        now: Callable[[], float] = time.monotonic,
    ) -> None:
        self.config = config
        self._transport = GitHubHTTP() if transport is None else transport
        self._now = now
        self._pending: dict[bytes, _Pending] = {}
        self._sessions: dict[bytes, _Session] = {}
        self._lock = threading.Lock()

    def _prune(self, now: float) -> None:
        self._pending = {key: item for key, item in self._pending.items() if item.expires_at > now}
        self._sessions = {
            key: item for key, item in self._sessions.items() if item.expires_at > now
        }

    def start(self) -> StartResult:
        """Create independent state, browser binding, and verifier using system randomness."""
        with self._lock:
            now = self._now()
            self._prune(now)
            if len(self._pending) >= MAX_PENDING:
                raise OAuthError("github_auth_busy", 429)
            state, browser, verifier = (secrets.token_urlsafe(32) for _ in range(3))
            self._pending[_digest(state)] = _Pending(_digest(browser), verifier, now + PENDING_TTL)
        params = urlencode(
            {
                "client_id": self.config.client_id,
                "redirect_uri": self.config.callback_uri,
                "state": state,
                "code_challenge": _challenge(verifier),
                "code_challenge_method": "S256",
                "scope": "offline_access",
                "allow_signup": "false",
            }
        )
        return StartResult(f"{_AUTHORIZE}?{params}", browser)

    def complete(
        self,
        state: str,
        browser_nonce: str,
        code: str | None,
        *,
        denied: bool = False,
    ) -> LoginResult:
        """Consume the transaction before exchange and bind identity to a fresh session."""
        if not _NONCE.fullmatch(state) or not _NONCE.fullmatch(browser_nonce):
            raise OAuthError("github_callback_invalid")
        with self._lock:
            self._prune(self._now())
            digest = _digest(state)
            pending = self._pending.get(digest)
            if pending is None or not secrets.compare_digest(
                pending.browser_digest, _digest(browser_nonce)
            ):
                raise OAuthError("github_callback_invalid")
            del self._pending[digest]
        if denied:
            raise OAuthError("github_authorization_denied", 403)
        if code is None or not _CODE.fullmatch(code):
            raise OAuthError("github_callback_invalid")
        grant_time = self._now()
        grant = self._transport.exchange(self.config, code, pending.verifier)
        user = self._transport.get_user(grant.access_token)
        if user["login"].casefold() != self.config.expected_login.casefold():
            raise OAuthError("github_wrong_account", 403)
        # The token is no longer needed. Keep only the public identity, not even
        # the expiring access token, in the local session.
        expires_at = grant_time + min(grant.expires_in, SESSION_TTL)
        with self._lock:
            now = self._now()
            self._prune(now)
            remaining = int(expires_at - now)
            if now >= pending.expires_at or remaining < 1:
                raise OAuthError("github_callback_invalid")
            if len(self._sessions) >= MAX_SESSIONS:
                raise OAuthError("github_auth_busy", 429)
            sid = secrets.token_urlsafe(32)
            identity: UserIdentity = {"login": user["login"], "id": user["id"]}
            self._sessions[_digest(sid)] = _Session(identity, expires_at)
        return LoginResult(sid, identity.copy(), remaining)

    def status(self, session_id: str | None) -> UserIdentity | None:
        """Return verified cached identity only until this process's session expires."""
        if session_id is None or not _NONCE.fullmatch(session_id):
            return None
        with self._lock:
            self._prune(self._now())
            session = self._sessions.get(_digest(session_id))
            return session.identity.copy() if session is not None else None

    def disconnect(self, session_id: str | None) -> None:
        """Forget the local session without claiming GitHub authorization was revoked."""
        if session_id is None or not _NONCE.fullmatch(session_id):
            return
        with self._lock:
            self._prune(self._now())
            self._sessions.pop(_digest(session_id), None)
