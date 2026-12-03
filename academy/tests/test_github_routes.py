"""Prove the optional GitHub callback over HTTP with a synthetic provider."""

from __future__ import annotations

import tempfile
import unittest
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

from github_auth import GitHubAuth, OAuthConfig
from github_routes import NONCE_COOKIE, SESSION_COOKIE
from test_backend import serve
from test_github_auth import TOKEN, FakeProvider


class GitHubRoutesTests(unittest.TestCase):
    def test_disabled_default_and_foreign_origin(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with serve(root / "state.sqlite3", root) as request:
                status, payload, _ = request("GET", "/api/github/status")
                self.assertEqual((status, payload), (200, {"configured": False, "identity": None}))
                self.assertEqual(request("POST", "/api/github/start")[0], 404)
                self.assertEqual(
                    request(
                        "POST", "/api/github/start", headers={"Origin": "https://example.invalid"}
                    )[0],
                    403,
                )

    def test_loopback_authorization_callback_and_disconnect(self) -> None:
        provider = FakeProvider()
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with serve(
                root / "state.sqlite3",
                root,
                lambda port: GitHubAuth(
                    OAuthConfig("test_client_id", "synthetic_client_secret", port), provider
                ),
            ) as request:
                status, payload, headers = request("POST", "/api/github/start")
                self.assertEqual(status, 200)
                self.assertEqual(headers["cache-control"], "no-store")
                self.assertEqual(headers["referrer-policy"], "no-referrer")
                assert isinstance(payload, dict)
                address = payload["authorizationUrl"]
                assert isinstance(address, str)
                params = parse_qs(urlsplit(address).query)
                cookie: SimpleCookie = SimpleCookie()
                cookie.load(headers["Set-Cookie"])
                self.assertTrue(cookie[NONCE_COOKIE]["httponly"])
                self.assertEqual(cookie[NONCE_COOKIE]["path"], "/api/github/callback")
                callback = "/api/github/callback?" + urlencode(
                    {"state": params["state"][0], "code": "synthetic_code"}
                )
                self.assertEqual(request("GET", callback, headers={"X-Academy-Client": ""})[0], 400)
                callback_headers = {
                    "X-Academy-Client": "",
                    "Cookie": f"{NONCE_COOKIE}={cookie[NONCE_COOKIE].value}",
                }
                status, body, headers = request("GET", callback, headers=callback_headers)
                self.assertEqual(status, 303)
                self.assertEqual(headers["location"], "/#workbench")
                self.assertNotIn(TOKEN, f"{body!r} {headers!r}")
                returned: SimpleCookie = SimpleCookie()
                returned.load(headers["Set-Cookie"])
                self.assertTrue(returned[SESSION_COOKIE]["httponly"])
                self.assertEqual(returned[SESSION_COOKIE]["path"], "/api/github")
                self.assertEqual(request("GET", callback, headers=callback_headers)[0], 400)
                session = {"Cookie": f"{SESSION_COOKIE}={returned[SESSION_COOKIE].value}"}
                self.assertEqual(
                    request("GET", "/api/github/status", headers=session)[1],
                    {"configured": True, "identity": {"login": "LHAJoosten", "id": 42}},
                )
                self.assertEqual(
                    request(
                        "GET", "/api/github/status", headers={**session, "X-Academy-Client": ""}
                    )[0],
                    403,
                )
                self.assertEqual(request("POST", "/api/github/disconnect", headers=session)[0], 200)
                self.assertEqual(
                    request("GET", "/api/github/status", headers=session)[1],
                    {"configured": True, "identity": None},
                )
                self.assertEqual(len(provider.exchanges), 1)
