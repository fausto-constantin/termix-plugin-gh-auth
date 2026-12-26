# Feature and Function Inventory

**Baseline:** source-level reconciliation against main after Git metadata redirector preflight implementation; code change commit 89b36eacbd89f3ba7f67d813e518282753f26317.
**Status vocabulary:** Implemented (source present; verification pending), Partial, Planned, Deferred, Unverified.
**Canonical ownership:** src/backend/git-service.ts owns Git/GitHub and workspace behavior; src/backend/operations.ts owns assistant operation registration/handlers; src/backend/routes.ts owns HTTP/RBAC; src/frontend/index.tsx owns the plugin UI.

## Runtime capabilities

| Capability | Status | Canonical path / contract | Consumers and dependencies | Acceptance evidence / next action |
|---|---|---|---|---|
| Plugin activation and service composition | Implemented — verification pending | src/backend/index.ts | Termix Plugin SDK; routes and operations | Activation tests authored; validate against installed SDK guide and host. |
| GitHub authentication readiness | Implemented — verification pending | git-service.ts; gh-auth.auth-status | GitHub CLI; GITHUB_TOKEN | Missing-token and auth error cases authored; verify least-privilege token in test host. |
| Remote repository discovery | Implemented — verification pending | git-service.ts; gh-auth.list-remote-repositories | GitHub CLI API | Input capped at 100; verify API response and pagination expectations. |
| Actor-scoped workspace | Implemented — verification pending | git-service.ts workspace resolver | Termix actor context; plugin data directory | SHA-256 actor directory and actorless denial; verify isolation and filesystem permissions. |
| Local repository discovery | Implemented — verification pending | git-service.ts; gh-auth.list-local-repositories | Managed workspace | Source-level checks; validate malformed/unsafe entries. |
| Git metadata confinement | Implemented — verification pending | git-service.ts repository-path validation | Managed `.git` metadata tree; Git filesystem semantics | Bounded full-tree scan rejects symlinks, special entries, multiply-linked files, common-dir/object-alternate redirectors, and linked-worktree administrative metadata (100,000 entries / 16 levels); associated regression cases authored; execute tests when authorized. |
| GitHub HTTPS clone | Implemented — verification pending | git-service.ts; gh-auth.clone-repository | Git, GitHub CLI credential helper, gh-auth.manage | Destination reservation, identity-scoped cleanup, metadata validation; verify real clone and token scopes. |
| Repository status and diff | Implemented — verification pending | git-service.ts; gh-auth.repository-status, gh-auth.repository-diff | Git | Output bound and local config audit; verify real Git behavior. |
| Working-tree text-file read | Implemented — verification pending | git-service.ts; gh-auth.read-file | Workspace filesystem | UTF-8, 1 MiB, symlink and identity checks; verify race and size cases. |
| Working-tree text-file write | Implemented — verification pending | git-service.ts; gh-auth.write-file | Workspace filesystem; Termix operation secret input | Atomic replacement, 1 MiB cap, non-executable replacement, history redaction; verify SDK redaction semantics. |
| Single-file deletion | Implemented — verification pending | git-service.ts; gh-auth.delete-file | Workspace filesystem; destructive-risk approval | Regular files only; directories/symlinks rejected; verify host approval and race cases. |
| Branch listing, creation, checkout | Implemented — verification pending | git-service.ts; gh-auth.repository-branches, gh-auth.create-branch, gh-auth.checkout-branch | Git | Branch input validation and mutation locks; verify CLI semantics. |
| Recent commit history | Implemented — verification pending | git-service.ts; gh-auth.repository-log | Git | Bounded to 50 entries; verify output parsing. |
| Fetch and fast-forward pull | Implemented — verification pending | git-service.ts; gh-auth.fetch-repository, gh-auth.pull-repository | Validated GitHub HTTPS origin; GitHub CLI credential helper | No submodule recursion; pull is fast-forward only; verify conflicts/auth scopes. |
| Explicit-path commit | Implemented — verification pending | git-service.ts; gh-auth.commit-changes | Git index and selected literal pathspecs | Uses commit --only, rejects duplicate/unsafe paths; verify staged/unstaged semantics. |
| Push current branch | Implemented — verification pending | git-service.ts; gh-auth.push-changes | Validated GitHub HTTPS origin; GitHub CLI credential helper | No force or tag-following; verify branch and permission behavior. |
| HTTP API and authorization | Implemented — verification pending | src/backend/routes.ts; authz.json | Termix RBAC; Operations | Route and permission tests authored; verify all route/operation gates in host. |
| Plugin UI | Implemented — verification pending | src/frontend/index.tsx; locales/en.json | Termix UI surface; backend routes | Auth state, discovery, clone, repository inspection; mutation UI intentionally deferred pending approval verification. |
| Runtime image adapter | Implemented — build/runtime unverified | docker/termix-gh-auth.Dockerfile; compose override example | Official Termix image, Git, GitHub CLI | Additive image only; build and verify entrypoint, runtime user, mounts before release. |

## Declared and registered Operations

All 17 IDs below are declared in manifest.json and registered in src/backend/operations.ts. Source presence is not proof of SDK/host execution.

| Operation ID | Risk | Permission | Status |
|---|---|---|---|
| gh-auth.auth-status | read | gh-auth.use | Implemented — verification pending |
| gh-auth.list-remote-repositories | read | gh-auth.use | Implemented — verification pending |
| gh-auth.list-local-repositories | read | gh-auth.use | Implemented — verification pending |
| gh-auth.clone-repository | change | gh-auth.manage | Implemented — verification pending |
| gh-auth.repository-status | read | gh-auth.use | Implemented — verification pending |
| gh-auth.repository-diff | read | gh-auth.use | Implemented — verification pending |
| gh-auth.read-file | read | gh-auth.use | Implemented — verification pending |
| gh-auth.repository-branches | read | gh-auth.use | Implemented — verification pending |
| gh-auth.repository-log | read | gh-auth.use | Implemented — verification pending |
| gh-auth.checkout-branch | change | gh-auth.manage | Implemented — verification pending |
| gh-auth.fetch-repository | change | gh-auth.manage | Implemented — verification pending |
| gh-auth.pull-repository | change | gh-auth.manage | Implemented — verification pending |
| gh-auth.commit-changes | change | gh-auth.manage | Implemented — verification pending |
| gh-auth.push-changes | change | gh-auth.manage | Implemented — verification pending |
| gh-auth.write-file | change | gh-auth.manage | Implemented — verification pending |
| gh-auth.create-branch | change | gh-auth.manage | Implemented — verification pending |
| gh-auth.delete-file | destructive | gh-auth.manage | Implemented — verification pending |

## Deferred / non-goals

- Pull-request and issue workflows.
- GitHub Enterprise Server and multiple credential profiles.
- Remote Termix host execution.
- Arbitrary shell/Git argv, force push, hard reset, branch deletion, and repository deletion.
- Mutation UI until Termix host approval semantics are verified.
- GitHub Actions workflow observation/mutation and deployment automation.

## Verification boundary

Automated tests are authored but not run. Typecheck, build, format checks, SDK plugin validation, Docker build, runtime integration, and security verification are not measured. Reconcile this inventory whenever manifest operations, service methods, routes, frontend capabilities, or deployment artifacts change.
