# Implementation Plan: GitHub-authenticated Git assistant

## 1. Technical context

The plugin is built on the Termix Plugin SDK (API 2). The backend runs in-process within the Termix server and communicates with the host through the public plugin context. It is not an OS security sandbox. The frontend is a sandboxed frame. Typed Operations declared in `manifest.json` and registered through the SDK are the integration boundary for Operations Center, Automations, CLI, mobile, command palette, and assistant surfaces supported by the host.

The implementation must follow the exact installed SDK guide and types. This plan is architectural intent, not a substitute for SDK verification.

## 2. Target module boundaries

| Module | Responsibility |
| --- | --- |
| `config` | Read and validate deployment configuration; never expose secrets. |
| `process` | Narrow process adapter: fixed executable allowlist, argv-only execution, timeout, bounded output, cancellation, redaction. |
| `github` | GitHub CLI adapter for auth status, identity, repository discovery, and API-backed metadata. |
| `git` | Typed Git adapter for status, diff, branches, history, clone, fetch/pull, checkout, commit, push. |
| `workspace` | Plugin-owned workspace root, canonical path checks, symlink containment, repo metadata and locking. |
| `operations` | Input schemas, permission/risk mapping, Termix operation registration. |
| `routes` | RBAC-protected UI API with OpenAPI documentation. |
| `frontend` | Localized connection and repository dashboard; no credential handling. |

## 3. Process execution contract

- Executables are fixed to `git` and `gh`; caller input never selects the executable.
- Arguments are constructed by typed functions and validated values.
- Do not invoke a shell directly, use eval, or accept user-provided command text/argv. Git's credential-helper protocol receives only the fixed plugin-owned `gh auth git-credential` helper string.
- Pass a minimal explicit environment; include `GH_TOKEN` and only required compatibility variables. Explicitly point system/global config files to `/dev/null`, set `GIT_CONFIG_COUNT=0` and empty `GIT_CONFIG_PARAMETERS`, disable system attributes, and suppress optional index locks so inherited Git configuration injection cannot silently alter command behavior.
- Avoid inheriting or serializing unrelated environment variables.
- Apply timeout, maximum stdout/stderr bytes, concurrency limits, and cancellation.
- Treat process output as untrusted; redact credentials and sanitize error summaries.
- Handle spawn error, signal termination, non-zero exit, timeout, and malformed output distinctly.

## 4. Authentication flow

1. Operator configures `GITHUB_TOKEN` in the Termix container environment or secret manager.
2. Plugin manifest declares the variable as secret.
3. Backend checks presence without logging or returning its value.
4. A short-lived subprocess receives `GH_TOKEN` explicitly.
5. Git HTTPS authentication delegates to `gh auth git-credential` through a per-invocation Git configuration, subject to exact CLI syntax verification.
6. No token-bearing URL, global Git config, repository config, or credential file is written.

Whether the manifest should mark the variable required is an implementation decision: activation should ideally remain healthy when the secret is absent so the UI can explain configuration state. Confirm this against SDK validation and deployment behavior.

## 5. Workspace and isolation

- Workspace root comes from `ctx.files.dataDir()` or the current SDK-approved equivalent.
- Repository keys use validated owner/name or generated stable IDs, never arbitrary absolute paths.
- Resolve canonical paths before every operation.
- Reject symlinks or resolved paths that escape the workspace.
- Each signed-in Termix actor receives a workspace keyed by a SHA-256 digest of their actor ID; the deployment GitHub token remains shared. Calls without a current actor fail closed.
- Serialize mutating operations per repository to avoid concurrent index/worktree corruption.
- Define retention and quota limits before production use.

## 6. Operation design

Implemented read operation IDs:
- `gh-auth.auth-status`
- `gh-auth.list-remote-repositories`
- `gh-auth.list-local-repositories`
- `gh-auth.repository-status`
- `gh-auth.repository-diff`
- `gh-auth.read-file`
- `gh-auth.repository-branches`
- `gh-auth.repository-log`

Implemented mutation operation IDs:
- `gh-auth.clone-repository`
- `gh-auth.write-file` (change risk; content redacted in history)
- `gh-auth.create-branch`
- `gh-auth.checkout-branch`
- `gh-auth.fetch-repository`
- `gh-auth.pull-repository`
- `gh-auth.commit-changes`
- `gh-auth.push-changes`

Implemented destructive operation IDs:
- `gh-auth.delete-file` (manage permission; regular files only; directories and symlinks rejected)

Operation IDs are stable and namespaced by the manifest plugin ID. Every operation is declared in the manifest and registered exactly once with bounded inputs, permission, scope, risk, result schema, and failure behavior. No arbitrary command operation.

## 7. API and UI

The UI should call plugin routes only. Route handlers use Termix RBAC and validate every request independently of frontend validation. Routes return safe DTOs and never raw process environment or secrets. The UI should distinguish not-configured, missing-binary, unauthenticated, authenticated, and degraded states.

## 8. Delivery sequence

1. Replace template identity and scaffolding.
2. Establish configuration, workspace, and process adapters.
3. Implement GitHub authentication and repository discovery.
4. Implement safe local Git inspection.
5. Add clone and mutation operations with risk gates.
6. Add routes and UI.
7. Add Docker extension and deployment docs.
8. Complete tests, security review, SDK validation, packaging, and release docs after owner authorization.

## 9. Key technical risks

- SDK process and filesystem capabilities must be declared. Termix plugins run in-process without an OS sandbox; any backend plugin can read process.env and the GITHUB_TOKEN credential trust boundary includes all installed backend plugins.
- The exact Git credential-helper command syntax must be validated.
- GitHub fine-grained token permissions differ by API and Git transport behavior.
- A shared service token can create a cross-user trust boundary; user/repository ownership must be explicit.
- Git and gh versions in the custom runtime image need a documented update policy.
- Termix operation approval semantics must be confirmed rather than assumed.
