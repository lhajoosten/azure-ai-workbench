"""Exercise the server using actual localhost requests and disposable SQLite."""

import concurrent.futures
import contextlib
import http.client
import json
import socket
import tempfile
import threading
import time
import unittest
from collections.abc import Callable, Generator
from pathlib import Path
from typing import Protocol, TypeAlias, override

import uvicorn

from github_auth import GitHubAuth
from server import (
    MAX_BODY,
    JSONObject,
    ProgressWrite,
    RequestProblem,
    _parse_write,
    _valid_local,
    create_app,
)

HTTPResult: TypeAlias = tuple[int, object, dict[str, str]]


class RequestFixture(Protocol):
    """Contract for sending a real HTTP operation to one disposable listener."""

    def __call__(
        self,
        method: str,
        path: str,
        body: JSONObject | bytes | str | None = None,
        headers: dict[str, str] | None = None,
    ) -> HTTPResult: ...


@contextlib.contextmanager
def serve(
    db: Path,
    static: Path,
    github_factory: Callable[[int], GitHubAuth] | None = None,
) -> Generator[RequestFixture]:
    """Start an isolated server on a reserved port and cleanly stop it afterward."""
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    _, port = sock.getsockname()
    listener = uvicorn.Server(
        uvicorn.Config(
            create_app(db, static, github=github_factory(port) if github_factory else None),
            proxy_headers=False,
            access_log=False,
            log_level="error",
        )
    )
    process = threading.Thread(target=listener.run, kwargs={"sockets": [sock]}, daemon=True)
    process.start()
    try:
        until = time.monotonic() + 5
        while not listener.started:
            if not process.is_alive() or time.monotonic() > until:
                raise RuntimeError("local server failed to start")
            time.sleep(0.01)

        def req(
            method: str,
            path: str,
            body: JSONObject | bytes | str | None = None,
            headers: dict[str, str] | None = None,
        ) -> HTTPResult:
            all_headers = {"X-Academy-Client": "1", **(headers or {})}
            if isinstance(body, dict):
                body = json.dumps(body)
                all_headers.setdefault("Content-Type", "application/json")
            with contextlib.closing(
                http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            ) as conn:
                conn.request(method, path, body=body, headers=all_headers)
                response = conn.getresponse()
                raw = response.read()
                content: object = raw
                if "application/json" in response.getheader("content-type", ""):
                    content = json.loads(raw)
                response_headers = dict(response.getheaders())
                cookies = response.headers.get_all("Set-Cookie")
                if cookies is not None:
                    response_headers["Set-Cookie"] = "\n".join(cookies)
                return response.status, content, response_headers

        yield req
    finally:
        listener.should_exit = True
        process.join(timeout=5)
        sock.close()
        if process.is_alive():
            raise RuntimeError("local server failed to shut down")


class ServerTests(unittest.TestCase):
    @override
    def setUp(self) -> None:
        tree = tempfile.TemporaryDirectory()
        self.addCleanup(tree.cleanup)
        base = Path(tree.name)
        self.static = base / "dist"
        self.static.mkdir()
        (self.static / "index.html").write_text("<h1>Academy</h1>", encoding="utf-8")
        self.db = base / "data" / "progress.sqlite"

    def test_static_and_health(self) -> None:
        with serve(self.db, self.static) as req:
            self.assertEqual(req("GET", "/")[1], b"<h1>Academy</h1>")
            self.assertEqual(req("GET", "/api/health")[1], {"backend": "ai200-fox"})

    def test_persistence_restart_and_conflict(self) -> None:
        state: JSONObject = {
            "version": 1,
            "attempts": [{"id": "Q001", "ok": True}],
            "palette": "moon",
        }
        with serve(self.db, self.static) as req:
            status, body, headers = req("GET", "/api/progress")
            self.assertEqual((status, body), (200, {"revision": 0, "state": None}))
            self.assertEqual(headers["cache-control"], "no-store")
            self.assertEqual(
                req("PUT", "/api/progress", {"revision": 0, "state": state})[:2],
                (200, {"revision": 1, "state": state}),
            )
        with serve(self.db, self.static) as req:
            self.assertEqual(
                req("GET", "/api/progress")[:2], (200, {"revision": 1, "state": state})
            )
            self.assertEqual(
                req("PUT", "/api/progress", {"revision": 0, "state": {}})[:2],
                (409, {"revision": 1, "state": state}),
            )

    def test_concurrent_writes_do_not_lose_update(self) -> None:
        with (
            serve(self.db, self.static) as req,
            concurrent.futures.ThreadPoolExecutor(4) as pool,
        ):
            writes = [
                pool.submit(req, "PUT", "/api/progress", {"revision": 0, "state": {"n": n}})
                for n in range(4)
            ]
            self.assertEqual(sorted(w.result()[0] for w in writes), [200, 409, 409, 409])
            latest = req("GET", "/api/progress")[1]
            self.assertIsInstance(latest, dict)
            assert isinstance(latest, dict)
            self.assertEqual(latest["revision"], 1)

    def test_origin_host_header_and_invalid_payloads(self) -> None:
        with serve(self.db, self.static) as req:
            for headers in [
                {"Host": "not-local.example"},
                {"Origin": "https://not-local.example"},
                {"X-Academy-Client": ""},
            ]:
                self.assertEqual(req("GET", "/api/progress", headers=headers)[0], 403)
            self.assertEqual(req("PUT", "/api/progress", "{}")[0], 415)
            self.assertEqual(req("PUT", "/api/progress", {"revision": True, "state": {}})[0], 422)
            self.assertEqual(req("PUT", "/api/progress", {"revision": 0, "state": []})[0], 422)
            self.assertEqual(
                req(
                    "PUT",
                    "/api/progress",
                    b" " * (MAX_BODY + 1),
                    headers={"Content-Type": "application/json"},
                )[0],
                413,
            )
            self.assertEqual(req("GET", "/api/progress")[1], {"revision": 0, "state": None})

    def test_pure_boundaries(self) -> None:
        """Exercise validation without an HTTP listener or SQLite transaction."""
        self.assertEqual(
            _parse_write(bytearray(b'{"revision":7,"state":{"answers":[true,null,0]}}')),
            ProgressWrite(7, '{"answers":[true,null,0]}'),
        )
        self.assertEqual(
            _parse_write(bytearray(b'{"revision":1,"state":{"n":1e999}}')),
            RequestProblem(422, "invalid_json"),
        )
        nested = b'{"revision":0,"state":{"deep":' + b"[" * 70 + b"0" + b"]" * 70 + b"}}"
        self.assertEqual(_parse_write(bytearray(nested)), RequestProblem(422, "invalid_json"))
        self.assertTrue(
            _valid_local("127.0.0.1:8765", "127.0.0.1", "http://127.0.0.1:8765", "http")
        )
        self.assertFalse(
            _valid_local("127.0.0.1:8765", "127.0.0.1", "http://localhost:8765", "http")
        )
        self.assertFalse(_valid_local("127.0.0.1:8765", "192.0.2.1", None, "http"))


if __name__ == "__main__":
    unittest.main()
