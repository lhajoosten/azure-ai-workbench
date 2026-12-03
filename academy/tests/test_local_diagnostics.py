"""Prove the redacted support contract against isolated on-disk databases."""

from __future__ import annotations

import json
import sqlite3
import tempfile
import unittest
from typing import override
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from test_backend import serve

from github_auth import GitHubAuth, OAuthConfig, TokenGrant, UserIdentity
from local_diagnostics import sqlite_readiness, support_summary


class NetworkForbidden:
    """Fail the test if diagnostics calls an OAuth transport method."""

    def exchange(self, config: OAuthConfig, code: str, verifier: str) -> TokenGrant:
        raise AssertionError("diagnostics must not attempt GitHub authorization")

    def get_user(self, token: str) -> UserIdentity:
        raise AssertionError("diagnostics must not fetch GitHub identity")


class LocalDiagnosticsTests(unittest.TestCase):
    @override
    def setUp(self) -> None:
        tree = tempfile.TemporaryDirectory()
        self.addCleanup(tree.cleanup)
        base = Path(tree.name)
        self.db = base / "progress ? # details.sqlite3"
        self.static = base / "dist"
        self.static.mkdir()

    def test_existing_health_and_guarded_ready_summary(self) -> None:
        """Keep health stable; deny foreign/unguarded probes and never expose saved data."""
        with serve(self.db, self.static) as req:
            self.assertEqual(req("GET", "/api/health")[1], {"backend": "ai200-fox"})
            self.assertEqual(
                req(
                    "PUT", "/api/progress", {"revision": 0, "state": {"private": "LEARNER_CANARY"}}
                )[0],
                200,
            )
            for headers in [
                {"X-Academy-Client": ""},
                {"Host": "foreign.example"},
                {"Origin": "https://foreign.example"},
            ]:
                response = req("GET", "/api/diagnostics", headers=headers)
                self.assertEqual(response[0], 403)
                self.assertEqual(response[2]["cache-control"], "no-store")
            status, body, headers = req("GET", "/api/diagnostics")
            self.assertEqual(status, 200)
            self.assertEqual(headers["cache-control"], "no-store")
            self.assertEqual(
                body,
                {
                    "schemaVersion": 1,
                    "backend": "ai200-fox",
                    "readiness": "ready",
                    "sqlite": {"readable": True, "integrity": "ok"},
                    "capabilities": {"git": False, "githubSignIn": False},
                },
            )
            text = json.dumps(body)
            self.assertNotIn("LEARNER_CANARY", text)
            self.assertNotIn(str(self.db), text)

    def test_opt_in_oauth_flag_does_not_attempt_connection(self) -> None:
        """Configured GitHub sign-in is a local capability, independent of Git."""

        def factory(port: int) -> GitHubAuth:
            return GitHubAuth(
                OAuthConfig("fixture_client", "private_secret", port), NetworkForbidden()
            )

        with serve(self.db, self.static, factory) as req:
            status, body, _ = req("GET", "/api/diagnostics")
            self.assertEqual(status, 200)
            assert isinstance(body, dict)
            self.assertEqual(body["capabilities"], {"git": False, "githubSignIn": True})
            self.assertNotIn("private_secret", json.dumps(body))

    def test_capability_flags_project_independently(self) -> None:
        """A missing integration does not make an otherwise working local server degraded."""
        ready = support_summary(
            {"readable": True, "integrity": "ok"},
            git_enabled=True,
            github_enabled=False,
        )
        self.assertEqual(ready["capabilities"], {"git": True, "githubSignIn": False})
        self.assertEqual(ready["readiness"], "ready")
        degraded = support_summary(
            {"readable": False, "integrity": "failed"},
            git_enabled=True,
            github_enabled=True,
        )
        self.assertEqual(degraded["capabilities"], {"git": True, "githubSignIn": True})
        self.assertEqual(degraded["readiness"], "degraded")

    def test_unavailable_missing_schema_and_known_corruption(self) -> None:
        """A missing database is not created and invalid database bytes are known failure."""
        self.assertEqual(sqlite_readiness(self.db), {"readable": False, "integrity": "unavailable"})
        self.assertFalse(self.db.exists())
        with closing(sqlite3.connect(self.db)) as db:
            db.execute("CREATE TABLE unrelated (detail TEXT)")
            db.commit()
        self.assertEqual(sqlite_readiness(self.db), {"readable": False, "integrity": "unavailable"})
        self.db.write_bytes(b"this is not SQLite" * 100)
        self.assertEqual(sqlite_readiness(self.db), {"readable": False, "integrity": "failed"})

    def test_busy_db_and_size_budget_do_not_report_unknown_as_ok(self) -> None:
        """A lock or capped integrity check must never look like definitive healthy proof."""
        with serve(self.db, self.static) as req, closing(sqlite3.connect(self.db)) as hold:
            hold.execute("BEGIN EXCLUSIVE")
            _, body, _ = req("GET", "/api/diagnostics")
            assert isinstance(body, dict)
            self.assertEqual(body["sqlite"], {"readable": False, "integrity": "unavailable"})
            self.assertEqual(body["readiness"], "degraded")
            hold.rollback()
            with patch("local_diagnostics._INTEGRITY_MAX_BYTES", 0):
                self.assertEqual(
                    sqlite_readiness(self.db), {"readable": True, "integrity": "unavailable"}
                )
