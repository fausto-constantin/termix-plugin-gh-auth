# Changelog

## 0.1.0

### Added

- Replaced the Hello World notes scaffold with the GitHub Auth plugin identity.
- Added backend GitHub authentication readiness and repository discovery using GitHub CLI, with navigation links reconstructed from validated repository identities.
- Added plugin-managed repository workspace and GitHub HTTPS clone.
- Added typed Termix Operations for repository status, bounded diff, committed file reads, branches, history, checkout, fetch, fast-forward pull, explicit-path commit, and push. Added per-Termix-user repository workspaces with actorless access denied. Added a repository inspection API and UI panel backed by read-risk Termix Operations. Added assistant-capable working-tree text-file reads and atomic, 1 MiB-bounded writes behind manage permission and Termix change-risk handling, with file content redacted from operation history. Added validated local branch creation and switch. Added single-file working-tree deletion as a destructive-risk, manage-only assistant operation; directories and symlinks are rejected. Assistant file replacement now removes executable permission bits while preserving ordinary read/write permissions. Added Git worktree and common-directory identity checks, external object-alternate rejection, per-user mutation locks, and rejection of repository-local filters, transport overrides, URL rewrites, included config, credential settings, and worktree redirection. Origin validation now checks canonical raw GitHub HTTPS URL syntax rather than normalized URL values and propagates operation cancellation through remote checks. Local Git config inspection uses `--no-includes` so it can detect include directives without recursively loading external files.
- Added administrator-level mutation permission and assistant surface declarations.
- Added connection and repository dashboard with remote discovery and clone UI.
- Added additive Docker image and Compose override for Git and GitHub CLI.
- Added backend process/route/permission tests and frontend connection/repository/clone tests (not executed).
- Added validated dry-run descriptions for every Git mutation and authored regression cases for file deletion error categories, process cancellation escalation (SIGTERM followed by SIGKILL after a grace period), process timeout, incomplete clone cleanup, missing GitHub CLI, and insufficient token permissions.

### Security

- Declared `GITHUB_TOKEN` as a secret manifest environment variable.
- Passed credentials explicitly to authenticated subprocesses and added output redaction.
- Added workspace path validation, symlink rejection, process output bounds, timeouts, and cancellation.
- Removed unused starter notes database schema and migrations.

### Documentation

- Added product requirements, Spec Kit, architecture, engineering, security, testing, roadmap, deployment, compatibility matrix, operator handover, and decision records.
- Updated README, AGENTS, and contributor guidance.

### Verification

- Tests, build, typecheck, plugin validation, Docker build, and runtime checks have not been run.


### Security regression coverage

- Added deterministic regression cases for target-file and parent-directory replacement during repository file reads, writes, and deletes. The tests assert safe rejection and preservation of displaced and replacement entries; they have not been executed.

- Expanded the repository-local Git configuration denylist to reject external diff/text-conversion helpers, custom merge drivers, Git proxy overrides, and external excludes-file paths.

- Preserve explicit workspace-change safety errors during single-file deletion rather than collapsing them into generic filesystem failures.


- Hardened the Git subprocess environment against inherited system/global and environment-injected Git configuration, system attributes, and optional index-lock behavior.


- Hardened clone destination reservation and failure cleanup so pre-existing repository paths are preserved and cleanup is limited to the directory identity reserved by the clone attempt.

- Hardened explicit-path commits to use `git commit --only` without a preliminary `git add`, preventing an unnecessary shared-index mutation and preserving unrelated staged paths; duplicate paths are rejected before Git execution. Regression coverage authored, not executed.

- Validate cloned Git metadata and object-store confinement before reporting clone success; added an authored regression case (not executed).

- Map filesystem/repository state-change conflicts to HTTP 409 and invalid branch input to HTTP 400 instead of generic upstream failure responses.

- Added handler-level dry-run guards for all nine mutating Operations. Dry-run execution validates inputs, reports `changed: false`, and never calls the Git service; regression coverage authored but not executed.

- Reject symlinked Git metadata directories and files that could redirect repository reads or writes outside the managed clone; added authored regression cases (not executed).


- Extended Git metadata confinement to recursively reject nested symlinks and special entries in object, ref, and reflog trees, with bounded traversal (100,000 entries / 16 levels). Added nested-path regression cases; tests remain unexecuted.


- Expanded Git metadata confinement from selected object/ref/log trees to the complete .git directory, including info, hooks, and shallow-state paths. Inspection remains bounded to 100,000 entries and 16 levels; regression cases are authored but unexecuted.

- Added a regression case for Git metadata traversal depth overflow; the high-cardinality entry-count limit remains without an automated fixture.

- Reject multiply-linked regular files throughout `.git` metadata inspection so Git metadata writes cannot mutate an inode also reachable outside the managed workspace; add an authored hard-link regression case (not executed).

- Tighten the Git metadata traversal work bound by rejecting an oversized directory listing before per-entry filesystem metadata calls; add a deterministic 100,001-entry regression fixture that does not create a high-cardinality filesystem tree. Test remains unexecuted.

- Reject Git common-directory/object-alternate redirectors and linked-worktree administrative metadata before any Git subprocess; pin preliminary identity inspection to the validated worktree path and normalize metadata disappearance separately from permission/inspection failures. Regression cases authored, not executed.

- Reconciled README, architecture, engineering guidance, feature specification, roadmap, feature inventory, documentation register, and task history with the metadata redirector preflight and inspection error contract; removed contradictory legacy descriptions of partial `.git` traversal.
