"""Host the Academy and persist progress on the student's own computer.

HTTP handlers enforce the loopback boundary, transform requests into explicitly
typed inputs, and delegate writes to a progress store. The browser owns the
study model; the server persists its bounded JSON snapshot without duplicating
quiz grading or business rules. Nothing here contacts Azure or a remote host.
"""

from __future__ import annotations

import argparse
import asyncio
import ipaddress
import json
import math
import os
import re
import sqlite3
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path
from typing import Final, NoReturn, Protocol, TypedDict

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.middleware.base import RequestResponseEndpoint

from git_workspace import GitError, GitWorkspace, disabled_status
from github_auth import CALLBACK_PATH, GitHubAuth, OAuthConfig, OAuthError
from github_routes import mount_github
from local_diagnostics import BACKEND_NAME, sqlite_readiness, support_summary

ROOT: Final = Path(__file__).resolve().parent
MAX_BODY: Final = 2 * 1024 * 1024
MAX_REVISION: Final = 2**53 - 1
LOCAL_HOST: Final = re.compile(
    r"(?:localhost|127\.0\.0\.1|\[::1\])(?::([1-9][0-9]{0,4}))?",
    re.ASCII,
)

type JSONValue = None | bool | int | float | str | list[JSONValue] | dict[str, JSONValue]
type JSONObject = dict[str, JSONValue]


class Progress(TypedDict):
    """JSON envelope used by both successful reads/writes and conflict replies."""

    revision: int
    state: JSONObject | None


class Health(TypedDict):
    """Minimal capability marker; it exposes no data or machine details."""

    backend: str


@dataclass(frozen=True)
class ProgressWrite:
    """Validated request, serialized once before opening a database transaction."""

    revision: int
    data: str


@dataclass(frozen=True)
class RequestProblem:
    """Transport-independent validation failure, rendered by the HTTP shell."""

    status: int
    code: str


class ProgressStore(Protocol):
    """Port for the persistence operations the HTTP shell actually needs."""

    def read(self) -> Progress: ...

    def compare_and_set(self, change: ProgressWrite) -> tuple[bool, Progress]: ...


def _json_value(value: object, depth: int = 0) -> JSONValue:
    """Narrow a value from the JSON decoder to the recursive application type."""
    if depth > 64:
        raise ValueError("JSON structure is too deeply nested")
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float) and math.isfinite(value):
        return value
    if isinstance(value, list):
        return [_json_value(element, depth + 1) for element in value]
    if isinstance(value, dict):
        obj: JSONObject = {}
        for key, element in value.items():
            if not isinstance(key, str):
                raise TypeError("JSON object keys must be strings")
            obj[key] = _json_value(element, depth + 1)
        return obj
    raise ValueError("Unsupported JSON value")


def _reject_constant(_value: str) -> NoReturn:
    """Reject the decoder's optional non-standard NaN and infinity literals."""
    raise ValueError("Non-standard JSON number")


def _decode(raw: bytes | bytearray | str) -> JSONValue:
    """Constrain dynamic stdlib output at the JSON trust boundary."""
    decoded: object = json.loads(raw, parse_constant=_reject_constant)
    return _json_value(decoded)


