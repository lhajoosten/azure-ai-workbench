# ADR 0002: Opt-in Git actions from the local Workbench
- Status: Accepted
- Date: 2026-12-03

## Context

The learner should be able to edit source, review the exact difference, commit and push without changing contexts. Hosting a terminal, sharing credentials with JavaScript or permitting arbitrary worktrees would exceed the request.

## Decision

The local FastAPI server enables Git only with `--workbench-repo`. It validates loopback Host, same Origin, its explicit client header, a standard checkout of `lhajoosten/azure-ai-workbench`, and the evaluated fetch/push destinations. The application cannot access Git through the hosted Site. No OAuth token or raw Git stderr is exposed to the browser. The existing OS-level Git credential helper or SSH agent remains responsible for GitHub authentication.

Allow portable UTF-8 practice-source paths, not app internals, dotfiles or sensitive names. Reject unsafe links, unknown revisions, unsupported branches and a staged index. Reserve Git's index lock, stage only the review-confirmed path in a temporary index, check the exact staged bytes, and respect normal commit hooks. Verify the resulting tree before replacing the normal index. Push only the explicitly confirmed HEAD to the corresponding exercise branch, never force or auto-push. A push can carry prior unpushed commits on that branch. It does not create repositories or open PRs.

## Consequences

The editor requires a normal POSIX Git checkout (Linux, WSL2 or macOS); native Windows can still run the Academy without the editor. Linked Git worktrees and custom/fork remotes are not supported in this slice. Concurrent external activity that invalidates a revision or branch is rejected or surfaced for manual review. Tests cover a disposable local bare remote and are not proof that the learner's GitHub credentials are configured. The learner explicitly decides what to commit or push; no exercise solution is provided.
