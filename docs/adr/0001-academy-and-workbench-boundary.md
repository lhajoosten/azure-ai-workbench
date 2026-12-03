# ADR 0001: Keep the Academy and learner application separate
- Status: Accepted
- Date: 2026-12-03

## Context

The Academy provides lessons, questions, progress and an embedded Workbench. The document platform is a different deliverable: understanding and implementing it is the learner's work. Putting the Academy in a separate site alone made its source hard to find and prevented a coherent local flow.

## Decision

Keep the Academy in `academy/`, with its own build, HTTP entry point and SQLite progress database. The workbench embed presents snapshots of public assignment briefs and maps them to objective IDs; source links remain visible and the repository briefs remain authoritative. Do not copy private progress, credentials, the generated build or underlying document-platform solutions into Git. The same frontend can be published as a static private Site, but uses browser storage there and has no access to a local checkout. JSON export/import is explicit.

## Consequences

The learner can inspect, run and change the full stack from one repository. A clean checkout requires a frontend build. Separating storage prevents exercise writes and study analytics from quietly colliding. No hosted synchronization or cloud runtime is implied. Preserve the learner's ownership of W0-01 and its subsequent milestones.
