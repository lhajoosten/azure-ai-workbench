# AI-200 Academy

A personal practice environment for Microsoft AI-200. The official exam guide,
checked on December 3, 2026, defines the 27 objectives. The mock exams are original,
not Microsoft exams, and use a 120-minute timer.

## Run locally (Python + SQLite)

Start in `academy/` from the repository root. Use Node.js 24, pnpm 11.25.0,
Python 3.12 and uv.

```sh
pnpm install --frozen-lockfile
pnpm run build
uv sync --locked
uv run --locked python server.py
```

You do not need Node to start the prebuilt distribution.

Open `http://127.0.0.1:8765/` in your browser. The SQLite connection indicator
confirms whether the browser can communicate with the local backend. The default
database is `~/.ai200-academy/progress.sqlite3`. Use `--db` to choose another
private location or `--port` if 8765 is already in use. Stop the server with Ctrl-C.
This is a local, single-user app. Do not expose it on your LAN or the internet.

To migrate from the private site, export your progress under **Progress** and
import the JSON into the local app. The two versions run on different origins,
so there is no automatic transfer or online sync. If changes conflict, you choose
which copy to keep. This replaces one version rather than merging them. A browser
copy remains available during temporary outages.

## Work on the code

```sh
pnpm run format:check
pnpm run lint
pnpm run typecheck
pnpm test
pnpm run build
uv run --locked ruff format --check build.py server.py git_workspace.py tests ../scripts
uv run --locked ty check --error all build.py server.py git_workspace.py tests ../scripts
uv run --locked python -m unittest discover -s tests -v
```

Use `pnpm run format` to apply Oxfmt to the frontend. Use
`uv run --locked ruff format build.py server.py git_workspace.py tests ../scripts`
for Python. Source format checks leave generated output and lockfiles to their
respective build and dependency tools. For the packaged distribution, omit
`../scripts` if you do not have a repository checkout.

The content build checks unique question IDs, objective coverage and mock exam
composition. Answers are present in the browser bundle for self-study, not
hidden from inspection.

## Edit, commit, and push locally

Enable this only if you want to practice with Git. Check your existing GitHub
authentication first and create a branch from the repository root. Use a standard
clone on Linux, macOS, or WSL2. On native Windows the Academy remains available
without the editor. On WSL, prefer a clone in the Linux filesystem.

```sh
git switch -c practice/ai200
cd academy
uv run --locked python server.py --workbench-repo ..
```

Open **Workbench** and choose your assignment. Open or create a file under
`src/` or `tests/`, for example. Save the text, review your diff, enter a
Conventional Commit title, and commit that single file. Review the destination
branch and commit ID, then confirm separately before pushing. Unstaged work
elsewhere is not committed; already-staged changes block the operation. A push
can also publish earlier unpushed commits on your branch. The tool does not push
to main, force-push, or modify GitHub settings.

If Git rejects an operation, inspect the branch, hooks, remote, and credentials
using your normal Git tooling. Do not bypass the rejection or force-push. Keep
secrets out of practice files and study notes.

## Architecture and boundaries

- **React/TypeScript** handles the dashboard, navigation, themes, and quiz form. Radio and menu interactions follow the Radix variant of shadcn/ui. The existing course router owns saved progress and still renders the other course views.
- **Pure domain functions** validate choices, score answers, and calculate percentages. They do not use the DOM, HTTP, or SQLite.
- **Progress sync** validates API responses and uses the same origin. The local service binds only to loopback. A revision conflict stops automatic writes until the user chooses a version.
- **FastAPI** validates data at the HTTP boundary and passes along the typed progress snapshot. The small `ProgressStore` interface decouples storage from HTTP; SQLite performs the atomic compare-and-swap.
- **ChatGPT Sites** publishes only `dist/`. The hosted version stores progress per browser and does not send it to a Python API. Use the local version for backend storage.

## Learning path design

[Microsoft Learn](https://learn.microsoft.com/en-us/training/modules/store-manage-containers-azure-container-registry/)
inspired the focused learning path with explicit knowledge checks. Each Academy
lesson presents the mental model before the technical detail and closes with an
assignment and a check. [Exercism](https://exercism.org/docs/building/tracks/practice-exercises)
inspired the progressive hint approach: help is available when you get stuck,
without putting the solution on the main path. Exam navigation is separate from
the question. The [Microsoft exam sandbox](https://go.microsoft.com/fwlink/?linkid=2226877)
is the reference for the actual exam interface.

## Workbench in the dashboard

The Workbench tab shows the six local exercise briefs, including the prediction,
acceptance criteria, and links to lessons and practice questions. Study notes
share storage with Academy progress. The assignments in `../docs/exercises/`
remain the source of truth; the embedded view uses readable snapshots.

## Decisions and license

See the [ADRs](../docs/adr/). The existing [MIT license](../LICENSE) also covers
the original Academy code in this repository. See [THIRD_PARTY.md](THIRD_PARTY.md)
for dependencies and the shadcn/Radix pattern.
