# Security Model

## Security objectives

Protect the GitHub credential, constrain Git operations, confine repository paths, enforce Termix authorization, and expose only narrow assistant-capable Operations.

## Assets and trust model

Assets include the GitHub token, source code and uncommitted changes, repository metadata, plugin workspace, and Termix user permissions.

Termix runs plugin backend code in-process. There is no plugin OS sandbox. Capabilities are an auditable SDK contract, not a security barrier against arbitrary plugin code. Every trusted backend plugin in the same Termix instance can read process.env, including GITHUB_TOKEN. Therefore all installed backend plugins are inside this credential's trust boundary. Use only trusted plugins in that instance, or move the credential to a separately isolated broker/Termix deployment.

## Secret handling

- Declare `GITHUB_TOKEN` as a secret manifest environment variable.
- Keep it backend-only; never return it in routes, operation data, logs, UI, or telemetry.
- Pass it explicitly as `GH_TOKEN` and, for compatibility, `GITHUB_TOKEN` only to subprocesses that need GitHub access.
- Never put the token in Git remote URLs, command-line arguments, Docker build arguments, Git configuration files, credential files, or source control.
- Redact the exact configured token and common authorization-header forms from subprocess output.
- Use a fine-grained token restricted to only required repositories and permissions. Validate the exact permission set in runtime verification before production.
- Document rotation and revocation.

## Process boundary

- Use `ctx.process.run` with fixed executable names `git` and `gh`.
- Use fixed, operation-specific argv builders. Never accept arbitrary executables or caller-supplied argv.
- Do not invoke a shell directly. Git's credential-helper protocol interprets a fixed, plugin-owned helper command (`gh auth git-credential`); the helper text is constant and cannot be influenced by users or repository data.
- Disable system/global Git configuration, repository hooks, external diff/textconv, askpass prompts, and pagers. Explicitly point both system and global config to `/dev/null`, set `GIT_CONFIG_COUNT=0` and an empty `GIT_CONFIG_PARAMETERS` to neutralize environment-based config injection, disable system attributes, and disable optional index locks. Inspect repository-local configuration with `git config --local --no-includes` so include directives can be detected without recursively loading their targets. Reject repository-local external filters, HTTP proxy/extra-header/TLS overrides, remote transport command overrides, URL rewrite rules, credential settings, included configuration files, and worktree redirection.
- Apply process timeouts, bounded combined stdout/stderr, a four-process concurrency cap, and cancellation. Cancellation sends SIGTERM first and escalates to SIGKILL after a two-second grace period if the child remains active.
- Treat all process output as untrusted and redact before returning it.
- Fail safely when binaries or credentials are unavailable.

## Filesystem boundary

- Store repositories only below `ctx.files.dataDir()/repositories`.
- Derive destination names from validated owner/name identifiers.
- Reject absolute paths, traversal, and symlinked repository roots.
- Resolve canonical paths before operating on a repository. Verify Git's reported worktree root, absolute Git metadata directory, and common Git directory on every repository access; reject worktree/common-directory redirection and external Git object alternates. File reads compare the opened file and parent directory identities with the inspected entries; writes and deletes revalidate parent and target identities immediately before replacement/removal to detect path swaps. This narrows filesystem TOCTOU exposure but is not an OS-level race-free sandbox: only trusted processes should have write access to the Termix data directory.
- Reserve the final empty clone destination before invoking Git. Reject pre-existing destinations; on failure, remove only the directory whose device/inode identity matches the reservation, preserving any replacement path.
- Restrict working-tree file reads/writes and commit paths to validated repository-relative paths; reject traversal, Git metadata paths, pathspec metacharacters, and control characters. File reads accept valid UTF-8 regular files only, reject symlinks with `O_NOFOLLOW`, and are capped at 1 MiB. File writes are UTF-8 text, capped at 1 MiB, reject symlink paths, use a same-directory temporary file plus atomic rename; when replacing an existing file, preserve only read/write permission bits and remove executable bits, and share the actor-scoped per-repository mutation lock. File deletion is limited to one regular working-tree file, rejects directories and symlinks, and is a destructive-risk operation requiring manage permission and host approval.
- The `gh-auth.write-file` content input is typed as an SDK `secret`, so Termix redacts file contents from stored/displayed operation history. The approval description contains only the validated repository and path, never file contents.