def _parse_write(body: bytearray) -> ProgressWrite | RequestProblem:
    """Validate the API envelope and normalize the snapshot, without side effects."""
    try:
        model = _decode(body)
        if not isinstance(model, dict) or set(model) != {"revision", "state"}:
            return RequestProblem(422, "invalid_shape")
        revision, state = model["revision"], model["state"]
        if type(revision) is not int or not 0 <= revision <= MAX_REVISION:
            return RequestProblem(422, "invalid_revision")
        if not isinstance(state, dict):
            return RequestProblem(422, "invalid_state")
        data = json.dumps(state, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
        if len(data) > MAX_BODY:
            return RequestProblem(413, "progress_too_large")
        return ProgressWrite(revision, data)
    except (ValueError, RecursionError):
        return RequestProblem(422, "invalid_json")


def _row_progress(row: object) -> Progress:
    """Decode trusted SQLite columns and fail loudly on an incompatible schema."""
    if row is None:
        return {"revision": 0, "state": None}
    if not isinstance(row, tuple) or len(row) != 2:
        raise ValueError("Unexpected progress row")
    revision, raw = row
    if type(revision) is not int or not isinstance(raw, str):
        raise ValueError("Invalid progress columns")
    state = _decode(raw)
    if not isinstance(state, dict):
        raise TypeError("Stored progress must be a JSON object")
    return {"revision": revision, "state": state}


@dataclass(frozen=True)
class SQLiteProgressStore:
    """Store one document with a compare-and-set revision per local database."""

    path: Path

    def initialize(self) -> None:
        """Create private storage without changing an existing database's mode."""
        self.path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
        fd = os.open(self.path, os.O_CREAT | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0), 0o600)
        os.close(fd)
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS progress ("
                "singleton INTEGER PRIMARY KEY CHECK (singleton=1), "
                "revision INTEGER NOT NULL, state TEXT NOT NULL)"
            )

    def read(self) -> Progress:
        """Return the committed snapshot or the initial empty revision."""
        with closing(sqlite3.connect(self.path)) as db:
            row: object = db.execute(
                "SELECT revision, state FROM progress WHERE singleton=1"
            ).fetchone()
            return _row_progress(row)

    def compare_and_set(self, change: ProgressWrite) -> tuple[bool, Progress]:
        """Serialize writers and return the latest snapshot on conflict."""
        with closing(sqlite3.connect(self.path, timeout=5)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row: object = db.execute(
                "SELECT revision, state FROM progress WHERE singleton=1"
            ).fetchone()
            current = _row_progress(row)
            if current["revision"] != change.revision or current["revision"] >= MAX_REVISION:
                return False, current
            new_revision = current["revision"] + 1
            db.execute(
                "INSERT INTO progress (singleton, revision, state) VALUES (1, ?, ?) "
                "ON CONFLICT(singleton) DO UPDATE SET revision=excluded.revision, state=excluded.state",
                (new_revision, change.data),
            )
            return True, _row_progress((new_revision, change.data))


def _valid_local(host: str, peer: str | None, origin: str | None, scheme: str) -> bool:
    """Check the client IP, allowed Host, and optional exact browser Origin."""
    match = LOCAL_HOST.fullmatch(host)
    if not match or (match[1] and int(match[1]) > 65535) or peer is None:
        return False
    try:
        if not ipaddress.ip_address(peer).is_loopback:
            return False
    except ValueError:
        return False
    return origin is None or origin == f"{scheme}://{host}"


def _problem(status: int, code: str) -> JSONResponse:
    """Render a stable rejection code without leaking internal state."""
    return JSONResponse({"error": code}, status_code=status, headers={"Cache-Control": "no-store"})


async def _read_body(request: Request, limit: int = MAX_BODY) -> bytearray | RequestProblem:
    """Read only a bounded JSON body, including transfer without Content-Length."""
    if (
        request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
        != "application/json"
    ):
        return RequestProblem(415, "json_required")
    length = request.headers.get("content-length")
    if length is not None:
        if not length.isascii() or not length.isdecimal():
            return RequestProblem(400, "invalid_content_length")
        if len(length) > 10 or int(length) > limit:
            return RequestProblem(413, "progress_too_large")
    body = bytearray()
    async for part in request.stream():
        if len(body) + len(part) > limit:
            return RequestProblem(413, "progress_too_large")
        body.extend(part)
    return body


async def _read_git_payload(request: Request, fields: set[str]) -> dict[str, str] | RequestProblem:
    """Apply the bounded I/O and exact string-only editor API envelope."""
    payload = await _read_body(request, 900 * 1024)
    if isinstance(payload, RequestProblem):
        return payload
    try:
        model = _decode(payload)
    except (ValueError, RecursionError):
        return RequestProblem(422, "invalid_json")
    if not isinstance(model, dict) or set(model) != fields:
        return RequestProblem(422, "invalid_shape")
    arguments: dict[str, str] = {}
    for key, value in model.items():
        if not isinstance(value, str):
            return RequestProblem(422, "invalid_shape")
        arguments[key] = value
    return arguments


def _mount_git(app: FastAPI, workbench: GitWorkspace | None) -> None:
    """Expose the editor routes while making their off state explicit."""

    @app.get("/api/git/status")
    def git_status() -> JSONResponse:
        if workbench is None:
            return JSONResponse(disabled_status())
        try:
            return JSONResponse(workbench.status())
        except GitError as err:
            return _problem(err.status, err.code)

    @app.get("/api/git/file")
    def git_file(path: str) -> JSONResponse:
        if workbench is None:
            return _problem(404, "git_editor_disabled")
        try:
            return JSONResponse(workbench.file(path))
        except GitError as err:
            return _problem(err.status, err.code)

    @app.get("/api/git/diff")
    def git_diff(path: str) -> JSONResponse:
        if workbench is None:
            return _problem(404, "git_editor_disabled")
        try:
            return JSONResponse(workbench.diff(path))
        except GitError as err:
            return _problem(err.status, err.code)

    @app.put("/api/git/file")
    async def git_save(request: Request) -> JSONResponse:
        if workbench is None:
            return _problem(404, "git_editor_disabled")
        payload = await _read_git_payload(request, {"path", "content", "revision"})
        if isinstance(payload, RequestProblem):
            return _problem(payload.status, payload.code)
        try:
            result = await asyncio.to_thread(
                workbench.save, payload["path"], payload["content"], payload["revision"]
            )
            return JSONResponse(result)
        except GitError as err:
            return _problem(err.status, err.code)

    @app.post("/api/git/commit")
    async def git_commit(request: Request) -> JSONResponse:
        if workbench is None:
            return _problem(404, "git_editor_disabled")
        payload = await _read_git_payload(request, {"path", "revision", "message"})
        if isinstance(payload, RequestProblem):
            return _problem(payload.status, payload.code)
        try:
            result = await asyncio.to_thread(
                workbench.commit,
                payload["path"],
                payload["revision"],
                payload["message"],
            )
            return JSONResponse(result)
        except GitError as err:
            return _problem(err.status, err.code)

    @app.post("/api/git/push")
    async def git_push(request: Request) -> JSONResponse:
        if workbench is None:
            return _problem(404, "git_editor_disabled")
        payload = await _read_git_payload(request, {"head"})
        if isinstance(payload, RequestProblem):
            return _problem(payload.status, payload.code)
        try:
            return JSONResponse(await asyncio.to_thread(workbench.push, payload["head"]))
        except GitError as err:
            return _problem(err.status, err.code)


def _http_app(
    store: ProgressStore,
    db_path: Path,
    static_dir: Path,
    workbench: GitWorkspace | None,
    github: GitHubAuth | None,
) -> FastAPI:
    """Compose the same-origin routes around the small persistence interface."""
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def local_only(request: Request, call_next: RequestResponseEndpoint) -> Response:
        """Reject foreign requests before processing data or emitting cacheable API responses."""
        if not _valid_local(
            request.headers.get("host", ""),
            request.client.host if request.client else None,
            request.headers.get("origin"),
            request.url.scheme,
        ):
            return _problem(403, "loopback_required")
        api = request.url.path.startswith("/api/")
        if (
            api
            and request.url.path not in {"/api/health", CALLBACK_PATH}
            and request.headers.get("x-academy-client") != "1"
        ):
            return _problem(403, "academy_client_required")
        resp = await call_next(request)
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["Referrer-Policy"] = "no-referrer"
        if api:
            resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.get("/api/health")
    def health() -> JSONResponse:
        """Allow the dashboard to distinguish its local server from static hosting."""
        health: Health = {"backend": BACKEND_NAME}
        return JSONResponse(health)

    @app.get("/api/diagnostics")
    def diagnostics() -> JSONResponse:
        """Show redacted SQLite readiness and local opt-in capability flags."""
        summary = support_summary(
            sqlite_readiness(db_path),
            git_enabled=workbench is not None,
            github_enabled=github is not None,
        )
        return JSONResponse(summary)

    @app.get("/api/progress")
    def get_progress() -> JSONResponse:
        """Return the current persisted progress without side effects."""
        return JSONResponse(store.read())

    @app.put("/api/progress")
    async def put_progress(request: Request) -> JSONResponse:
        """Update the requested revision, never overwriting a concurrent change."""
        payload = await _read_body(request)
        if isinstance(payload, RequestProblem):
            return _problem(payload.status, payload.code)
        change = _parse_write(payload)
        if isinstance(change, RequestProblem):
            return _problem(change.status, change.code)
        ok, result = await asyncio.to_thread(store.compare_and_set, change)
        return JSONResponse(result, status_code=200 if ok else 409)

    _mount_git(app, workbench)
    mount_github(app, github)
    app.mount("/", StaticFiles(directory=static_dir, html=True))
    return app


def create_app(
    db_path: Path,
    static_dir: Path = ROOT / "dist",
    *,
    workbench: GitWorkspace | None = None,
    github: GitHubAuth | None = None,
) -> FastAPI:
    """Initialize local SQLite and compose the production HTTP application."""
    store = SQLiteProgressStore(db_path)
    store.initialize()
    return _http_app(store, db_path, static_dir, workbench, github)


def main() -> None:
    """Serve the bundled dashboard on loopback only, without trusting proxy headers."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--db", type=Path, default=Path.home() / ".ai200-academy" / "progress.sqlite3"
    )
    parser.add_argument(
        "--workbench-repo",
        type=Path,
        help="Opt in with a separate azure-ai-workbench checkout.",
    )
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--host", choices=("127.0.0.1",), default="127.0.0.1")
    parser.add_argument(
        "--strictPort",
        action="store_true",
        help="Preview CLI compatibility: Uvicorn already errors when the port is occupied.",
    )
    opts = parser.parse_args()
    db_path, port = opts.db, opts.port
    if not isinstance(db_path, Path):
        parser.error("--db must be a path")
    if not isinstance(port, int) or not 1 <= port <= 65535:
        parser.error("--port must be in 1..65535")
    workbench: GitWorkspace | None = None
    if isinstance(opts.workbench_repo, Path):
        try:
            workbench = GitWorkspace(opts.workbench_repo)
        except (GitError, OSError, UnicodeError) as err:
            code = err.code if isinstance(err, GitError) else "git_checkout_unavailable"
            parser.error(f"--workbench-repo rejected: {code}")
    try:
        github_config = OAuthConfig.from_env(port)
    except OAuthError as err:
        parser.error(f"GitHub App configuration rejected: {err.code}")
    github = GitHubAuth(github_config) if github_config is not None else None
    uvicorn.run(
        create_app(db_path.expanduser(), workbench=workbench, github=github),
        host="127.0.0.1",
        port=port,
        proxy_headers=False,
        server_header=False,
        access_log=False,
    )


if __name__ == "__main__":
    main()
