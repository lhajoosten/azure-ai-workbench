"""Prove the local GitHub App OAuth transaction entirely with synthetic data."""

from __future__ import annotations

import base64
import concurrent.futures
import hashlib
import threading
import unittest
from typing import override
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from github_auth import (
    MAX_PENDING,
    PENDING_TTL,
    SESSION_TTL,
    GitHubAuth,
    GitHubHTTP,
    OAuthConfig,
    OAuthError,
    StartResult,
    TokenGrant,
    UserIdentity,
)

CONFIG = OAuthConfig("test_client_id", "synthetic_client_secret")
TOKEN = "ghu_synthetic_test_token"
REDIRECT = "http://127.0.0.1:8765/api/github/callback"


class FakeProvider:
    """Capture outbound input, return only tests' synthetic OAuth results."""

    def __init__(self) -> None:
        self.exchanges: list[tuple[str, str, str]] = []
        self.reads: list[str] = []
        self.account: UserIdentity = {"login": "LHAJoosten", "id": 42}
        self.expiry = 28_800
        self.fail = False

    def exchange(self, config: OAuthConfig, code: str, verifier: str) -> TokenGrant:
        self.exchanges.append((config.callback_uri, code, verifier))
        if self.fail:
            raise OAuthError("github_provider_unavailable", 502)
        return TokenGrant(TOKEN, self.expiry)

    def get_user(self, token: str) -> UserIdentity:
        self.reads.append(token)
        return self.account.copy()


class TestClock:
    """Move non-wall-clock time deliberately in expiry tests."""

    def __init__(self) -> None:
        self.value = 100.0

    def __call__(self) -> float:
        return self.value


def params(start: StartResult) -> dict[str, list[str]]:
    return parse_qs(urlsplit(start.authorization_url).query)


class AuthTests(unittest.TestCase):
    @override
    def setUp(self) -> None:
        self.clock = TestClock()
        self.provider = FakeProvider()
        self.auth = GitHubAuth(CONFIG, self.provider, self.clock)

    def test_explicit_config_and_generated_callback(self) -> None:
        self.assertIsNone(OAuthConfig.from_env(8765, {}))
        with self.assertRaisesRegex(OAuthError, "github_auth_invalid_config"):
            OAuthConfig.from_env(8765, {"ACADEMY_GITHUB_CLIENT_ID": "test_only_client"})
        self.assertEqual(CONFIG.callback_uri, REDIRECT)
        self.assertNotIn(CONFIG.client_secret, repr(CONFIG))

    def test_pkce_cookie_identity_and_disconnect(self) -> None:
        start = self.auth.start()
        p = params(start)
        url = urlsplit(start.authorization_url)
        self.assertEqual(
            (url.scheme, url.netloc, url.path), ("https", "github.com", "/login/oauth/authorize")
        )
        self.assertEqual(p["redirect_uri"], [REDIRECT])
        self.assertEqual(p["code_challenge_method"], ["S256"])
        self.assertEqual(p["scope"], ["offline_access"])
        self.assertNotEqual(p["state"][0], start.browser_nonce)
        self.assertNotIn(start.browser_nonce, start.authorization_url)
        self.assertNotIn(CONFIG.client_secret, start.authorization_url)
        result = self.auth.complete(p["state"][0], start.browser_nonce, "synthetic_code")
        redirect, code, verifier = self.provider.exchanges[0]
        expected = (
            base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
            .decode()
            .rstrip("=")
        )
        self.assertEqual((redirect, code), (REDIRECT, "synthetic_code"))
        self.assertEqual(p["code_challenge"], [expected])
        self.assertNotIn(verifier, start.authorization_url)
        self.assertEqual(self.provider.reads, [TOKEN])
        self.assertEqual(result.identity, {"login": "LHAJoosten", "id": 42})
        self.assertEqual(result.expires_in, SESSION_TTL)
        result.identity["id"] = 99
        self.assertEqual(self.auth.status(result.session_id), {"login": "LHAJoosten", "id": 42})
        self.auth.disconnect(result.session_id)
        self.assertIsNone(self.auth.status(result.session_id))

    def test_cookie_mismatch_replay_and_denial(self) -> None:
        first, second = self.auth.start(), self.auth.start()
        state = params(first)["state"][0]
        with self.assertRaisesRegex(OAuthError, "github_callback_invalid"):
            self.auth.complete(state, second.browser_nonce, "valid_format_but_unbound")
        self.assertFalse(self.provider.exchanges)
        with self.assertRaisesRegex(OAuthError, "github_authorization_denied"):
            self.auth.complete(state, first.browser_nonce, None, denied=True)
        with self.assertRaisesRegex(OAuthError, "github_callback_invalid"):
            self.auth.complete(state, first.browser_nonce, "replay")
        self.assertFalse(self.provider.exchanges)

    def test_expiries_and_capacity(self) -> None:
        attempts = [self.auth.start() for _ in range(MAX_PENDING)]
        with self.assertRaisesRegex(OAuthError, "github_auth_busy"):
            self.auth.start()
        old = attempts[0]
        self.clock.value += PENDING_TTL
        with self.assertRaisesRegex(OAuthError, "github_callback_invalid"):
            self.auth.complete(params(old)["state"][0], old.browser_nonce, "expired")
        start = self.auth.start()
        self.provider.expiry = 30
        sess = self.auth.complete(params(start)["state"][0], start.browser_nonce, "valid")
        self.assertEqual(sess.expires_in, 30)
        self.clock.value += 30
        self.assertIsNone(self.auth.status(sess.session_id))

    def test_provider_error_wrong_account_and_bad_code_cannot_replay(self) -> None:
        for code, error in (
            ("bad&code", "github_callback_invalid"),
            ("valid", "github_wrong_account"),
            ("valid", "github_provider_unavailable"),
        ):
            self.provider.account = {"login": "other", "id": 9}
            self.provider.fail = error == "github_provider_unavailable"
            start = self.auth.start()
            state = params(start)["state"][0]
            with self.assertRaisesRegex(OAuthError, error):
                self.auth.complete(state, start.browser_nonce, code)
            with self.assertRaisesRegex(OAuthError, "github_callback_invalid"):
                self.auth.complete(state, start.browser_nonce, "valid")

    def test_atomic_replay_under_parallel_callbacks(self) -> None:
        start = self.auth.start()
        state = params(start)["state"][0]
        simultaneous = threading.Barrier(6)

        def finish() -> str:
            simultaneous.wait(timeout=3)
            try:
                self.auth.complete(state, start.browser_nonce, "synthetic")
                return "accepted"
            except OAuthError as error:
                return error.code

        with concurrent.futures.ThreadPoolExecutor(6) as pool:
            outcomes = list(pool.map(lambda _ignored: finish(), range(6)))
        self.assertEqual(outcomes.count("accepted"), 1)
        self.assertEqual(outcomes.count("github_callback_invalid"), 5)
        self.assertEqual(len(self.provider.exchanges), 1)


