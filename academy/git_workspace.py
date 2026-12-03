"""Opt-in local editor for one existing Academy practice checkout.

Files are restricted to practice code paths. The working tree, reviewed bytes,
single-file Git commit, and network push are distinct actions. The remote URL
must match the owner's practice repository and is never returned to the browser.
"""

from __future__ import annotations

import difflib
import hashlib
import os
import re
import shutil
import stat
import subprocess
import tempfile
import threading
from contextlib import contextmanager
from pathlib import Path, PurePosixPath
from typing import Final, Generator, TypedDict

MAX_FILE: Final = 128 * 1024
MAX_LIST: Final = 500
GITHUB_REMOTE: Final = re.compile(
    r"(?:https://github\.com/|ssh://git@github\.com/|git@github\.com:)"
    r"lhajoosten/azure-ai-workbench(?:\.git)?\Z",
    re.ASCII | re.IGNORECASE,
)
PRACTICE_BRANCH: Final = re.compile(r"(?:practice|academy)/[A-Za-z0-9][A-Za-z0-9._/-]*\Z", re.ASCII)
SEGMENT: Final = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}\Z", re.ASCII)
SHA: Final = re.compile(r"(?:[a-f0-9]{40}|[a-f0-9]{64})\Z", re.ASCII)
REVISION: Final = re.compile(r"(?:missing|[a-f0-9]{64})\Z", re.ASCII)
CONVENTIONAL: Final = re.compile(
    r"(?:feat|fix|perf|revert|docs|build|chore|ci|refactor|style|test)"
    r"(?:\([A-Za-z0-9._/-]+\))?!?: [^\s].{0,99}\Z",
    re.ASCII,
)
DIRECTORIES: Final = frozenset({"src", "tests", "workbench"})
EXTENSIONS: Final = frozenset({".md", ".py", ".toml", ".txt"})
SENSITIVE: Final = (
    "credential",
    "secret",
    "password",
    "token",
    "private_key",
    "id_rsa",
    "id_ed25519",
    "keyring",
    "pip.conf",
    "gitconfig",
    "config",
    "package-lock",
    "sitecustomize",
    "usercustomize",
    "conftest",
)


class GitError(ValueError):
    """Report a stable capability or state error without Git stderr or paths."""

    def __init__(self, code: str, status: int = 400) -> None:
        super().__init__(code)
        self.code = code
        self.status = status


class GitStatus(TypedDict):
    enabled: bool
    branch: str | None
    head: str | None
    files: list[str]
    canWrite: bool
    indexClean: bool


class GitFile(TypedDict):
    path: str
    content: str
    revision: str


class GitDiff(TypedDict):
    path: str
    revision: str
    diff: str


class GitWrite(TypedDict):
    head: str
    branch: str


def disabled_status() -> GitStatus:
    return {
        "enabled": False,
        "branch": None,
        "head": None,
        "files": [],
        "canWrite": False,
        "indexClean": False,
    }


def _path(raw: str) -> str:
    """Accept only portable, explicit source paths; never normalize traversal."""
    parts = raw.split("/")
    if len(raw) > 240 or not all(SEGMENT.fullmatch(p) for p in parts):
        raise GitError("path_not_allowed", 403)
    if any(fragment in part.lower() for part in parts for fragment in SENSITIVE):
        raise GitError("path_not_allowed", 403)
    path = PurePosixPath(raw)
    if raw != "pyproject.toml" and (
        len(parts) < 2 or parts[0] not in DIRECTORIES or path.suffix not in EXTENSIONS
    ):
        raise GitError("path_not_allowed", 403)
    return raw


def _bytes(text: str) -> bytes:
    """Normalize nothing: hashes and commits refer to the exact reviewed bytes."""
    try:
        value = text.encode("utf-8")
    except UnicodeError as exc:
        raise GitError("invalid_utf8") from exc
    if len(value) > MAX_FILE:
        raise GitError("file_too_large", 413)
    if b"\0" in value or any(b < 32 and b not in (9, 10, 13) for b in value):
        raise GitError("invalid_text")
    return value


def _text(value: bytes) -> str:
    if len(value) > MAX_FILE:
        raise GitError("file_too_large", 413)
    try:
        result = value.decode("utf-8")
    except UnicodeError as exc:
        raise GitError("invalid_utf8") from exc
    _bytes(result)
    return result


