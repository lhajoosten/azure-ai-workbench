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
uv run --locked ruff format --check build.py server.py git_workspace.py github_auth.py github_routes.py tests ../scripts
uv run --locked ty check --error all build.py server.py git_workspace.py github_auth.py github_routes.py tests ../scripts
uv run --locked python -m unittest discover -s tests -v
```

Use `pnpm run format` to apply Oxfmt to the frontend. Use
`uv run --locked ruff format build.py server.py git_workspace.py github_auth.py github_routes.py tests ../scripts`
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

## Experimental local GitHub App sign-in

This optional identity check is off by default. It does not create repositories,
branches or PRs, and it does not replace the local Git credential helper.

For a real consent test, register an authorized GitHub App with a callback of
`http://127.0.0.1:8765/api/github/callback` for the default port. If you choose a
different port, register that exact callback. Keep expiring user tokens enabled.
Use a disposable app with no write repository permissions for authentication-only
testing. Set the following variables in the local server process using your OS
secret manager or another private environment mechanism:

- `ACADEMY_GITHUB_CLIENT_ID`: the GitHub App client ID.
- `ACADEMY_GITHUB_CLIENT_SECRET`: the corresponding secret; never commit or paste it into chat.
- `ACADEMY_GITHUB_EXPECTED_LOGIN`: the authorized account (defaults to the project owner's login).

Open exactly `http://127.0.0.1:8765/` (not `localhost`), choose **Workbench**,
and select **Sign in with GitHub**. The browser handles GitHub consent directly.
The server verifies the selected account and stores only an expiring local
identity, not tokens. **Forget local sign-in** discards that local identity;
revoke the app separately in GitHub settings if desired. Neither the hosted Site
nor your study progress receives credentials. The current integration has
synthetic-provider and real loopback-route tests; live consent still requires
an app supplied by an authorized owner.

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

## Practice, backups and local support

The Question Bank combines objective, difficulty and review filters. Bookmarks
and the last filter settings stay in your local progress. The clock records
time on a submitted practice attempt and never affects scoring. Mock exam forms
do not share questions with each other, but the Question Bank may expose an item
before you take a mock; first-exposure scoring excludes such attempts.

Export a versioned study backup under **Progress**. Existing valid v1 exports
still import. Review the counts and most recent activity before replacing data.
An invalid, oversized or cancelled import leaves the existing copy intact.

On the local server, **Progress → Local service diagnostics** checks SQLite
readiness and shows which optional capabilities were configured. The copyable
summary does not include credentials, local paths, file contents or study
records. It does not attempt a live sign-in or test a remote Git push.

The linked Workbench assignment briefs remain learner-owned. Do not copy
credentials or private document data into exercise notes or Git diffs.

## Overview design

The Overview prioritizes the next study activity, then the three-week learning
path and exam-domain evidence. The active palette uses the same semantic tokens
as the lesson reader and quizzes; decorative textures remain in the theme
picker, not behind study content. Lesson reads and objective evidence are
separate measures and neither is presented as an official exam score.

## Use the Learning Path

Select a week and a session, or open a week from the Overview. Without a deep
link, the planner selects the first session with an unread lesson. Counts show
lesson reads, not mastery or completed labs. The assessment review remains
available after all lessons have been read.

Open a lesson or practise its objective directly. Session reflections save
as you type, with the same keys used by older Academy backups. Expand
**Study dates** to add an optional start date; it does not create events.

## Use Workbench and the course libraries

Workbench opens the current assignment first. **Change assignment** searches
all six local exercises without taking space from the brief. **Record evidence**
moves to the existing private note editor; save the note before leaving.
Related practice, the transfer question, and source links are available below
the note. The optional Git editor and GitHub App sign-in still require the local
backend and the appropriate configuration.

Lab, scenario, and mock-exam listings use compact rows. In Progress,
**Knowledge by domain** separates objective-level evidence from readiness.
Timed simulations show a sticky countdown above the question while preserving
the existing timer, submission, and grading rules.
