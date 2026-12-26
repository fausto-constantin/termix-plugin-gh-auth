# Architecture

## 1. Architectural objective

Integrate Git and GitHub with Termix through the public Plugin SDK. The plugin is an adapter/orchestration layer around Git and GitHub CLI, not a Git implementation, standalone Git server, or general-purpose shell proxy.

## 2. Context diagram

```mermaid
flowchart LR
  U[Termix user] --> T[Termix host]
  A[Termix AI assistant] --> O[Termix Operations]
  T --> P[GitHub Auth plugin]
  O --> P
  P --> W[Plugin-managed workspace]
  P --> G[Git adapter]
  P --> H[GitHub CLI adapter]
  G --> X[git executable]
  H --> Y[gh executable]
  X --> R[GitHub remote]
  Y --> API[GitHub API]
  E[GITHUB_TOKEN secret] --> P
  P -->|GH_TOKEN per process| X
  P -->|GH_TOKEN per process| Y
```

## 3. Runtime components

- **Termix host adapter:** plugin lifecycle, actor context, RBAC, route registration, and Operations registration.
- **Configuration adapter:** reads only the declared `GITHUB_TOKEN` environment variable and reports safe readiness metadata.
- **Process adapter:** wraps `ctx.process.run`, restricts executables to `git` and `gh`, constructs fixed argument vectors, bounds output and duration, caps concurrent child processes at four, and propagates operation cancellation.
- **GitHub CLI adapter:** `gh api user` for identity/authentication, `gh api user/repos` for repository discovery, and the fixed `gh auth git-credential` helper for Git HTTPS authentication.
- **Git adapter:** fixed methods for clone, status, diff, branches, log, checkout, fetch, fast-forward pull, selected-path commit, safe working-tree file read/write/delete, and push.
- **Workspace service:** stores repositories under `ctx.files.dataDir()/repositories`, validates repository identifiers, resolves canonical paths, rejects symlinks and path escapes, preflights the complete `.git` tree for symlinks, special entries, hard links, common-directory/object-alternate redirectors and linked-worktree administration, pins preliminary `core.worktree` identity inspection to the validated workspace, verifies Git's reported worktree/common metadata roots, and prevents duplicate concurrent clones.
- **Operations adapter:** maps manifest-declared action IDs to typed service methods and passes the host's cancellation signal.
- **Routes and UI:** RBAC-protected safe DTO routes and a sandboxed plugin frame for connection state, repository discovery, clone actions, and repository inspection.

## 4. Operations currently implemented

| Operation ID | Risk | Permission | Purpose |
| --- | --- | --- | --- |
| `gh-auth.auth-status` | read | use | GitHub auth readiness |
| `gh-auth.list-remote-repositories` | read | use | List repositories visible to token |
| `gh-auth.list-local-repositories` | read | use | List managed local clones |
| `gh-auth.clone-repository` | change | manage | Clone an approved GitHub repository |
| `gh-auth.repository-status` | read | use | Working tree status |
| `gh-auth.repository-diff` | read | use | Bounded working-tree patch (256 KiB process output cap) |
| `gh-auth.read-file` | read | use | Read a bounded text file from the working tree |
| `gh-auth.repository-branches` | read | use | Local branch list |
| `gh-auth.repository-log` | read | use | Recent commit summaries |
| `gh-auth.create-branch` | change | manage | Create and switch to a validated local branch |
| `gh-auth.checkout-branch` | change | manage | Switch existing local branch |
| `gh-auth.fetch-repository` | change | manage | Fetch from origin |
| `gh-auth.pull-repository` | change | manage | Fast-forward-only pull |
| `gh-auth.commit-changes` | change | manage | Commit explicit selected paths |
| `gh-auth.push-changes` | change | manage | Push current branch to origin |
| `gh-auth.write-file` | change | manage | Atomically create or replace a bounded text file; input is redacted in history |
| `gh-auth.delete-file` | destructive | manage | Delete one regular working-tree file; directories and symlinks are rejected |

All actions declare assistant availability. Termix host policy and administrator enablement still govern whether an assistant can invoke them. Unsigned community plugin actions may remain unavailable to the assistant until the administrator explicitly permits them.

## 5. Trust boundaries