def _revision(value: bytes | None) -> str:
    return hashlib.sha256(value).hexdigest() if value is not None else "missing"


def _ref(value: bytes) -> str:
    try:
        result = value.decode("ascii").strip()
    except UnicodeError as exc:
        raise GitError("invalid_git_head", 409) from exc
    if not SHA.fullmatch(result):
        raise GitError("invalid_git_head", 409)
    return result


class GitWorkspace:
    """Confine side effects and serialize this service's editor/Git operations."""

    def __init__(self, root: Path) -> None:
        self.root = root.expanduser().resolve(strict=True)
        self._lock = threading.Lock()
        try:
            git_dir = self.root / ".git"
            if git_dir.is_symlink() or not git_dir.is_dir():
                raise GitError("standard_git_checkout_required")
            if (
                Path(os.fsdecode(self._git("rev-parse", "--show-toplevel").stdout.rstrip(b"\n")))
                != self.root
            ):
                raise GitError("git_root_mismatch")
            if (
                Path(os.fsdecode(self._git("rev-parse", "--absolute-git-dir").stdout.rstrip(b"\n")))
                != git_dir
            ):
                raise GitError("git_directory_mismatch")
            self._remote()
        except OSError as exc:
            raise GitError("git_checkout_unavailable", 503) from exc

    def _git(
        self,
        *args: str,
        allowed: tuple[int, ...] = (0,),
        index: Path | None = None,
        payload: bytes | None = None,
        timeout: int = 10,
    ) -> subprocess.CompletedProcess[bytes]:
        """Run argument-vector Git without shell, inherited Git overrides or prompts."""
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        env.update(
            {
                "GIT_TERMINAL_PROMPT": "0",
                "GIT_OPTIONAL_LOCKS": "0",
                "GCM_INTERACTIVE": "Never",
            }
        )
        if index is not None:
            env["GIT_INDEX_FILE"] = str(index)
        git = shutil.which("git")
        if git is None:
            raise GitError("git_not_installed", 503)
        try:
            proc = subprocess.run(
                [git, "--no-pager", "-C", str(self.root), *args],
                input=payload if payload is not None else b"",
                capture_output=True,
                timeout=timeout,
                env=env,
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise GitError("git_timeout", 503) from exc
        except OSError as exc:
            raise GitError("git_process_unavailable", 503) from exc
        if proc.returncode not in allowed:
            raise GitError("git_command_rejected", 409)
        return proc

    def _remote(self) -> str:
        """Check fetch and push URL sets after Git URL rewriting; require one of each."""
        fetch = (
            self._git("remote", "get-url", "--all", "origin").stdout.decode("utf-8").splitlines()
        )
        push = (
            self._git("remote", "get-url", "--push", "--all", "origin")
            .stdout.decode("utf-8")
            .splitlines()
        )
        if (
            len(fetch) != 1
            or len(push) != 1
            or not all(GITHUB_REMOTE.fullmatch(url) for url in fetch + push)
        ):
            raise GitError("origin_not_allowed", 403)
        return push[0]

    def _head(self) -> str:
        return _ref(self._git("rev-parse", "--verify", "HEAD").stdout)

    def _branch(self) -> str | None:
        result = self._git("symbolic-ref", "--quiet", "--short", "HEAD", allowed=(0, 1))
        return result.stdout.decode("utf-8").strip() if result.returncode == 0 else None

    def _index_clean(self) -> bool:
        return (
            self._git(
                "diff",
                "--cached",
                "--quiet",
                "--exit-code",
                "HEAD",
                "--",
                allowed=(0, 1),
            ).returncode
            == 0
        )

    def _writable(self) -> tuple[str, str]:
        self._remote()
        branch = self._branch()
        if branch is None or not PRACTICE_BRANCH.fullmatch(branch):
            raise GitError("practice_branch_required", 409)
        if not self._index_clean():
            raise GitError("index_not_clean", 409)
        return branch, self._head()

    @contextmanager
    def _parent(self, path: str, *, create: bool = False) -> Generator[tuple[int, str]]:
        """Walk verified directory descriptors so links cannot redirect file edits."""
        if os.open not in os.supports_dir_fd or not hasattr(os, "O_NOFOLLOW"):
            raise GitError("safe_filesystem_unavailable", 503)
        flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
        fd = os.open(self.root, flags)
        parts = path.split("/")
        try:
            for part in parts[:-1]:
                try:
                    nxt = os.open(part, flags, dir_fd=fd)
                except FileNotFoundError:
                    if not create:
                        raise
                    os.mkdir(part, mode=0o755, dir_fd=fd)
                    nxt = os.open(part, flags, dir_fd=fd)
                os.close(fd)
                fd = nxt
            yield fd, parts[-1]
        finally:
            os.close(fd)

    def _read_bytes(self, path: str) -> tuple[bytes | None, int]:
        try:
            with self._parent(path) as (fd, name):
                file_fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
                with os.fdopen(file_fd, "rb") as file:
                    meta = os.fstat(file.fileno())
                    if not stat.S_ISREG(meta.st_mode) or meta.st_nlink != 1:
                        raise GitError("unsafe_file", 403)
                    if meta.st_size > MAX_FILE:
                        raise GitError("file_too_large", 413)
                    value = file.read(MAX_FILE + 1)
                    if len(value) > MAX_FILE:
                        raise GitError("file_too_large", 413)
                    return value, stat.S_IMODE(meta.st_mode) & 0o777
        except FileNotFoundError:
            return None, 0o644
        except OSError as exc:
            raise GitError("unsafe_file", 403) from exc

    def _head_bytes(self, path: str) -> bytes | None:
        result = self._git("ls-tree", "-z", "HEAD", "--", path).stdout
        if not result:
            return None
        mode, kind, object_id = result.split(b"\t", 1)[0].split(b" ")
        if mode not in {b"100644", b"100755"} or kind != b"blob":
            raise GitError("unsafe_git_object", 403)
        sha = _ref(object_id)
        blob_size = int(self._git("cat-file", "-s", sha).stdout)
        if blob_size > MAX_FILE:
            raise GitError("file_too_large", 413)
        return self._git("cat-file", "blob", sha).stdout

    def status(self) -> GitStatus:
        """List only editable files; report whether writes are currently permitted."""
        with self._lock:
            self._remote()
            branch, head = self._branch(), self._head()
            clean = self._index_clean()
            paths: list[str] = []
            seen: set[str] = set()
            output = self._git(
                "ls-files",
                "-z",
                "--cached",
                "--others",
                "--exclude-standard",
                "--",
                *sorted(DIRECTORIES),
                "pyproject.toml",
            ).stdout
            for value in output.split(b"\0"):
                try:
                    path = _path(value.decode("utf-8"))
                    if path not in seen and self._read_bytes(path)[0] is not None:
                        paths.append(path)
                        seen.add(path)
                except (GitError, UnicodeError):
                    continue
                if len(paths) >= MAX_LIST:
                    break
            return {
                "enabled": True,
                "branch": branch,
                "head": head,
                "files": sorted(paths),
                "canWrite": bool(branch and PRACTICE_BRANCH.fullmatch(branch) and clean),
                "indexClean": clean,
            }

    def file(self, raw_path: str) -> GitFile:
        path = _path(raw_path)
        with self._lock:
            value, _ = self._read_bytes(path)
            if value is None:
                self._head_bytes(path)
            return {
                "path": path,
                "content": _text(value) if value is not None else "",
                "revision": _revision(value),
            }

    def save(self, raw_path: str, content: str, revision: str) -> GitFile:
        path, value = _path(raw_path), _bytes(content)
        with self._lock:
            self._writable()
            current, mode = self._read_bytes(path)
            self._head_bytes(path)
            if not REVISION.fullmatch(revision) or revision != _revision(current):
                raise GitError("file_revision_conflict", 409)
            if self._git("check-ignore", "--quiet", "--", path, allowed=(0, 1)).returncode == 0:
                raise GitError("file_ignored", 403)
            try:
                with self._parent(path, create=True) as (fd, name):
                    temporary = f".academy-write-{os.urandom(8).hex()}"
                    file_fd = os.open(
                        temporary, os.O_CREAT | os.O_EXCL | os.O_WRONLY, mode, dir_fd=fd
                    )
                    try:
                        with os.fdopen(file_fd, "wb") as file:
                            file.write(value)
                        # Recheck the reviewed content after the temporary file was written.
                        if _revision(self._read_bytes(path)[0]) != revision:
                            raise GitError("file_revision_conflict", 409)
                        os.replace(temporary, name, src_dir_fd=fd, dst_dir_fd=fd)
                    finally:
                        try:
                            os.unlink(temporary, dir_fd=fd)
                        except FileNotFoundError:
                            pass
            except OSError as exc:
                raise GitError("file_write_rejected", 409) from exc
            return {"path": path, "content": content, "revision": _revision(value)}

    def diff(self, raw_path: str) -> GitDiff:
        path = _path(raw_path)
        with self._lock:
            old, value = self._head_bytes(path), self._read_bytes(path)[0]
            text_before = (_text(old) if old is not None else "").splitlines(keepends=True)
            text_after = (_text(value) if value is not None else "").splitlines(keepends=True)
            diff = "".join(
                difflib.unified_diff(
                    text_before,
                    text_after,
                    fromfile=f"a/{path}" if old is not None else "/dev/null",
                    tofile=f"b/{path}" if value is not None else "/dev/null",
                )
            )
            return {"path": path, "diff": diff, "revision": _revision(value)}

    @contextmanager
    def _index_lock(self) -> Generator[tuple[Path, Path]]:
        """Keep normal Git processes from changing the real index during commit."""
        index = self.root / ".git" / "index"
        lock = index.with_suffix(".lock")
        try:
            fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except OSError as exc:
            raise GitError("index_locked", 409) from exc
        os.close(fd)
        try:
            yield index, lock
        finally:
            lock.unlink(missing_ok=True)

    def commit(self, raw_path: str, revision: str, message: str) -> GitWrite:
        """Commit exactly one reviewed file through Git's normal commit hooks."""
        path = _path(raw_path)
        if not CONVENTIONAL.fullmatch(message) or not message.isprintable():
            raise GitError("conventional_title_required")
        with self._lock, self._index_lock() as (index, lock):
            branch, head = self._writable()
            value, _ = self._read_bytes(path)
            if value is None or not REVISION.fullmatch(revision) or _revision(value) != revision:
                raise GitError("file_revision_conflict", 409)
            _text(value)
            if self._head_bytes(path) == value:
                raise GitError("no_file_changes", 409)
            for marker in (
                "MERGE_HEAD",
                "CHERRY_PICK_HEAD",
                "REVERT_HEAD",
                "rebase-merge",
                "rebase-apply",
            ):
                if (self.root / ".git" / marker).exists():
                    raise GitError("git_operation_in_progress", 409)
            with tempfile.TemporaryDirectory(prefix="academy-index-") as directory:
                temp = Path(directory) / "index"
                shutil.copyfile(index, temp)
                self._git("add", "--", path, index=temp)
                staged = self._git("diff", "--cached", "--name-only", "-z", "--", index=temp).stdout
                if (
                    staged != path.encode() + b"\0"
                    or self._git("show", f":{path}", index=temp).stdout != value
                ):
                    raise GitError("staged_file_mismatch", 409)
                tree = _ref(self._git("write-tree", index=temp).stdout)
                if self._head() != head or self._branch() != branch:
                    raise GitError("branch_changed", 409)
                self._git("commit", "-m", message, index=temp, timeout=45)
                new_head = self._head()
                actual_tree = _ref(self._git("rev-parse", f"{new_head}^{{tree}}").stdout)
                parent = _ref(self._git("rev-parse", f"{new_head}^").stdout)
                index_after = _ref(self._git("write-tree", index=temp).stdout)
                if (
                    parent != head
                    or actual_tree != tree
                    or index_after != tree
                    or self._branch() != branch
                ):
                    raise GitError("commit_created_review_required", 409)
                shutil.copyfile(temp, lock)
                os.replace(lock, index)
                return {"head": new_head, "branch": branch}

    def push(self, head: str) -> GitWrite:
        """Push the explicitly reviewed tip to its matching remote branch."""
        with self._lock:
            branch, current = self._writable()
            if not SHA.fullmatch(head) or current != head:
                raise GitError("push_head_conflict", 409)
            remote = self._remote()
            # A literal source object is race-safe; the explicit refspec prevents
            # local push.default, push refspecs and mirror settings from expanding scope.
            self._git(
                "push",
                "--no-follow-tags",
                "--recurse-submodules=no",
                "--porcelain",
                remote,
                f"{head}:refs/heads/{branch}",
                timeout=60,
            )
            return {"head": head, "branch": branch}
