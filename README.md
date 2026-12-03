# Azure AI Workbench

A study-oriented document-processing application for learning how to build, deploy, and operate AI backends on Azure while preparing for AI-200.

**The deliverable is both a working application and the ability to explain, change, and troubleshoot it independently.** An agent completing the roadmap on the learner's behalf would defeat the purpose of this repository.

## Current status

The [AI-200 Academy](academy/README.md) runs locally and includes a Workbench view for the practical track. The document-processing application and Azure infrastructure are not implemented. Start with the [Academy handoff](docs/ACADEMY_HANDOFF.md); the first implementation session is still learner-owned W0-01.

## Run the Academy locally

Use Node.js 24 and Python 3.12. The commands below use a POSIX shell (Linux, macOS, or WSL).

```sh
cd academy
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
npm ci
npm run build
python server.py
```

Open `http://127.0.0.1:8765/` and choose **Workbench**. The Academy is a
single-user app bound to loopback; do not expose it on your LAN or the
internet. Progress is stored locally in `~/.ai200-academy/progress.sqlite3`.
Use `--db` to choose another local file or `--port` if 8765 is already in use.
Neither running the dashboard nor building it provisions anything in Azure.

To verify changes from the `academy/` directory, run `npm run typecheck`,
`npm run lint`, `npm test`, and `npm run build`. Install `mypy==2.4.1` for
static Python checks, then run `python -m unittest discover -s tests -v` and
`python -m mypy --strict server.py git_workspace.py tests`. From the repository
root, `python3 scripts/check_academy_materials.py` validates the objective links.

### Optionele Git-workflow

[Start de lokale Workbench met Git](academy/README.md#lokaal-schrijven-committen-en-pushen) om toegestane oefenbestanden te schrijven, één gereviewde wijziging te committen en apart een push te bevestigen. De normale Academy-start geeft geen Git-toegang.

[Architectuurbesluiten](docs/adr/) beschrijven de scheiding tussen Academy en oefenproject, de lokale Git-grens en het voorstel voor GitHub App-autorisatie.

## The application

Build a document-processing inbox: submit a synthetic document, receive a processing job, inspect its progress and extracted content, recover from failures, and eventually search across documents using embeddings.

Start with UTF-8 text and Markdown. Add PDF extraction and semantic retrieval after the processing lifecycle is understood. Use a CLI or the API first; a small React interface is a later exercise.

## Start here

1. Read [the project brief](docs/PROJECT_BRIEF.md) for the product, scope, and technical expectations.
2. Read [the learning roadmap](docs/LEARNING_ROADMAP.md) for milestones and evidence of understanding.
3. Open a local coding agent and use [the first-session prompt](docs/START_HERE.md).
4. Keep [the learning log](docs/LEARNING_LOG.md) updated so the next session resumes at the right point.

The [exercise catalogue](docs/exercises/README.md) contains six local assignments and 27 Azure assignments, linked to the exam objectives. Begin with [W0-01](docs/exercises/WARMUP.md#w0-01); each brief defines the starting conditions, tasks, observable completion conditions, and transfer challenge without providing the solution.

Use [the exam-coverage checklist](docs/EXAM_COVERAGE.md) to track individual objectives during formal study. Copy [the Azure lab template](docs/AZURE_LAB_TEMPLATE.md) when introducing a cloud experiment.

[AGENTS.md](AGENTS.md) defines the agent's teaching contract. It applies from the first session, including environment setup.

## Working agreement

- One small learning objective at a time.
- Predict a behavior, implement or inspect a small change, run it, explain the result, and try a variation.
- Ask for hints, a demonstration, pairing, or a review when useful.
- Track implementation progress separately from demonstrated understanding.
- Leave cloud infrastructure until the relevant lesson, with an explicit budget and teardown plan.

## Study scope

The project provides exercises for containers, vector-enabled data services, messaging, serverless execution, secrets, configuration, and observability. It supplements the official course; it is not a complete exam-preparation product or a guarantee of certification readiness.

Azure alternatives belong in focused comparison labs. The main application does not need to run three databases or three hosting platforms simultaneously.

The warm-up ends with a single-worker local flow and one observed failure with manual recovery. Advanced worker recovery and concurrency are formal-study exercises, not prerequisites for starting the course. Allow roughly 8–12 hours for the reduced foundation, adapting to actual progress.

## Official references

- [AI-200T00 course](https://learn.microsoft.com/en-us/training/courses/ai-200t00)
- [AI-200 study guide](https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/ai-200)
- [Azure AI Cloud Developer Associate](https://learn.microsoft.com/en-us/credentials/certifications/azure-ai-cloud-developer-associate/)

Curriculum mapping reviewed on 2026-12-03. Recheck the official objectives before the December study period and before booking the exam.

## License

[MIT](LICENSE), inclusief de eigen Academy-code. De [third-party notices](academy/THIRD_PARTY.md) blijven van toepassing op externe componenten.