## Git transport and repository content

- Accept only canonical raw `https://github.com/{owner}/{repo}[.git]` origin URLs; build remote repository navigation links from validated owner/name metadata rather than trusting API-provided URLs; reject credentials, non-GitHub hosts, all explicit ports (including `:443`), URL rewrites, encoded path separators, trailing paths, dot segments, and unexpected URL paths. Validate the raw URL rather than a normalized URL representation.
- Use the fixed GitHub CLI credential helper for authenticated Git transport.
- Fetch only `origin`; pull uses `--ff-only`; push never uses force options.
- Do not recurse submodules.
- Disable hooks for plugin-invoked Git commands.
- Disable system/global Git config to avoid inheriting untrusted credential helpers or external commands.
- Diff uses `--no-ext-diff` and `--no-textconv`.
- Repository content and local Git configuration remain untrusted. The current implementation still requires security testing for checkout filters, repository configuration, and unusual Git metadata before production readiness.

## Authorization and per-user workspace

- `gh-auth.use` allows authentication/read operations and is assigned to administrators by default; administrators may grant it to selected users.
- `gh-auth.manage` is required for clone, file writes/deletion, branch creation/checkout, fetch, pull, commit, and push; it is assigned to administrators by default. File deletion is destructive-risk and relies on Termix host approval.
- Routes enforce Termix RBAC. Operations declare their permission and risk.
- Assistant availability declarations do not bypass Termix's policy. Unsigned plugin operations may remain disabled for assistant/MCP until an administrator allows them.
- Each signed-in Termix actor receives a separate workspace directory derived from a SHA-256 digest of the actor ID. Anonymous/background calls without an actor are denied workspace access.
- The deployment GitHub token remains shared across users and operations; it is not a per-user GitHub identity.

## Token permission policy

Use a fine-grained token scoped to the intended repositories. The required GitHub permissions for repository listing, clone/fetch/pull, and push must be confirmed against GitHub's current API and Git transport behavior. Do not prescribe broad classic-token scopes without a tested need.

## Operational controls

- Store the token in a deployment secret manager or protected environment.
- Restrict who can edit deployment secrets.
- Rotate/revoke credentials after exposure or administrator changes.
- Pin and update the custom runtime image through a controlled process.
- Protect backups of the Termix data volume; they contain source code and repository metadata.
- Do not include process environments or raw authorization headers in support bundles.

## Security acceptance checklist

- [ ] Token absent from frontend, route responses, operation results, logs, and persisted files.
- [ ] Redaction tests cover stdout, stderr, and process-start errors.
- [ ] No arbitrary shell, executable, or argv operation.
- [ ] Git credential helper remains constant and no token-bearing URL/config is written.
- [ ] Workspace traversal and symlink escape tests pass.
- [ ] Git common-directory redirection and external object alternates are rejected.
- [ ] Per-user workspace isolation and actor propagation are verified in Termix runtime tests.
- [ ] Actor IDs are never exposed in workspace paths, API output, or logs.
- [ ] Mutation permissions and host approval behavior are verified, including destructive-risk single-file deletion.
- [ ] Single-file deletion rejects directories, symlinks, traversal, and Git metadata paths without affecting files outside the workspace.
- [ ] GitHub remote allowlist, canonical raw URL parsing, URL rewrite rejection, included-config rejection, and local transport-override rejection are enforced.
- [ ] Hooks, external diff, textconv, filters, and submodule behavior are reviewed.
- [ ] Timeout, cancellation, output limit, and concurrency tests pass.
- [ ] Missing token/binary and invalid-token paths fail safely.

Security review and owner-authorized verification are mandatory before production test readiness.


