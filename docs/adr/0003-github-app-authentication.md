# ADR 0003: Evaluate GitHub App authorization for repository workflows
- Status: Proposed, not implemented
- Date: 2026-12-03

## Context

The local editor is intentionally limited to one configured practice checkout. Users may later want to sign into GitHub from the Academy and create repositories, branches and pull requests without adopting a broadly scoped token or using the browser's local Git credentials.

## Proposal

Prefer a GitHub App using OAuth user authorization, rather than a classic OAuth App requesting a broad repository scope. Separate the user authorization/session from repository installation selection and from the existing local editor. Keep credentials and token exchange server-side; register the app to an authorized owner, pin approved callback URLs, require anti-CSRF and single-use state, and explicitly support disconnect/revocation. Begin with added-repository selection and read-only identity/metadata. Enable branch and PR creation only for selected installations with the required repository permissions. Creating repositories is a separate capability: verify token eligibility, repository administration permission and owner/organization policy in an isolated setup. Do not widen the default installation to all repositories just to make creation work.

## Acceptance and rollout

1. An authorized owner registers the test app and grants it access to disposable repositories only. GitHub sign-in/consent is a real interactive step, not a mock success.
2. Reject invalid or expired state, stale credentials, and uninstalled repositories. Bound token storage and do not expose tokens to the browser or logs.
3. Preview exact owner/repo/branch/base/head before each write. Use idempotent retry/recovery semantics and record only sanitized receipts.
4. Verify one private test repository creation (or record the precise GitHub restriction without workarounds), one branch creation and one draft PR end to end. Preserve existing permission checks and no public-by-default creation.
5. The local Git workflow remains usable when OAuth is unavailable. The static private Site does not gain a backend by enabling the GitHub App.

Resources: [GitHub App versus OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/best-practices-for-creating-an-oauth-app), [user authorization](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app), [repository creation](https://docs.github.com/en/rest/repos/repos#create-a-repository-for-the-authenticated-user), [branch references](https://docs.github.com/en/rest/git/refs#create-a-reference), and [pull requests](https://docs.github.com/en/rest/pulls/pulls#create-a-pull-request).
