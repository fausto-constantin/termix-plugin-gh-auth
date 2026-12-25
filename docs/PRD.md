# Product Requirements Document — Termix GitHub Auth

- **Status:** Draft / target definition
- **Product:** Termix GitHub Auth
- **Repository:** `fausto-constantin/termix-plugin-gh-auth`
- **Primary integration:** Termix Plugin SDK, Git, GitHub CLI
- **Initial deployment target:** self-hosted Termix server with a plugin-managed repository workspace

## 1. Executive summary

Termix GitHub Auth will provide a secure bridge between Termix and GitHub-backed source repositories. Authorized users and the Termix AI assistant will be able to perform defined Git workflows through typed Termix plugin Operations. Git performs repository operations; GitHub CLI provides GitHub API access and HTTPS Git credential integration; Termix remains the host, authorization system, and orchestration surface.

The product is not intended to be a general-purpose terminal, remote shell, Git hosting service, or replacement for GitHub.

## 2. Problem statement

AI-assisted workflows often need to inspect and modify source repositories. Giving an agent unrestricted shell access or a raw token creates unnecessary security exposure. A Termix-native integration should provide a small, auditable set of actions, enforce host permissions, keep credentials server-side, and work with the existing Termix plugin architecture.

## 3. Goals

1. Authenticate GitHub CLI and Git subprocesses using a deployment-provided secret.
2. Allow users to discover GitHub repositories available to that credential.
3. Manage a bounded set of repositories in a plugin-owned, per-user workspace.
4. Support common inspect, working-tree file editing, and collaboration workflows through typed operations.
5. Make supported operations available to Termix's AI assistant through the host's Operations system.
6. Provide clear UI visibility into authentication and repository state.
7. Preserve upstream Termix compatibility and avoid modifying Termix core.
8. Provide security controls, documentation, and a testable release process.

## 4. Non-goals for the initial release

- Arbitrary shell, arbitrary executable, or arbitrary Git command execution.
- Remote SSH-host execution or management of arbitrary Termix hosts.
- GitHub Actions workflow management or deployment automation.
- Force push, hard reset, branch deletion, reflog rewriting, or destructive cleanup.
- GitHub Enterprise Server support unless separately validated and specified.
- Multi-account credential selection and credential brokering.
- A Git hosting UI, issue tracker, or full GitHub web client.
- Automatic AI approval of mutating operations.

## 5. Users and primary journeys

### Persona A — Termix administrator

Configures the GitHub token in the Termix deployment environment, installs the plugin, ensures Git and GitHub CLI are available, and grants permissions to appropriate users.

### Persona B — Developer / operator

Connects to the plugin, sees authentication readiness, lists available repositories, clones a repository into the managed workspace, and inspects status, branches, diffs, and history.

### Persona C — AI assistant

Uses only operations explicitly exposed by the plugin and enabled by Termix policy. It can inspect repository context, propose changes, and perform allowed mutations only when the host's approval and permission model permits them.

## 6. Product principles

- **Least privilege:** each operation does one well-defined thing.
- **Secret handling:** credentials never reach browser state or user-visible output; all installed backend plugins remain inside the Termix process trust boundary.
- **Explicit mutation:** writes are separately classified from reads.
- **Safe defaults:** no destructive Git history or repository cleanup operations; deleting one regular working-tree file is a separately declared destructive-risk action requiring manage permission and host approval.
- **Traceability:** operation inputs and outcomes are understandable and auditable without recording secrets.
- **Upstream compatibility:** use public SDK extension points and additive deployment adapters.
- **Honest status:** UI and docs distinguish unavailable, configured, authenticated, and operational states.

