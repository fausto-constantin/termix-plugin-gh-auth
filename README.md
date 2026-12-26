# Termix GitHub Auth

A Termix plugin that connects GitHub authentication, Git repository workflows, and the Termix AI assistant through typed, permission-gated Operations.

**Release:** 0.1.0 — early implementation; verification pending.

## Current implementation

The repository now contains an initial implementation of:

- GitHub authentication readiness using the deployment-provided `GITHUB_TOKEN`.
- GitHub repository discovery through GitHub CLI (`gh`).
- Per-Termix-user local repository workspaces, keyed by a SHA-256 digest of the signed-in actor ID.
- GitHub HTTPS clone using GitHub CLI's credential helper.
- Git status, bounded diff patches, working-tree text-file reads, branch list, and recent commit history.
- Assistant-capable working-tree file reads, atomic writes, and destructive-risk single-file deletion, plus controlled branch creation/checkout, fetch, fast-forward pull, explicit-path commit, and push Operations. File deletion rejects directories and symlinks and requires manage permission plus host approval. File writes are capped at 1 MiB, atomically replaced, serialized with repository mutations, and their content is redacted from stored operation history.
- Termix Operations declarations and handlers, including assistant-facing surface declarations.
- User-facing dashboard, repository discovery, clone workflow, and repository inspection panel (status, diff, branches, and recent commits).
- An additive Docker image extension that installs Git and GitHub CLI.

**Not yet production-verified:** the implementation has not had tests, typechecks, builds, plugin validation, Docker builds, or runtime integration checks executed. See [testing](docs/testing.md).

## Security and permissions

- `GITHUB_TOKEN` is declared as a secret manifest environment variable. It is optional at activation so the plugin can show a clear not-configured state.
- The token is passed only to child processes that require GitHub access and is never sent to the frontend. **Termix plugins run in-process, not in an OS sandbox:** any other trusted plugin code in the same Termix instance may also read process.env. Use only trusted plugins in that instance or isolate this credential in a dedicated Termix deployment.
- Git and GitHub CLI are invoked through Termix's `ctx.process` API with fixed executable names and argument arrays. Git system/global configuration and environment-injected config are neutralized in the child-process environment; repository-local helper/transport overrides are rejected.
- The plugin does not expose a generic shell or arbitrary Git argument operation.
- Repository paths are derived from validated `owner/name` identifiers and constrained beneath each user's workspace. Before Git runs, the complete `.git` tree is scanned with entry/depth bounds; symlinks, special entries, multiply-linked files, common-directory markers, object alternates, and linked-worktree administrative metadata are rejected. Preliminary identity inspection pins `core.worktree` to the validated workspace path. This is defense in depth, not an OS-level sandbox.
- Read operations require `gh-auth.use`, granted to administrators by default and assignable to selected users. Clone and ordinary mutations require the administrator-level `gh-auth.manage` permission and are declared as change-risk Operations; single-file deletion is separately classified as destructive-risk.
- Repository files are isolated by Termix actor. The deployment-level GitHub token is still shared across actors and uses one GitHub identity.
- GitHub CLI credential-helper integration uses a fixed helper command passed to Git; no user-provided command is accepted.

Termix Operations may expose assistant actions only when the host and administrator policy permit them. The plugin's declarations do not bypass host approval or permission policy.

## Deployment

The stock Termix runtime does not include Git and GitHub CLI in its documented package set. Build the additive image:

```bash
docker build \
  -f docker/termix-gh-auth.Dockerfile \
  --build-arg TERMIX_BASE_IMAGE=ghcr.io/termix-ssh/termix:latest \
  -t termix-gh-auth:local .
```

Then use the Compose override in [docker/compose.override.example.yml](docker/compose.override.example.yml) with the official Termix Compose deployment. Set `GH_AUTH_PLUGIN_DIR` to this repository's absolute path if it is stored separately, and set `GITHUB_TOKEN` in your deployment secret manager. Do not put the token in source control or Docker build arguments.

See [deployment guide](docs/deployment.md) for the full setup and verification gates.

## Documentation

| Document | Purpose |
| --- | --- |
| [PRD](docs/PRD.md) | Product requirements and acceptance criteria |
| [Spec Kit](specs/001-github-git-assistant/) | Feature specification, plan, and task breakdown |
| [Architecture](docs/architecture.md) | Runtime components and trust boundaries |
| [Engineering guide](docs/engineering-guide.md) | Code organization and implementation rules |
| [Security model](docs/security.md) | Secret, process, filesystem, and authorization controls |
| [Testing strategy](docs/testing.md) | Required unit, integration, and security coverage |
| [Deployment guide](docs/deployment.md) | Docker image extension and secret injection |
| [Compatibility matrix](docs/compatibility.md) | Declared versions and verification status |
| [Operator handover](docs/handover.md) | Installation, authorization, security, and release checklist |
| [Roadmap](docs/roadmap.md) | Milestones and release gates |
| [Feature inventory](docs/feature-inventory.md) | Canonical capability and operation status, ownership, and evidence |
| [Documentation register](docs/register.md) | Canonical documentation paths, status, and maintenance ownership |
| [Decision records](docs/decisions/README.md) | Architecture decisions |

## Development

The repository follows the Termix Plugin SDK conventions. Read [AGENTS.md](AGENTS.md) and the installed SDK's `PLUGIN-GUIDE.md` before changing code.

```bash
npm install
npm run build
npm test
npm run typecheck
npm run validate
npm run format:check
npm run pack
```

These are required checks, not claims that they have passed. The project owner must explicitly authorize the verification phase before running tests, builds, typechecks, lint/format checks, Docker validation, or runtime debugging. CI/CD and deployments also require explicit approval.

## Compatibility principles

- Extend Termix through its public plugin SDK; do not fork or patch Termix core.
- Preserve the official Termix entrypoint, data volume, and runtime user model.
- Use adapters around system Git and GitHub CLI rather than reimplementing Git.
- Keep operations typed, bounded, auditable, and permission-gated.

## License

Apache-2.0. See [LICENSE](LICENSE).
