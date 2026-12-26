# Product and Engineering Roadmap

**Status:** initial implementation in progress. Implementation tasks are tracked separately from test and runtime verification.

## Milestone 0 — Product foundation

**Complete — documentation only**

- PRD and user stories.
- Spec Kit feature specification, plan, and tasks.
- Architecture, engineering, security, testing, deployment, and decision records.
- README and contributor guidance.

## Milestone 1 — Plugin identity and secure foundation

**Implementation present — verification pending**

- Replaced starter identity and notes scaffold.
- Declared GITHUB_TOKEN as a secret environment variable.
- Added fixed-executable process adapter for Git and GitHub CLI.
- Added output bounds, timeouts, cancellation, redaction, and structured errors.
- Added plugin-owned workspace root validation and repository path containment.
- Verify Git worktree, metadata, and common-directory identity; reject external object alternates.
- Implemented per-user workspace directories keyed by a SHA-256 actor digest; reads require `gh-auth.use` and mutations require `gh-auth.manage`.

Authored regression cases now cover active-process cancellation with SIGTERM-to-SIGKILL escalation, timeout termination, and removal of partial clone destinations after failure; execution remains gated.

Repository-local configuration inspection now uses `--no-includes`, allowing the plugin to detect include directives without recursively loading their targets. Remaining: execute automated security tests when authorized, validate SDK behavior, and review remaining Git config/filter edge cases.

## Milestone 2 — GitHub authentication and discovery

**Implementation present — verification pending**

- GitHub authentication status and identity lookup.
- Bounded repository discovery (up to 100 results per operation).
- Missing token and missing binary error states.
- Fine-grained token guidance and rotation documentation.

Authored regression cases now cover missing GitHub CLI and insufficient-token responses; execution remains gated. Remaining: verify token permissions and actual GitHub API/CLI behavior with a least-privilege test token.

## Milestone 3 — Local Git inspection and clone

**Implementation present — verification pending**

- Plugin-managed local repository discovery.
- GitHub HTTPS clone using the fixed GitHub CLI credential helper.
- Status, bounded diff patches, working-tree text-file reads, branches, and recent history.
- Assistant-capable atomic text-file writes that strip executable permission bits on replacement, and destructive-risk single-file deletion with path and symlink constraints.
- Canonical path checks, symlink rejection, and per-repository mutation lock.

Remaining: test path attacks, per-user isolation, actor propagation, clone cleanup, malformed repositories, common-directory and object-alternate redirection, hooks/filters, URL rewrite/include/credential configuration rejection, and output/timeout behavior.

## Milestone 4 — Controlled Git mutations

**Implementation present — verification pending**

- Existing branch checkout.
- Fetch from validated GitHub origin.
- Fast-forward-only pull.
- Explicit-path commit with controlled author identity.
- Push current branch to validated GitHub origin without force options.
- Administrator-only gh-auth.manage permission.

Remaining: verify Git CLI semantics, GitHub permission requirements, approval behavior, and conflict handling in a test instance.

## Milestone 5 — Termix UI and AI assistant workflows

**Implementation present — verification pending**

- Connection dashboard.
- Local and remote repository listing.
- Clone action routed through Termix Operations.
- Repository inspection panel for status, bounded diff, branches, and recent commits, backed by read Operations.
- Seventeen declared and registered operations with assistant surface declarations.
- Explicit dry-run descriptions for clone, branch checkout/creation, fetch, fast-forward pull, explicit-path commit, push, file write, and destructive single-file deletion.

Remaining: mutation UI is deliberately deferred until host approval behavior is verified; operation discovery tests, dry-run/approval behavior for every mutation, destructive file-deletion approval verification, and actual assistant approval verification. Do not add UI mutation paths that bypass Termix Operations approval. Host policy may keep unsigned plugin actions disabled until an administrator permits them.

## Milestone 6 — Deployment, security, and release

**Deployment artifacts present — build not verified**

- Additive Dockerfile extending ghcr.io/termix-ssh/termix:latest.
- Installs Git and GitHub CLI.
- Compose override injects GITHUB_TOKEN from deployment secrets.
- Deployment and secret-rotation guide.
- Declared compatibility matrix and operator handover/release checklist.

Remaining: build the image, verify entrypoint/data volume/runtime user, run non-production integration tests, complete security review, and prepare operator handover.

## Deferred opportunities

- GitHub pull-request and issue workflows.
- GitHub Enterprise Server.
- Multiple GitHub identities and credential profiles.
- Remote Termix host execution.
- Repository templates and organization policy.
- Code review and agent-generated change proposals.
- GitHub Actions observation (not workflow mutation).

## Verification status

Tests, typecheck, plugin validation, build, format checks, Docker build, runtime integration, and assistant behavior have not been run. Do not interpret implementation checkboxes as test pass rate or production readiness. See the Spec Kit tasks and test strategy.


- Extended the Git configuration audit to block repository-local helper commands and external excludes-file/proxy overrides. The regression fixture covers the added keys; execution remains pending owner authorization.


A static review of the new race cases found and corrected an error-normalization defect: deletion previously converted its own `workspace_changed` safety rejection into the generic `file_delete_failed` category. The delete path now preserves intentional `GitServiceError` categories while still normalizing unexpected filesystem errors.


The shared child-process environment now explicitly neutralizes system/global Git config and environment-injected config entries, disables system attributes, and suppresses optional index locks. Regression assertions cover the resulting environment; execution remains pending authorization.


Clone destination handling now reserves the final empty directory before invoking Git and scopes failure cleanup to the reserved directory's device/inode identity. A regression case protects pre-existing destination contents and confirms Git is not invoked on collision; verification remains gated.

Explicit-path commit handling was tightened to avoid a preliminary `git add`: the adapter now relies on `git commit --only` with validated literal pathspecs, rejects duplicate paths, and avoids staging changes in the shared index before commit. Regression cases are authored; CLI semantics and behavior remain pending authorized verification.

Clone completion now validates the resulting Git metadata (worktree root, Git directory/common directory, and external object alternates) before returning success. A corresponding service regression case is authored; verification remains gated.

All nine mutating Operation handlers now explicitly short-circuit dry-run execution after input validation and return `changed: false` without calling the Git service. This supplements manifest-level dry-run descriptions; regression coverage is authored and remains unexecuted.

Repository metadata validation now rejects symlinked object/ref/log directories and config, HEAD, index, and packed-ref files before invoking Git. Authored regression coverage covers representative metadata links; verification remains gated.


The metadata audit now recursively rejects symlinks, special entries, and hard-linked files throughout the complete .git tree (including info, hooks, shallow state, objects, refs, and logs), with explicit 100,000-entry and 16-level limits. T088 subsequently added a deterministic 100,001-entry fixture. T089 adds preflight rejection for common-directory/object-alternate/linked-worktree redirectors and metadata inspection error normalization. Verification remains pending.

The Git metadata boundary now rejects multiply-linked regular files in addition to symlinks and special entries. This prevents in-place metadata updates (for example reflog appends) from mutating an inode also reachable outside the managed repository. The regression case is authored; execution remains gated.


Git metadata redirection is now rejected in the filesystem-only preflight: common-directory markers, object alternate files, and linked-worktree administrative metadata fail before Git starts. The preliminary identity command pins `core.worktree` to the validated workspace path, while the later config audit continues to reject repository-local redirection settings. Regression cases and error-normalization coverage are authored; execution remains gated.
