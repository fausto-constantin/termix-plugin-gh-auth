# Architecture

## 1. Architectural objective

Integrate Git and GitHub with Termix through the supported plugin SDK while preserving Termix core as an upstream dependency. The plugin is an adapter/orchestration layer, not a Git implementation and not a general-purpose shell proxy.

## 2. Context diagram

```mermaid
flowchart LR
  U[Termix user] --> T[Termix host]
  A[Termix AI assistant] --> O[Termix Operations]
  T --> P[GitHub Auth plugin]
  O --> P
  P --> W[Managed workspace]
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

### Termix host adapter

Owns plugin lifecycle, actor identity, permissions, settings, route registration, and Operations registration. The plugin must not bypass these services or depend on private Termix internals.

### Configuration adapter

Reads the declared `GITHUB_TOKEN` backend environment variable and reports only whether configuration is present and whether authentication succeeds. Never return the value.

### Process adapter

Wraps the SDK process API. It permits only fixed executable names, typed argument builders, explicit environment, timeout, output bounds, cancellation, and safe error mapping. It must never expose a generic command runner.

### GitHub CLI adapter

Uses `gh` for authenticated GitHub API operations and Git credential helper integration. The exact credential helper invocation and supported gh version must be validated against the installed CLI.

### Git adapter

Uses `git` for local repository inspection and collaboration workflows. It accepts repository handles from the workspace service, not arbitrary paths from callers.

### Workspace service

Stores repositories beneath the plugin's own data directory. It validates canonical paths, blocks symlink escapes, applies ownership policy, and coordinates per-repository mutation locks.

### Operations adapter

Maps declared Termix operation IDs to typed service methods. Operation definitions express read/change risk and required permission. The assistant receives only the actions declared and enabled by Termix.

### Frontend

Runs in the Termix plugin frame. It calls only plugin API routes, receives safe DTOs, and never handles tokens or raw environment data.

## 4. Data and trust boundaries

1. **Operator to container:** secret manager / Compose environment injects `GITHUB_TOKEN`.
2. **Container to plugin backend:** backend reads only the declared secret environment variable.
3. **Backend to subprocess:** token is passed explicitly in a minimal process environment for the duration of that invocation.
4. **Backend to GitHub:** `gh` performs API calls and credential-helper exchange.
5. **Backend to filesystem:** workspace service confines repository operations to plugin-owned data.
6. **Termix user/assistant to operation:** Termix permission and risk policy gates every action.
7. **Frontend to backend:** only safe JSON DTOs cross the plugin route boundary.

## 5. Proposed operation surface

Read operations: authentication status, remote repository discovery, local repository listing, status, diff, branch list, recent history.

Mutation operations: clone, checkout, fetch, pull, commit, push.

IDs are provisional until the manifest is finalized. Each operation must have a typed input schema, permission, risk level, bounded result, and stable error contract. No operation may accept an arbitrary shell command or executable path.

## 6. Data storage

The initial design does not require a database for Git working trees. Repositories live in the plugin-owned data directory. If metadata is persisted, it must be minimal (repository identifier, owner, timestamps, and ownership/access metadata) and must not include tokens or credential-helper output.

## 7. Failure model

Normalize failures into categories such as:
- `configuration_missing`
- `binary_missing`
- `authentication_failed`
- `permission_denied`
- `invalid_input`
- `repository_not_found`
- `workspace_violation`
- `operation_conflict`
- `process_timeout`
- `process_failed`
- `output_limit_exceeded`

User-facing errors must be actionable but must not include secrets, raw environment, or unfiltered command output.

## 8. Deployment architecture

The Termix image may not ship with Git and GitHub CLI. Provide a separate additive Dockerfile extending the official Termix image and installing those tools. Do not replace upstream entrypoint/CMD, alter core source, or change the official data volume contract. Inject `GITHUB_TOKEN` using the deployment secret mechanism.

## 9. Future extension points

Remote Termix host support, GitHub Enterprise Server, multi-account credentials, repository templates, PR workflows, and code-review automation require separate requirements and threat-model review. They must be added as adapters/operations without weakening the local workspace security model.