class TransportTests(unittest.TestCase):
    def test_never_follows_redirects(self) -> None:
        with patch("github_auth.http.client.HTTPSConnection") as https:
            conn = https.return_value
            conn.getresponse.return_value.status = 302
            conn.getresponse.return_value.getheader.return_value = "https://not-github.example"
            with self.assertRaisesRegex(OAuthError, "github_provider_rejected"):
                GitHubHTTP().exchange(CONFIG, "synthetic", "verifier")
            https.assert_called_once()
            self.assertEqual(https.call_args.args[0], "github.com")
            conn.request.assert_called_once()
            self.assertEqual(conn.request.call_args.args, ("POST", "/login/oauth/access_token"))
            self.assertNotIn(CONFIG.client_secret, str(conn.request.call_args.args))
            self.assertIn(
                b"client_secret=synthetic_client_secret", conn.request.call_args.kwargs["body"]
            )
            conn.close.assert_called_once()

    def test_provider_sanitizes_errors_and_rejects_nonexpiring_grants(self) -> None:
        with patch.object(
            GitHubHTTP, "_request", return_value={"token_type": "bearer", "access_token": TOKEN}
        ):
            with self.assertRaisesRegex(OAuthError, "^github_token_not_accepted$"):
                GitHubHTTP().exchange(CONFIG, "synthetic", "verifier")
        with patch.object(GitHubHTTP, "_request", return_value={"login": "lhajoosten", "id": True}):
            with self.assertRaisesRegex(OAuthError, "^github_identity_invalid$"):
                GitHubHTTP().get_user(TOKEN)
        with patch("github_auth.http.client.HTTPSConnection") as https:
            https.return_value.getresponse.side_effect = TimeoutError(
                "fixture secret must not escape"
            )
            with self.assertRaisesRegex(OAuthError, "^github_provider_unavailable$"):
                GitHubHTTP().get_user(TOKEN)


if __name__ == "__main__":
    unittest.main()
