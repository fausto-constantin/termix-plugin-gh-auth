# Termix GitHub Auth

A Termix plugin project for giving Termix users and AI-assisted workflows a safe, auditable way to work with Git repositories authenticated through GitHub.

> **Project status:** product and engineering specification in progress. The repository currently originates from the Termix Plugin Template. The capabilities described below are the target product scope, not a claim that they are already implemented.

## What we're building

Termix GitHub Auth is intended to bridge Termix's plugin Operations system with Git and GitHub CLI (`git` and `gh`). It will let authorized users and the Termix AI assistant perform explicitly defined repository workflows without exposing a general-purpose shell.

The initial deployment model targets repositories stored in the Termix server's plugin-managed workspace. GitHub credentials are supplied to the Termix container as a secret environment variable:

- `GITHUB_TOKEN` is the operator-configured secret.
- The plugin backend validates that the credential is available without returning it to the UI or logs.
- Child processes receive the credential explicitly as `GH_TOKEN` (and, only where needed, `GITHUB_TOKEN`).
- GitHub HTTPS authentication is delegated to GitHub CLI's Git credential helper; tokens must never be embedded in remote URLs or persisted in Git config.

## Planned capabilities

- Report GitHub authentication readiness without revealing credentials.
- Discover and inspect accessible GitHub repositories.
- Clone approved GitHub repositories into a managed workspace.
- Inspect repository status, diffs, branches, and recent history.
- Perform explicitly authorized branch, fetch/pull, commit, and push workflows.
- Expose typed, bounded operations to Termix surfaces, including the AI assistant where enabled by the host.
- Provide a focused plugin UI for connection status and repository activity.

The initial release will not expose arbitrary shell execution, arbitrary Git arguments, force-push, hard reset, or unrestricted filesystem access. Remote SSH-host execution is outside the first milestone.

## Documentation

| Document | Purpose |
| --- | --- |
| [Product requirements](docs/PRD.md) | Goals, users, scope, requirements, acceptance criteria |
| [Spec Kit specification](specs/001-github-git-assistant/spec.md) | User stories and verifiable functional requirements |
| [Implementation plan](specs/001-github-git-assistant/plan.md) | Technical design and implementation sequencing |
| [Task breakdown](specs/001-github-git-assistant/tasks.md) | Engineering work items and completion gates |
| [Architecture](docs/architecture.md) | Components, trust boundaries, and data flow |
| [Engineering guide](docs/engineering-guide.md) | Repository conventions and implementation rules |
| [Security model](docs/security.md) | Secrets, process execution, filesystem and authorization controls |
| [Deployment guide](docs/deployment.md) | Runtime image prerequisites and secret injection |
| [Test strategy](docs/testing.md) | Required coverage and verification gates |
| [Roadmap](docs/roadmap.md) | Milestones and release readiness |
| [Architecture decisions](docs/decisions/README.md) | Recorded design decisions |

## Deployment prerequisites (planned)

The Termix runtime image does not necessarily include Git and GitHub CLI. The deployment guide will therefore provide an additive custom-image approach that extends the official Termix image with `git` and `gh`, without forking or replacing Termix itself. The deployment must preserve the upstream entrypoint, runtime user, and persistent data volume.

Example environment injection:

```yaml
services:
  termix:
    environment:
      GITHUB_TOKEN: ${GITHUB_TOKEN:?Set GITHUB_TOKEN in the deployment environment}
```

This snippet only injects the secret. It does not install the required binaries or configure the plugin by itself. See [Engineering guide](docs/engineering-guide.md) and [Security model](docs/security.md) before deployment.

## Development

This repository follows the Termix Plugin SDK conventions. Read [AGENTS.md](AGENTS.md) and the SDK's `PLUGIN-GUIDE.md` before changing plugin code.

The starter-kit scripts include:

```bash
npm install
npm run build
npm test
npm run typecheck
npm run validate
npm run format:check
```

**Verification policy for this workstream:** implementation and documentation can progress independently, but test/build/typecheck/lint/runtime/Docker validation are not to be run until the project owner explicitly authorizes the verification phase. Do not interpret the commands above as evidence that they have passed.

## Compatibility principles

- Extend Termix through its public plugin SDK and declared capabilities.
- Keep upstream Termix unmodified and updateable.
- Use typed adapters around Git and GitHub CLI rather than introducing a custom Git implementation.
- Keep the plugin's public operations narrow, typed, and permission-gated.
- Treat every external process and repository path as an explicit security boundary.

## License

Apache-2.0. See [LICENSE](LICENSE).