Git configuration review also blocks repository-local external diff/text-conversion commands, custom merge drivers, Git proxy overrides, and external excludes-file paths. This prevents supported Git inspection or future mutation paths from invoking repository-configured helper executables or reading an untrusted external excludes file. The service regression fixture includes these keys and expects rejection before transport or mutation commands.


Filesystem replacement regression cases now cover both target-file and parent-directory swaps during reads, writes, and deletes. Each scenario replaces the inspected entry at a controlled `lstat` boundary, expects `workspace_changed`, and verifies that the original entry and replacement remain intact. These tests are authored but have not been executed.


A static review of the new race cases found and corrected an error-normalization defect: deletion previously converted its own `workspace_changed` safety rejection into the generic `file_delete_failed` category. The delete path now preserves intentional `GitServiceError` categories while still normalizing unexpected filesystem errors.

Commit operations now use Git's path-limited `commit --only` mode without a preceding `git add`. This avoids mutating the shared repository index before the commit and keeps unrelated staged paths outside the requested commit. The service rejects duplicate paths before invoking Git; this behavior has authored regression coverage, not yet executed.

A clone is not reported as successful until the reserved destination identity is rechecked and the resulting repository passes the same Git worktree/common-directory and external-object-alternate validation used for subsequent repository access.

All nine mutating operation handlers also enforce a non-mutating `context.dryRun` path: they validate their inputs and return `changed: false` without invoking the Git service. This is defense in depth alongside the manifest `dryRun: "describe"` declarations; regression coverage exercises every mutating operation handler.

Repository validation also rejects symlinked Git metadata entries, including the object store, refs/logs directories, config, HEAD, index, and packed refs. These paths can redirect Git reads or writes outside the managed repository even when the top-level `.git` directory itself is real. Regression cases cover representative directory and file metadata links; they are authored, not executed.


### Nested Git metadata confinement

Before invoking Git for a managed clone, the adapter recursively inspects the `.git/objects`, `.git/refs`, and `.git/logs` trees. Nested symbolic links and non-regular filesystem entries are rejected. Inspection is bounded to 100,000 entries and 16 directory levels; exceeding either bound fails closed with a workspace violation. This narrows metadata redirection paths but is not a race-free filesystem sandbox: the private workspace permissions and trusted-process deployment boundary remain required.


### Complete Git metadata tree confinement

Before invoking Git for a managed clone, the adapter recursively inspects the complete .git directory, not only object, ref, and reflog subtrees. This includes metadata such as .git/info, hook entries, shallow state, and other nested control files. Symbolic links and non-regular filesystem entries are rejected. Inspection is bounded to 100,000 entries and 16 directory levels; exceeding either limit fails closed. This is defense in depth, not a race-free filesystem sandbox; private workspace permissions and the trusted-process deployment boundary remain required.

### Git metadata hard-link confinement

The recursive `.git` metadata inspection also rejects regular files whose link count exceeds one. Symlink checks alone do not prevent a metadata file such as `.git/logs/HEAD` from sharing an inode with a path outside the managed workspace; Git may append reflog data through that shared inode. The adapter fails closed before invoking Git when it detects a multiply-linked metadata file. An authored regression case creates an external file and a hard link under `.git/logs`, then verifies rejection before any Git subprocess and confirms the external contents remain unchanged. This check is defense in depth and does not eliminate same-UID filesystem races.


## Git metadata redirector boundary

Before any Git subprocess is started for a managed repository, the filesystem-only metadata scan rejects `.git/commondir`, Git object alternate files (`objects/info/alternates` and `objects/info/http-alternates`), and linked-worktree administrative metadata (`.git/worktrees`). The preliminary repository-identity command pins `core.worktree` to the already validated workspace path; the subsequent repository-local config audit still rejects a configured `core.worktree` override. This prevents these known metadata redirection mechanisms from being followed during identity inspection. It does not remove same-UID filesystem race risks or provide an OS-level sandbox.
