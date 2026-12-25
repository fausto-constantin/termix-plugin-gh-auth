# Engineering Guide

## Repository conventions

- Follow the installed `@termix-ssh/plugin-sdk` guide and type declarations; the installed SDK is authoritative.
- Keep the Termix adapter, GitHub CLI integration, Git integration, workspace handling, Operations, routes, and frontend separated.
- Use ESM imports with `.js` extensions for backend modules.
- Keep user-facing strings in `locales/en.json`.
- Every route needs an OpenAPI JSDoc block and matching `authz.json` entry.
- Preserve Termix frame tests and SDK lifecycle conventions.

## Current module layout

```text
src/backend/
  index.ts
  git-service.ts
  operations.ts
  routes.ts
src/frontend/
  index.tsx
tests/backend/
  routes.test.ts
docker/
  termix-gh-auth.Dockerfile
  compose.override.example.yml
```

## Process execution

1. Use `ctx.process.run`; do not import Node `child_process`.
2. The executable is a literal `git` or `gh`.
3. Build argv in operation-specific functions. Never accept arbitrary argv or shell strings.
4. Explicitly pass only required environment values; pass the token only for authenticated calls.
5. Use the process timeout and operation AbortSignal. Cancellation sends SIGTERM and escalates to SIGKILL after a two-second grace period if the child remains active.
6. Bound combined stdout/stderr and redact credentials.
7. Normalize spawn, timeout, cancellation, authentication, and non-zero exit errors.
8. Git's credential helper is a fixed trusted command string passed to Git's helper mechanism; callers cannot change it.

## Git command rules

- Use validated repository identifiers, never arbitrary absolute paths.
- For remote operations, verify the `origin` URL is credential-free GitHub HTTPS.
- Fetch/pull only `origin`; pull must be fast-forward-only.
- Push only the current branch and never force.
- Commits require an explicit list of relative paths and a bounded message. Assistant file writes use validated relative paths, reject symlinks, cap content at 1 MiB, and replace files atomically.
- Disable hooks and system/global Git config for plugin commands.
- Inspect repository-local config without following includes and reject external filters, credential helpers, URL rewrites, transport overrides, and worktree redirection before Git inspection or mutation. Diff inspection also performs this check.
- Disable external diff and textconv for diff inspection.
- Do not enable submodule recursion.

## Workspace and authorization

- Use `ctx.files.dataDir()` and the declared `files:own` capability.
- Resolve canonical paths and reject symlink roots and traversal. For file operations, compare device/inode identities across inspection and open/replace/unlink boundaries; document the residual TOCTOU limitation and rely on the private actor workspace plus trusted-process deployment boundary.
- Repository workspaces are isolated by signed-in Termix actor; the GitHub deployment token remains shared. Mutations require admin-only `gh-auth.manage`.
- Routes enforce Termix RBAC; Operations enforce declared permission and risk.
- Termix plugins run in-process and are not OS-sandboxed. process.env is shared with other backend plugins; a deployment environment secret is not isolated to this plugin. Treat all installed backend plugins as trusted code.

## Termix Operations

Every action must be declared in `manifest.json` and registered exactly once. Keep IDs stable and namespaced. Use `read` for inspection and `change` for repository mutations. Assistant/MCP surfaces are opt-in and remain subject to Termix administrator policy. Handlers must honor their `AbortSignal`.

## Frontend and API

- The frontend calls plugin routes only.
- Return safe DTOs, never process objects, environment variables, or credentials.
- Validate inputs again in the backend even if the manifest has a pattern.
- Use localized text for all user-visible messages.
- Route handlers must have OpenAPI blocks and authz entries.

## Verification

Do not run tests, builds, typechecks, lint/format, plugin validation, Docker validation, runtime debugging, CI/CD, or deployments until the project owner authorizes the verification phase. Never report an unrun check as passed.


Git configuration review also blocks repository-local external diff/text-conversion commands, custom merge drivers, Git proxy overrides, and external excludes-file paths. This prevents supported Git inspection or future mutation paths from invoking repository-configured helper executables or reading an untrusted external excludes file. The service regression fixture includes these keys and expects rejection before transport or mutation commands.


Git subprocesses explicitly disable system and global config files, environment-counted config injection, system attributes, and optional index locks. Keep these environment overrides in the shared process adapter so every Git invocation receives the same baseline; operation-specific `-c` settings remain additive.


Clone workflow reserves the final repository directory with `mkdir` before invoking Git, then clones into that empty directory. Cleanup after failure must compare the destination's device/inode identity with the reservation and must never recursively remove a path that has since been replaced. Keep this identity check adjacent to the cleanup path.

For explicit-path commits, validate every path and reject duplicates, then invoke `git commit --only` with literal pathspecs. Do not run a preceding `git add`: it mutates the shared index before commit and can leave selected paths staged when commit fails. This keeps unrelated staged changes out of the commit and avoids a separate index mutation.

After clone completes, recheck the reserved destination identity and call the repository metadata validator before returning success. This makes clone completion enforce the same worktree/common-directory and object-alternate constraints as later operations.

Route error translation treats `workspace_changed` as an HTTP 409 conflict so callers can safely retry after refreshing repository state; invalid branch input maps to HTTP 400. Keep direct-service and Operation error categories aligned with the route mapping.

Every mutating Operation handler must explicitly honor `context.dryRun`. Validate the same inputs as the real path, return a descriptive outcome with `changed: false`, and do not call the Git service. Keep this guard even when the manifest declares `dryRun: "describe"`; the handler-level check prevents accidental mutation if the host invokes `run` in dry-run mode.

Before invoking Git against a managed clone, inspect the top-level Git metadata entries with `lstat`. Reject symlinks and unexpected entry types for object/ref/log directories and config, HEAD, index, and packed-ref files. Preserve optional metadata entries as optional, but if present they must be real directories or regular files as appropriate.


### Git metadata tree inspection

The repository identity check performs a bounded recursive `lstat` audit of `.git/objects`, `.git/refs`, and `.git/logs` before Git subprocesses run. Symlinks and special filesystem entries are rejected; traversal is capped at 100,000 entries and 16 levels. Keep the bound documented and test representative nested refs, object-store, and reflog paths whenever this code changes. This check does not eliminate same-UID races.


### Git metadata tree inspection

The repository identity check performs a bounded recursive lstat audit of the entire .git directory before Git subprocesses run. This covers info, hooks, shallow state, object/ref/log trees, and other metadata. Symlinks and special filesystem entries are rejected; traversal is capped at 100,000 entries and 16 directory levels. Keep these limits explicit and cover representative paths whenever the scanner changes. This check does not eliminate same-UID filesystem races.

Git metadata inspection rejects both symbolic links and multiply-linked regular files anywhere beneath `.git`. The hard-link rule protects mutable metadata (notably reflogs) from sharing an inode with a path outside the actor workspace. Keep this check in the common repository-path validation boundary so all Git operations inherit it; do not implement operation-specific bypasses.
