# Test and Verification Strategy

- Process cancellation and timeout behavior: abort signals should send SIGTERM and escalate to SIGKILL after a two-second grace period if the child ignores termination; timeouts should kill the process and surface a stable timeout category.
- Failed clone cleanup: partial destination contents must be removed only when the destination still has the identity reserved by the clone attempt; a replaced path must be preserved.
- Clone destination collision: existing repository paths and contents remain untouched, and Git is not invoked.
- Clone cleanup race: if the reserved destination is renamed and replaced while Git runs, both the replacement directory and displaced original remain intact.

## Policy

This document defines required verification. It does not assert that any checks have run. The project owner must explicitly authorize the verification phase before tests, builds, typechecks, lint/format checks, Docker validation, runtime debugging, CI/CD, or deployment are executed.

## Current authored tests

- `tests/backend/routes.test.ts`: missing-token route response, operation declaration/registration parity, permission/risk mapping, dry-run descriptions for every Git mutation, destructive deletion dry-run description, repository identifier and branch-name validation, actorless denial, inspection-route authorization, and file-content history redaction.
- `tests/backend/git-service.test.ts`: authenticated child-process environment forwarding, token redaction, missing GitHub CLI binary handling, insufficient-token permission error mapping, and canonical remote-link construction from validated metadata.
- `tests/frontend/activate.test.tsx`: tab/rail registration, authentication state, repository listing, repository inspection, manage-permission-gated clone controls, clone API flow, and clone error state.
- Existing frame-view and frame-app tests remain in place.

These tests have been authored but **not executed**. Per-user workspace separation, hashed directory names, restrictive permissions, actorless denial, Git worktree/common-directory redirection, external object alternates, and repository-local transport override rejection now have dedicated tests. Canonical origin parsing has authored positive coverage for a canonical `.git` URL and negative cases for explicit default ports, trailing paths, dot segments, backslash paths, and encoded path separators; local config tests include URL rewrites, includes, and credential helpers; inspection explicitly uses `--no-includes` to avoid loading external include files. Cancellation signals are forwarded through origin validation. Workspace symlink/path confinement, process timeout/cancellation, clone cleanup, remote allowlisting, filter rejection, Git mutations, and broader authorization denial still need expanded coverage. Branch creation has a dedicated authored service test. Working-tree read/write/delete, atomic overwrite, size-limit, parent/final symlink denial, and file-symlink tests have been authored but not executed. A replacement-permission regression case verifies that assistant writes remove executable bits from existing files. File deletion tests cover regular-file removal and rejection of symlink/directory targets. The write operation's secret-typed input should be verified as redacted in Termix operation history. The concurrency cap, process output limit, Git worktree redirection, and repository-local transport override rejection now have authored tests.

## Test layers

### Unit tests

- Configuration parsing and missing-token state.
- GitHub and Git argument builders.
- Repository and branch input validation.
- Workspace canonicalization and path containment.
- Symlink traversal rejection.
- Output truncation and token redaction.
- Process timeout, cancellation, spawn failure, and exit mapping.
- Per-repository lock behavior.

### Backend integration tests

Use the Termix SDK test context and mocked process adapter where possible:
- Plugin activation without a configured token.
- Auth status with successful and failed gh responses.
- Repository discovery with pagination and malformed output.
- Clone destination validation.
- Git status/diff/log/branch operations.
- Pull/commit/push success and failure paths.
- Authorization denied for users without permission.
- Cross-user repository access denied.
- No route or operation returns a token.

### Route tests

- Every route requires the declared permission.
- Every request validates its body and query parameters.
- Every route has an OpenAPI block and an authz.json entry, including the repository inspection endpoint.
- Error responses are stable and do not expose stderr or secrets.
- Large response payloads are bounded.

### Operation tests

- Every manifest operation has exactly one registered handler.
- Inputs are validated even when called by an assistant rather than the UI.
- Read/change risk is correctly declared.
- Every Git mutation exposes a validated dry-run description that avoids file contents and other secret inputs; mutations respect host permission and approval behavior.
- No operation can invoke arbitrary commands or paths.

### Frontend tests

- Frame restrictions remain satisfied.
- Missing token, missing binaries, authentication failure, ready, loading, empty, and error states render.
- Token never appears in DOM, client logs, or API DTOs.
- User-visible strings are localized.

### Security tests

- Token redaction in stdout, stderr, errors, and structured results.
- Path traversal and symlink escape.
- Git common-directory redirection and external object alternate rejection.
- Canonical raw remote URL allowlist, including explicit default ports, trailing paths, dot segments, backslashes, encoded separators, and credential URL rejection.
- Repository-local URL rewrite, include, credential-helper, transport override, and filter configuration rejection.
- Malicious branch/repository input.
- No shell metacharacter interpretation.
- Repository-controlled hooks, filters, and submodule behavior.
- Output and timeout exhaustion.
- Concurrent mutation locking.