1. **Operator to container:** deployment secret manager injects `GITHUB_TOKEN`.
2. **Container to Termix process:** the deployment environment supplies `GITHUB_TOKEN` to the shared Termix process; the manifest declaration is validation/documentation metadata, not per-plugin isolation.
3. **Plugin to subprocess:** the backend passes `GH_TOKEN` and compatible `GITHUB_TOKEN` only to authenticated `git`/`gh` child processes.
4. **Plugin to filesystem:** filesystem writes are limited by design to the plugin-owned data directory.
5. **User/assistant to operation:** Termix permission and risk policies gate each operation.
6. **Frontend to backend:** only safe JSON DTOs cross the route boundary; no token or raw process environment is returned.

Termix loads plugin backend code in-process. There is no plugin OS sandbox: capabilities are an auditable SDK contract, not a barrier against arbitrary plugin code. Any trusted plugin in the same Termix process can read process.env, including GITHUB_TOKEN. Treat all installed backend plugins as part of the credential trust boundary; use a dedicated Termix instance or a separate credential broker if that trust model is unacceptable.

## 6. Process execution contract

- Fixed executable allowlist: `git`, `gh`.
- Use `ctx.process.run`; never import Node `child_process`.
- Never pass user input as an executable name or raw argv list.
- Never invoke a shell directly.
- GitHub CLI's credential helper is a fixed, trusted helper string interpreted by Git's credential-helper mechanism. No caller-supplied helper or shell text is accepted.
- Disable system/global Git config, hooks, askpass, and pagers; set `GIT_CONFIG_COUNT=0` and empty `GIT_CONFIG_PARAMETERS` to neutralize environment-injected Git config, disable system attributes, and suppress optional index locks. Reject repository-local external filters, credential helpers, URL rewrites, transport/proxy overrides, external diff/text-conversion commands, custom merge drivers, external excludes-file paths, and worktree redirection.
- Apply timeouts, output limits, and AbortSignal cancellation.
- Redact the configured token and authorization headers from returned process output.

## 7. Workspace and sharing model

Repositories are stored under the plugin's own data directory and named from validated GitHub owner/repository identifiers. Each signed-in Termix actor receives a separate workspace under `repositories/<sha256(actor)[0:32]>`; raw user identifiers are not used as filesystem paths. `gh-auth.use` is required for reads and `gh-auth.manage` for mutations. The deployment GitHub token remains shared across actors and represents one GitHub identity.

## 8. Data and persistence

No plugin database is required for the current feature set. Git working trees live in per-actor subdirectories in the plugin data directory. The starter notes schema and migrations have been removed. Tokens and credential-helper output are never persisted. Pre-isolation shared workspace folders are not automatically migrated.

## 9. Error model

Errors are normalized to categories such as `configuration_missing`, `binary_missing`, `authentication_failed`, `invalid_input`, `repository_not_found`, `file_not_found`, `file_too_large`, `workspace_violation`, `operation_conflict`, `process_terminated`, `process_failed`, and `output_limit_exceeded`.

## 10. Deployment architecture

The official image is `ghcr.io/termix-ssh/termix:latest`. Its runtime is based on Node 26 slim and its entrypoint starts the Termix plugin launcher. The repository's additive Dockerfile installs Git and GitHub CLI while preserving the upstream entrypoint, command, and data volume. The Termix process receives the token through the deployment environment. The manifest declaration documents and validates the setting but does not isolate it to this plugin.

## 11. Future extension points

GitHub pull-request/issue workflows, GitHub Enterprise, multi-account credentials, remote SSH-host execution, repository templates, and code-review automation require separate product requirements and threat-model review.


Repository file operations revalidate device/inode identity for both the target and its parent directory around reads, atomic replacements, and deletion. Deterministic regression cases cover target-file and parent-directory replacement for all three operations. This narrows path-swap windows but is not a race-free OS sandbox; the Termix data directory must remain writable only by trusted processes.

The Git workspace adapter treats the complete `.git` tree as untrusted metadata. Its bounded filesystem-only preflight rejects symbolic links, non-regular entries, multiply-linked regular files, `.git/commondir`, object alternate files, and linked-worktree administrative metadata before invoking Git. The preliminary identity command pins `core.worktree` to the already validated worktree path; the subsequent local-config audit rejects any configured override. The policy is centralized in repository-path validation so each operation shares the same metadata boundary. Same-UID filesystem races remain outside this in-process adapter's ability to eliminate completely.
