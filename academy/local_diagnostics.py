"""Produce a redacted local support summary without reading learner data.

The SQLite probe opens the database read-only and gives each check a small lock,
wall-clock and virtual-machine budget. Optional capabilities only report whether
their local adapters were enabled; this module never invokes Git or GitHub.
"""

from __future__ import annotations

import sqlite3
import time
from contextlib import closing
from pathlib import Path
from typing import Final, Literal, TypedDict

BACKEND_NAME: Final = "ai200-fox"
_LOCK_TIMEOUT: Final = 0.075
_QUERY_BUDGET: Final = 0.1
_QUERY_STEPS: Final = 50_000
_INTEGRITY_MAX_BYTES: Final = 16 * 1024 * 1024


class SQLiteReadiness(TypedDict):
    """Distinguish readable schema, known corruption, and unverified integrity."""

    readable: bool
    integrity: Literal["ok", "failed", "unavailable"]


class LocalCapabilities(TypedDict):
    """Report opt-in configuration rather than claiming external connectivity."""

    git: bool
    githubSignIn: bool


class LocalDiagnostics(TypedDict):
    """Versioned allowlist of support fields safe to display or copy."""

    schemaVersion: Literal[1]
    backend: Literal["ai200-fox"]
    readiness: Literal["ready", "degraded"]
    sqlite: SQLiteReadiness
    capabilities: LocalCapabilities


def sqlite_readiness(path: Path) -> SQLiteReadiness:
    """Verify schema readability and, within the budget, SQLite structural integrity."""
    readable = False
    try:
        # Use the URI form so repository paths with spaces, '?' or '#' work.
        uri = path.absolute().as_uri() + "?mode=ro"
        with closing(sqlite3.connect(uri, uri=True, timeout=_LOCK_TIMEOUT)) as conn:
            deadline = time.monotonic() + _QUERY_BUDGET
            steps = _QUERY_STEPS

            def check_budget() -> int:
                """Interrupt scans without retaining or exposing SQLite error text."""
                nonlocal steps
                steps -= 1000
                return int(steps <= 0 or time.monotonic() >= deadline)

            conn.set_progress_handler(check_budget, 1000)
            # Prepare the real schema projection but never return any learner row.
            conn.execute("SELECT revision, state FROM progress WHERE 0").fetchone()
            readable = True
            if path.stat().st_size > _INTEGRITY_MAX_BYTES:
                return {"readable": True, "integrity": "unavailable"}
            ok = conn.execute("PRAGMA quick_check(1)").fetchone() == ("ok",)
            return {"readable": True, "integrity": "ok" if ok else "failed"}
    except sqlite3.Error as err:
        code = getattr(err, "sqlite_errorcode", None)
        corrupt = isinstance(code, int) and code & 0xFF in (
            sqlite3.SQLITE_CORRUPT,
            sqlite3.SQLITE_NOTADB,
        )
        return {"readable": readable, "integrity": "failed" if corrupt else "unavailable"}
    except (OSError, ValueError):
        return {"readable": readable, "integrity": "unavailable"}


def support_summary(
    sqlite: SQLiteReadiness,
    *,
    git_enabled: bool,
    github_enabled: bool,
) -> LocalDiagnostics:
    """Project exactly the versioned public fields, even if a caller has extra values."""
    return {
        "schemaVersion": 1,
        "backend": BACKEND_NAME,
        "readiness": "ready" if sqlite["readable"] and sqlite["integrity"] == "ok" else "degraded",
        "sqlite": {"readable": sqlite["readable"], "integrity": sqlite["integrity"]},
        "capabilities": {"git": git_enabled, "githubSignIn": github_enabled},
    }