## Required repository checks

After authorization, execute and record:
1. `npm test`
2. `npm run typecheck`
3. `npm run validate`
4. `npm run build`
5. `npm run format:check`
6. SDK migration check if schema/migrations are present.
7. `npm run pack` or the SDK's package validation.
8. Security-focused tests and review.

Do not trigger GitHub Actions or modify CI/CD workflows without explicit approval.

## Runtime verification

Only after separate authorization:
- Build the additive Termix image.
- Confirm Git and GitHub CLI versions.
- Confirm upstream entrypoint, runtime user, and persistent volume remain intact.
- Deploy to a non-production Termix instance.
- Inject a least-privilege test token.
- Verify auth, repo list, clone, read, and permitted mutation workflows.
- Rotate/revoke the test token and confirm failure behavior.
- Verify assistant operation discovery and approval behavior in the actual host.

## Reporting format

For every verification report, separate:
- Implementation completeness estimate.
- Test pass rate (passed / failed / skipped / not run).
- Static checks and build status.
- Runtime/Docker status.
- Security review status.
- Production test readiness: yes/no with blocking reasons.

Never infer test pass rate from implementation completeness.


### Filesystem replacement regression coverage

The authored service suite includes deterministic target-file and parent-directory swap cases for read, write, and delete. Each case replaces the inspected entry at a controlled metadata-check boundary, then asserts the operation fails with `workspace_changed` and leaves both the replacement and displaced original intact. These cases are source-authored only; execute them during the authorized verification phase. Portable path-based Node APIs still cannot provide a race-free directory-handle-relative operation on every supported runtime, so the residual host-level TOCTOU caveat remains.


The unsafe Git-configuration fixture also covers repository-defined external diff commands and text converters, custom merge drivers, Git proxy overrides, and external excludes-file paths. These are rejected by the same pre-operation configuration audit. This regression coverage is authored but unexecuted.


A static review of the new race cases found and corrected an error-normalization defect: deletion previously converted its own `workspace_changed` safety rejection into the generic `file_delete_failed` category. The delete path now preserves intentional `GitServiceError` categories while still normalizing unexpected filesystem errors.


The process environment regression assertion also verifies that Git system/global config files and environment-based config injection are neutralized, system attributes are disabled, and optional index locks are suppressed for child processes.

Clone reservation and identity-scoped cleanup regression cases have been authored; they remain unexecuted.

### Explicit-path commit isolation

The service suite now asserts that commits use `--only` with literal pathspecs, do not issue a preliminary `git add`, and reject duplicate paths before invoking Git. These cases are authored but remain unexecuted pending owner authorization.

Clone success coverage now verifies that the resulting repository metadata is validated before the clone operation reports success; this test is authored but unexecuted.

### Operation dry-run execution

A handler-level regression test invokes all nine mutating Operation handlers with `context.dryRun=true` and asserts `changed: false`. The handlers must validate inputs and avoid Git service calls; this is source-authored coverage and has not been executed.

Repository metadata security tests now include symlinked object-store and refs directories plus config, HEAD, and index files. Each must fail closed with `workspace_violation` before any Git subprocess starts. These cases remain unexecuted.


### Nested Git metadata confinement

The service suite includes nested symlink cases under `.git/refs/heads`, `.git/objects`, and `.git/logs/refs/heads`. Each must fail with `workspace_violation` before any Git subprocess is invoked. The 16-level and 100,000-entry traversal caps both have authored fail-closed regression fixtures. These tests are authored but have not been executed.


### Complete Git metadata confinement

The service suite covers symlinks under .git/refs/heads, .git/objects, .git/logs/refs/heads, .git/info/exclude, .git/shallow, and .git/hooks. Each must fail with workspace_violation before any Git subprocess is invoked. A depth-overflow regression case verifies fail-closed behavior before Git is invoked. The 100,000-entry cap has a deterministic high-cardinality fixture that mocks a 100,001-entry listing and asserts rejection before Git execution. All cases are authored but have not been executed.

- Hard-link confinement: create an external file, hard-link it into `.git/logs/HEAD`, and verify repository access fails with `workspace_violation` before any Git subprocess; verify the external file remains unchanged. This regression is authored and has not been executed.


### Git metadata redirector and inspection error cases

The service suite now includes authored cases asserting that `.git/commondir`, object alternate files, and linked-worktree administrative metadata are rejected before any Git subprocess is invoked. Metadata-directory disappearance (`ENOENT` / `ENOTDIR`) is normalized as `workspace_changed`; permission and other inspection failures remain `workspace_violation`. These regression cases are authored but have not been executed.
