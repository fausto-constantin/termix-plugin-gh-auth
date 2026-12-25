# Termix GitHub Auth — Documentation Index

Termix GitHub Auth is an early implementation of a Termix plugin that provides GitHub authentication readiness, repository discovery, managed Git workflows, and assistant-capable typed Operations.

**Current state:** the manifest, backend service, routes, frontend, Docker adapter, and 17 declared/registered Operations are implemented at source level. Tests have been authored but not executed; SDK compatibility, builds, plugin validation, Docker behavior, and runtime integration remain unverified. This is not a production-readiness claim.

## Start here

- [Product requirements document](PRD.md)
- [Architecture and trust boundaries](architecture.md)
- [Engineering guide](engineering-guide.md)
- [Security model](security.md)
- [Deployment guide](deployment.md)
- [Testing and verification strategy](testing.md)
- [Delivery roadmap](roadmap.md)
- [Feature and function inventory](feature-inventory.md)
- [Documentation register](register.md)
- [Architecture decision records](decisions/README.md)

The implementation specification and actionable task list live in [Spec Kit](../specs/001-github-git-assistant/).

## Product direction

The first milestone focuses on Git operations against repositories stored in a plugin-managed workspace on the Termix server. GitHub authentication is supplied through the Termix container's `GITHUB_TOKEN` secret environment variable. The backend passes credentials only to the child process that needs them and uses GitHub CLI as the Git credential bridge.

The AI assistant integration is based on Termix's declared and registered Operations. The plugin must not provide an arbitrary terminal or shell interface.

## Initial safety boundaries

- No token in frontend state, API responses, logs, repository URLs, or persisted Git configuration.
- No arbitrary command execution or caller-supplied executable paths.
- No path traversal outside the managed workspace.
- Git metadata inspection rejects symlinks, special entries, and multiply-linked regular files throughout the bounded `.git` tree; this is not a race-free sandbox.
- No force-push, hard reset, or destructive cleanup in the initial scope.
- Mutating operations must be explicit, permission-gated, and reviewable.
- Remote SSH-host execution is deferred until a separate threat model and authorization design exist.

## Deployment note

The plugin needs both `git` and `gh` available to its backend process. A custom Termix image that adds those packages is the intended deployment adapter; it must preserve the official Termix image's startup behavior and data mounts. Environment injection alone does not install either binary.