## 7. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Read `GITHUB_TOKEN` only in the backend process and treat it as a secret. | P0 |
| FR-002 | Report missing configuration and authentication readiness without disclosing the token. | P0 |
| FR-003 | Execute only fixed `git` and `gh` binaries using validated argv; the plugin never invokes a shell directly (Git's credential helper is a fixed, plugin-owned helper). | P0 |
| FR-004 | Pass credentials explicitly to subprocesses as `GH_TOKEN` and compatible `GITHUB_TOKEN` where required. | P0 |
| FR-005 | Store managed repositories beneath a plugin-owned data directory. | P0 |
| FR-006 | Reject paths that escape the managed workspace, including symlink-based escapes. | P0 |
| FR-007 | Provide typed read operations for authentication, repository discovery, status, bounded diffs, working-tree text-file reads/writes, branches, and history. | P0 |
| FR-008 | Provide an approved clone workflow restricted to supported GitHub remotes. | P0 |
| FR-009 | Provide separately permissioned mutation operations for working-tree file writes/deletes, branch creation/checkout, fetch/pull, commit, and push. Single-file deletion is destructive-risk and cannot delete directories or symlinks. | P1 |
| FR-010 | Expose declared operations to Termix surfaces, including AI assistant when supported/enabled by host policy. | P0 |
| FR-011 | Bound subprocess timeout, stdout/stderr size, and concurrent work. | P0 |
| FR-012 | Redact credentials from process output, errors, and logs. | P0 |
| FR-013 | Provide a UI for connection state, workspace repositories, and operation results. | P1 |
| FR-014 | Return structured errors for missing binaries, invalid input, authorization failures, and Git failures. | P0 |
| FR-015 | Keep user-visible strings localized. | P1 |

## 8. Non-functional requirements

- Security: no secret persistence, no shell execution, workspace confinement, least-privilege capabilities.
- Reliability: process timeouts, bounded output, predictable error mapping, idempotent read operations.
- Performance: avoid blocking the plugin event loop; cap concurrency and output.
- Maintainability: separate Termix adapter, Git process adapter, GitHub CLI adapter, workspace service, and operation definitions.
- Compatibility: follow the installed Termix SDK version and supported Termix API contract.
- Observability: record operation identifiers, duration, exit category, and safe summaries; never record token values.
- Portability: target the platforms declared by the Termix plugin manifest only after validating binary availability and filesystem behavior.

## 9. Authentication and deployment contract

The operator supplies `GITHUB_TOKEN` to the Termix container through its deployment environment or secret manager. The plugin manifest declares it so Termix validation recognizes the environment variable, but it does not isolate the value to this plugin. Termix backend plugins run in-process and other installed backend plugins may read process.env. The plugin passes the token explicitly to child processes because the SDK child-process environment is intentionally minimal.

The initial credential contract uses a GitHub token with only the repository access required by the user's workflows. The exact fine-grained token permissions must be validated against the selected GitHub API and Git transport operations before release. Do not recommend broad classic-token scopes by default.

Both `git` and `gh` must be installed in the runtime. The repository now contains an additive Dockerfile and Compose override extending `ghcr.io/termix-ssh/termix:latest`; these files have not been built or runtime-tested. The adapter must preserve the upstream entrypoint, startup command, and persistent data layout.

## 10. Acceptance criteria

The initial product is acceptable for production testing only when all P0 requirements are implemented and verified, and the P1 requirements are either complete or explicitly deferred in release notes.

- Missing token produces a clear non-sensitive configuration state.
- Valid token can authenticate GitHub CLI and Git HTTPS without token-bearing URLs or persisted plaintext credentials.
- A token can never be retrieved from frontend routes, UI state, logs, or operation output.
- Only declared executables and fixed operation templates can be invoked. Git's credential helper is a fixed plugin-owned helper command; caller-supplied shell/helper text is never accepted.
- Repository paths cannot escape the plugin data directory, including through symlinks.
- Reads, writes, and single-file deletion are separately authorized and correctly risk-classified; file deletion requires destructive-risk approval.
- Assistant actions are discoverable through Termix Operations and respect host permissions/approval.
- Process failures, timeouts, cancellation, large output, and unavailable binaries produce bounded, structured errors.
- Tests cover security boundaries, authorization, and representative success/failure paths.
- Documentation and changelog match the actual implementation.
- The owner has authorized and completed the full verification phase.

## 11. Success measures

- Successful authentication and repository discovery with a least-privilege token.
- Successful completion of supported read and write workflows.
- Zero credential leakage in automated secret-redaction tests.
- Zero workspace escape in path and symlink tests.
- All declared operations have input validation, authorization, and risk classification.
- No regression to Termix plugin lifecycle, frame sandbox, or existing SDK compatibility.

## 12. Risks and open questions

| Risk / question | Mitigation / decision needed |
| --- | --- |
| Termix SDK capability constraints for child processes | Use `ctx.process.run` with `process:spawn`; SDK capability checks are not a substitute for OS/container isolation. |
| Token permission model | Validate fine-grained token permissions for repository listing, clone, pull, and push. |
| GitHub CLI availability in Termix image | Additive custom image; document image update cadence. |
| Per-user workspace | Each signed-in Termix actor receives a separate managed repository directory. The deployment GitHub token remains shared. |
| Concurrent operations on one working tree | Per-repository operation lock and bounded concurrency. |
| AI mutation approval semantics | Confirm exact host Operations risk/approval behavior from SDK guide and tests. |
| GitHub Enterprise support | Keep out of initial scope until base GitHub.com path is stable. |
| Remote host support | Separate future architecture and threat model. |

## 13. Release boundary

The first release is a GitHub-authenticated local workspace integration with bounded text-file read/write and explicitly scoped single-file deletion Operations. Repository-wide deletion, destructive Git history operations, remote-host execution, and broad agent shell access are excluded.


### Filesystem mutation boundary

Assistant file operations are restricted to validated repository-relative UTF-8 text files up to 1 MiB. Reads reject symlinks and non-regular files; writes use same-directory atomic replacement; deletion is limited to one regular file and is a destructive-risk Termix Operation. All three revalidate target and parent device/inode identity at operation boundaries. This reduces, but does not eliminate, host-level TOCTOU risk; trusted-process access to the Termix data directory remains part of the deployment security boundary.
