# Termix GitHub Auth

Termix GitHub Auth is a planned integration between Termix, Git, and GitHub CLI. Its goal is to let authorized Termix users and AI-assisted workflows work with GitHub repositories through narrowly scoped plugin operations.

**Current state:** this repository was bootstrapped from the Termix Plugin Template. The documents define the target product and engineering design; they do not imply that the full feature set is implemented or verified yet.

## Start here

- [Product requirements document](PRD.md)
- [Architecture and trust boundaries](architecture.md)
- [Engineering guide](engineering-guide.md)
- [Security model](security.md)
- [Deployment guide](deployment.md)
- [Testing and verification strategy](testing.md)
- [Delivery roadmap](roadmap.md)
- [Architecture decision records](decisions/README.md)

The implementation specification and actionable task list live in [Spec Kit](../specs/001-github-git-assistant/).

## Product direction

The first milestone focuses on Git operations against repositories stored in a plugin-managed workspace on the Termix server. GitHub authentication is supplied through the Termix container's `GITHUB_TOKEN` secret environment variable. The backend passes credentials only to the child process that needs them and uses GitHub CLI as the Git credential bridge.

The AI assistant integration is based on Termix's declared and registered Operations. The plugin must not provide an arbitrary terminal or shell interface.

## Initial safety boundaries

- No token in frontend state, API responses, logs, repository URLs, or persisted Git configuration.
- No arbitrary command execution or caller-supplied executable paths.
- No path traversal outside the managed workspace.
- No force-push, hard reset, or destructive cleanup in the initial scope.
- Mutating operations must be explicit, permission-gated, and reviewable.
- Remote SSH-host execution is deferred until a separate threat model and authorization design exist.

## Deployment note

The plugin needs both `git` and `gh` available to its backend process. A custom Termix image that adds those packages is the intended deployment adapter; it must preserve the official Termix image's startup behavior and data mounts. Environment injection alone does not install either binary.
