# Feature Specification: GitHub-authenticated Git assistant

- **Feature ID:** 001
- **Status:** Draft
- **Product:** Termix GitHub Auth

## Summary

Provide a Termix-native, permission-gated interface for GitHub repository workflows. The plugin uses Git for working-tree operations and GitHub CLI for GitHub API and credential-helper integration. Termix Operations are the contract exposed to the AI assistant and other host surfaces.

## User stories

### US-001 — Configure GitHub access (P0)

As a Termix administrator, I want to provide a GitHub token through the Termix deployment environment so that plugin operations can authenticate without exposing the credential to users.

**Acceptance scenarios**
- Given no `GITHUB_TOKEN` is configured, when the plugin checks readiness, then it reports a configuration-required state without crashing or exposing environment details.
- Given a token is configured, when the plugin checks readiness, then it reports only safe authentication metadata (for example authenticated account/login if the provider response permits it).
- The token never appears in route responses, operation results, frontend state, logs, or Git remote URLs.

### US-002 — Discover repositories (P0)

As an authorized user or assistant, I want to list repositories accessible to the configured GitHub identity so that I can select a project to work on.

**Acceptance scenarios**
- Given a valid token, repository listing returns bounded, structured repository metadata.
- Given an invalid or insufficient token, the operation returns a safe authentication/authorization error.
- Inputs for pagination, sort, and filters are validated and bounded.

### US-003 — Clone into managed workspace (P0)

As an authorized user, I want to clone a selected GitHub repository into the plugin workspace.

**Acceptance scenarios**
- Only supported GitHub HTTPS or explicitly allowed SSH remote forms are accepted; initial default should be HTTPS.
- Destination is derived from validated owner/repository identifiers or safely resolved beneath the workspace.
- Existing destinations are not overwritten.
- Clone is time-bounded, output-bounded, and serialized against conflicting operations.
- The final empty destination is reserved before Git starts. Failure cleanup removes it only if its device/inode identity still matches the reservation; pre-existing and replacement paths are preserved.
- Token is not inserted into the clone URL.

### US-004 — Inspect repository state (P0)

As a developer or assistant, I want to inspect status, diff, branches, and recent commits to understand the current working tree.

**Acceptance scenarios**
- Repository identifier resolves only to a repository beneath the managed workspace.
- Read operations do not modify repository state.
- File reads are restricted to validated repository-relative working-tree paths, reject Git metadata paths and symlinks, and are capped at 1 MiB. File writes accept text only, reject traversal and symlinks, are capped at 1 MiB, and atomically replace the target while stripping executable permission bits and preserving only ordinary read/write permissions.
- Diff and log output have explicit size and count limits.
- Sensitive remote URL credentials are redacted before output.

### US-005 — Perform collaboration changes (P1)

As an authorized developer, I want to switch branches, fetch/pull, commit, and push through explicit operations.

**Acceptance scenarios**
- Each mutation has a dedicated operation with validated inputs.
- Each mutation is declared with an appropriate change risk and permission.
- Commit author configuration is controlled by plugin/admin policy, not arbitrary untrusted values.
- Push targets are restricted to approved GitHub remotes and do not permit force push.
- Operation results summarize the change without returning secrets.

### US-006 — Use Git through the AI assistant (P0)

As a user, I want the assistant to call explicit Git operations so that it can inspect a repository and help with development without unrestricted shell access.

**Acceptance scenarios**
- Every assistant-capable operation is declared in the manifest and registered by the backend. The assistant can read and write bounded working-tree text files through dedicated read/change-risk operations. The assistant can create a new validated local branch and switch to existing validated branches. It can delete one regular working-tree file only through a destructive-risk operation requiring manage permission and host approval; directories and symlinks are not supported.
- Read and mutation operations are distinguishable by risk and permission.
- Host authorization and approval policies are respected.
- No operation accepts arbitrary executable names or arbitrary command-line arguments. Git's credential-helper protocol uses a fixed, plugin-owned helper command and accepts no caller-provided shell text.

### US-007 — Understand connection and workspace status (P1)

As a user, I want a plugin tab showing authentication readiness, available repositories, and local workspace state.

**Acceptance scenarios**
- UI reports missing binary, missing token, authentication failure, and ready states distinctly.
- Users can inspect a local repository's status, bounded diff, local branches, and recent commit summaries from the plugin tab.
- UI never receives the token.
- Loading, empty, error, and partial-result states are accessible and localized.

## Functional requirements

