"""Prove the local Git workflow without contacting any external service."""

from __future__ import annotations

import subprocess
import tempfile
import unittest
from typing import override
from pathlib import Path

from git_workspace import GitError, GitWorkspace
from test_backend import serve

ORIGIN = "https://github.com/lhajoosten/azure-ai-workbench.git"


def git(root: Path, *args: str) -> str:
    """Invoke Git only within a generated fixture."""
    result = subprocess.run(
        ["git", "-C", str(root), *args],
        check=True,
        capture_output=True,
        timeout=10,
    )
    return result.stdout.decode("utf-8").strip()


class LocalTransport(GitWorkspace):
    """Preserve production origin validation; substitute only the network transport."""

    def __init__(self, path: Path, bare: Path) -> None:
        self.bare = bare
        super().__init__(path)

    @override
    def _remote(self) -> str:
        super()._remote()
        return str(self.bare)


class LocalGitEditorTests(unittest.TestCase):
    @override
    def setUp(self) -> None:
        tree = tempfile.TemporaryDirectory()
        self.addCleanup(tree.cleanup)
        self.base = Path(tree.name)
        self.repo = self.base / "repo"
        self.repo.mkdir()
        git(self.repo, "init", "--initial-branch=main")
        git(self.repo, "config", "user.email", "fixture@example.test")
        git(self.repo, "config", "user.name", "Fixture")
        git(self.repo, "remote", "add", "origin", ORIGIN)
        (self.repo / "src").mkdir()
        (self.repo / "src" / "notes.py").write_text("# original\n", encoding="utf-8")
        (self.repo / "src" / "unrelated.py").write_text("# unrelated\n", encoding="utf-8")
        git(self.repo, "add", "src")
        git(self.repo, "commit", "-m", "chore: initialize fixture")
        self.base_id = git(self.repo, "rev-parse", "HEAD")

    def test_api_default_off_and_write_rejections(self) -> None:
        static = self.base / "static"
        static.mkdir()
        with serve(self.base / "progress.sqlite", static) as req:
            self.assertEqual(
                req("GET", "/api/git/status")[1],
                {
                    "enabled": False,
                    "branch": None,
                    "head": None,
                    "files": [],
                    "canWrite": False,
                    "indexClean": False,
                },
            )
            self.assertEqual(req("GET", "/api/git/file?path=src/notes.py")[0], 404)
            self.assertEqual(req("POST", "/api/git/push", {"head": self.base_id})[0], 404)
        editor = GitWorkspace(self.repo)
        self.assertFalse(editor.status()["canWrite"])
        with self.assertRaisesRegex(GitError, "practice_branch_required"):
            editor.save(
                "src/notes.py",
                "# replacement\n",
                editor.file("src/notes.py")["revision"],
            )
        git(self.repo, "checkout", "--detach")
        self.assertIsNone(editor.status()["branch"])
        git(self.repo, "switch", "-c", "practice/fixture")
        for path in (
            ".github/workflows/test.yml",
            "src/../pyproject.toml",
            "src/.env",
            "src/token.py",
            "docs/lesson.py",
        ):
            with self.assertRaisesRegex(GitError, "path_not_allowed"):
                editor.file(path)
        outside = self.base / "outside.py"
        outside.write_text("outside", encoding="utf-8")
        (self.repo / "src" / "link.py").symlink_to(outside)
        with self.assertRaisesRegex(GitError, "unsafe_file"):
            editor.file("src/link.py")
        git(
            self.repo,
            "remote",
            "set-url",
            "--push",
            "origin",
            "https://github.com/other/other.git",
        )
        with self.assertRaisesRegex(GitError, "origin_not_allowed"):
            editor.status()

    def test_edit_review_commit_preserves_unrelated_changes_and_pushes_one_ref(
        self,
    ) -> None:
        bare = self.base / "remote.git"
        bare.mkdir()
        git(bare, "init", "--bare")
        git(self.repo, "switch", "-c", "practice/fixture")
        editor = LocalTransport(self.repo, bare)
        original = editor.file("src/notes.py")
        updated = editor.save("src/notes.py", "# reviewed\n", original["revision"])
        self.assertIn("+# reviewed", editor.diff("src/notes.py")["diff"])
        with self.assertRaisesRegex(GitError, "file_revision_conflict"):
            editor.save("src/notes.py", "# stale\n", original["revision"])

        unrelated = self.repo / "src" / "unrelated.py"
        unrelated.write_text("# user edited\n", encoding="utf-8")
        git(self.repo, "add", "src/unrelated.py")
        with self.assertRaisesRegex(GitError, "index_not_clean"):
            editor.commit("src/notes.py", updated["revision"], "feat: review practice notes")
        self.assertEqual(git(self.repo, "diff", "--cached", "--name-only"), "src/unrelated.py")
        git(self.repo, "restore", "--staged", "--", "src/unrelated.py")
        with self.assertRaisesRegex(GitError, "conventional_title_required"):
            editor.commit("src/notes.py", updated["revision"], "Bad commit")
        result = editor.commit("src/notes.py", updated["revision"], "feat: review practice notes")
        self.assertEqual(
            git(
                self.repo,
                "diff-tree",
                "--no-commit-id",
                "--name-only",
                "-r",
                result["head"],
            ),
            "src/notes.py",
        )
        self.assertEqual(git(self.repo, "show", f"{result['head']}:src/notes.py"), "# reviewed")
        self.assertEqual(git(self.repo, "diff", "--name-only"), "src/unrelated.py")
        self.assertEqual(git(self.repo, "diff", "--cached", "--name-only"), "")
        self.assertEqual(unrelated.read_text(), "# user edited\n")

        with self.assertRaisesRegex(GitError, "push_head_conflict"):
            editor.push(self.base_id)
        self.assertEqual(editor.push(result["head"]), result)
        self.assertEqual(
            git(bare, "for-each-ref", "--format=%(refname)"),
            "refs/heads/practice/fixture",
        )
        self.assertEqual(git(bare, "rev-parse", "refs/heads/practice/fixture"), result["head"])
        self.assertEqual(
            git(bare, "show", "refs/heads/practice/fixture:src/notes.py"), "# reviewed"
        )

    def test_new_file_commits_without_leaving_staged_changes(self) -> None:
        git(self.repo, "switch", "-c", "academy/fixture")
        editor = GitWorkspace(self.repo)
        path = "workbench/part/first.py"
        self.assertEqual(editor.file(path)["revision"], "missing")
        new = editor.save(path, "# new\n", "missing")
        result = editor.commit(path, new["revision"], "feat: add practice source")
        self.assertEqual(
            git(
                self.repo,
                "diff-tree",
                "--no-commit-id",
                "--name-only",
                "-r",
                result["head"],
            ),
            path,
        )
        self.assertEqual(git(self.repo, "status", "--porcelain"), "")

    def test_real_precommit_hook_can_reject_without_touching_index(self) -> None:
        git(self.repo, "switch", "-c", "academy/fixture")
        hook = self.repo / ".git" / "hooks" / "pre-commit"
        hook.write_text("#!/bin/sh\nexit 1\n", encoding="utf-8")
        hook.chmod(0o755)
        editor = GitWorkspace(self.repo)
        current = editor.file("src/notes.py")
        changed = editor.save("src/notes.py", "# rejected\n", current["revision"])
        with self.assertRaisesRegex(GitError, "git_command_rejected"):
            editor.commit("src/notes.py", changed["revision"], "feat: rejected by hook")
        self.assertEqual(git(self.repo, "rev-parse", "HEAD"), self.base_id)
        self.assertEqual(git(self.repo, "diff", "--cached", "--name-only"), "")
        self.assertEqual((self.repo / "src" / "notes.py").read_text(), "# rejected\n")


if __name__ == "__main__":
    # Explicit fixture entry point for browser QA. Production server.py has no
    # origin override: only this fixture routes pushes to the disposable bare repo.
    import argparse
    import uvicorn
    from server import ROOT, create_app

    parser = argparse.ArgumentParser(description="Run disposable Git editor browser fixture")
    parser.add_argument("--demo-port", type=int, required=True)
    opts = parser.parse_args()
    port: object = opts.demo_port
    if not isinstance(port, int) or not 1 <= port <= 65535:
        parser.error("--demo-port must be in 1..65535")

    fixture = LocalGitEditorTests()
    fixture.setUp()
    try:
        bare = fixture.base / "remote.git"
        bare.mkdir()
        git(bare, "init", "--bare")
        git(fixture.repo, "switch", "-c", "practice/browser-fixture")
        editor = LocalTransport(fixture.repo, bare)
        # Exposed solely in the test command's local process output.
        print(f"Fixture: {fixture.repo}\nFixture bare remote: {bare}", flush=True)
        uvicorn.run(
            create_app(fixture.base / "progress.sqlite", ROOT / "dist", workbench=editor),
            host="127.0.0.1",
            port=port,
            proxy_headers=False,
            access_log=False,
        )
    finally:
        fixture.doCleanups()