- **FR-001:** Declare `GITHUB_TOKEN` in the plugin manifest as secret; requiredness must be chosen to allow safe activation when unconfigured, with readiness reported explicitly.
- **FR-002:** Use `ctx.process.run` with fixed executable names and argument arrays; do not invoke a shell directly or accept caller-provided command text. The Git credential helper is a fixed plugin-owned helper string.
- **FR-003:** Explicitly provide child-process env values needed by GitHub CLI.
- **FR-004:** Use a Git credential helper integration; never persist plaintext token credentials.
- **FR-005:** Store data under the plugin-owned data directory.
- **FR-006:** Canonicalize paths and reject traversal and symlink escape.
- **FR-007:** Enforce process timeout, output cap, and concurrency cap.
- **FR-008:** Register only declared operations and validate all inputs at the operation boundary.
- **FR-009:** Use route RBAC and manifest permission definitions for UI/API access.
- **FR-010:** Return stable structured errors with safe user-facing messages.
- **FR-011:** Redact token and authorization material from all output.
- **FR-012:** Add OpenAPI comments, authz entries, and tests for each route.

## Constraints

- Termix plugin API 2 and installed SDK types are authoritative.
- The backend must use only public plugin SDK APIs.
- The frontend runs in the Termix plugin frame and can call only plugin routes. Termix backend plugins run in-process without an OS sandbox; all installed backend plugins are in the process.env credential trust boundary.
- Child-process environment is minimal; required env values must be passed explicitly.
- Each signed-in Termix actor receives an isolated local plugin-managed workspace derived from a SHA-256 digest of the actor ID; calls without a current actor fail closed. The deployment GitHub token remains shared. Reads require `gh-auth.use`, mutations require `gh-auth.manage`. It is not arbitrary Termix hosts.
- The plugin must not alter Termix core or its upstream Docker startup behavior.

## Out of scope

Arbitrary shell, remote SSH host command execution, destructive Git operations, force push, hard reset, workflow/deployment control, and unreviewed multi-account credential brokering.

## Definition of done

A story is done only when implementation, authorization, localization, automated coverage, documentation, changelog, and required verification are complete. The feature is not production-test-ready merely because code compiles; security acceptance criteria and owner-authorized verification are required.


Git configuration review also blocks repository-local external diff/text-conversion commands, custom merge drivers, Git proxy overrides, and external excludes-file paths. This prevents supported Git inspection or future mutation paths from invoking repository-configured helper executables or reading an untrusted external excludes file. The service regression fixture includes these keys and expects rejection before transport or mutation commands.

- **FR-013:** Explicit-path commits must use literal validated pathspecs with `git commit --only`, reject duplicate paths, and must not run a preliminary `git add` that mutates the shared index before commit. Unrelated staged paths must remain outside the selected-path commit.

- **FR-014:** A clone may be reported successful only after the reserved destination identity and resulting Git worktree, metadata directory, common directory, and object-store confinement have been validated.

- **FR-015:** Every mutating Operation handler must explicitly honor `context.dryRun`, validate its inputs, return `changed: false`, and perform no Git service or filesystem mutation even when the manifest also declares a dry-run description.

- **FR-016:** Before invoking Git, validate relevant Git metadata entries with `lstat`; reject symlinked or wrong-type object/ref/log directories and config, HEAD, index, or packed-ref files so repository metadata cannot redirect reads or writes outside the managed clone.


### Git metadata tree confinement

The adapter MUST reject nested symbolic links and non-regular entries beneath `.git/objects`, `.git/refs`, and `.git/logs` before invoking Git. Recursive inspection MUST fail closed beyond 100,000 entries or 16 directory levels. This is a defense-in-depth check, not a race-free OS sandbox.


### Complete Git metadata tree confinement clarification

The metadata confinement requirement applies to the entire .git directory, including info, hooks, shallow-state files, and nested object/ref/log data—not only selected metadata subdirectories. The scanner MUST reject symlinks, non-regular entries, multiply-linked regular files, `.git/commondir`, object alternate files, and linked-worktree administrative metadata, and MUST fail closed beyond 100,000 entries or 16 directory levels before invoking Git. The preliminary identity command MUST pin `core.worktree` to the validated worktree path; the later local-config audit MUST reject repository-local `core.worktree` overrides. Metadata disappearance MUST map to `workspace_changed`; permission and other inspection failures MUST map to `workspace_violation`. This is defense in depth and not an OS-level sandbox.

- **FR-017:** Recursive Git metadata inspection MUST reject regular metadata files with a link count greater than one, in addition to symbolic links and special filesystem entries, before invoking Git. This prevents in-place metadata writes from modifying a shared inode reachable outside the managed workspace. This is defense in depth, not a race-free sandbox.

- **FR-018:** Filesystem-only Git metadata preflight MUST reject common-directory markers, object alternate files, and linked-worktree administrative metadata before any Git subprocess. Preliminary identity inspection MUST pin `core.worktree` to the validated worktree path; local repository configuration MUST continue to reject a configured `core.worktree` override.
- **FR-019:** Git metadata inspection MUST distinguish disappearance/replacement errors (`ENOENT` / `ENOTDIR`) as `workspace_changed` from permission and other inspection failures as `workspace_violation`.
