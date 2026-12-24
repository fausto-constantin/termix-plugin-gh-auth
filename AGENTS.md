# AGENTS.md

This repository is the **Termix GitHub Auth** plugin. Read the installed `node_modules/@termix-ssh/plugin-sdk/PLUGIN-GUIDE.md` before implementation work. Installed SDK TypeScript declarations take precedence over older examples.

## Project identity

- Plugin ID: `gh-auth` (do not change after release).
- Repository: `fausto-constantin/termix-plugin-gh-auth`.
- Product: GitHub-authenticated Git workflows exposed as Termix Operations for users and the AI assistant.
- Credential: deployment-provided `GITHUB_TOKEN`, declared secret in manifest.
- Workspace: separate plugin-owned repository workspace per signed-in Termix actor, keyed by a SHA-256 digest; actorless access is denied. The deployment GitHub token remains shared.
- Mutation permission: administrator-level `gh-auth.manage`.
- Runtime: official Termix image extended additively with Git and GitHub CLI.

## Read first

1. [README](README.md)
2. [PRD](docs/PRD.md)
3. [Spec Kit feature spec](specs/001-github-git-assistant/spec.md)
4. [Architecture](docs/architecture.md)
5. [Engineering guide](docs/engineering-guide.md)
6. [Security model](docs/security.md)
7. [Testing strategy](docs/testing.md)
8. [Deployment guide](docs/deployment.md)
9. [Roadmap](docs/roadmap.md)
10. Installed SDK `PLUGIN-GUIDE.md` and type declarations.

## Engineering constraints

- Use public Termix SDK APIs; never import Termix core internals.
- Declare every backend environment variable in manifest `env`.
- Keep `GITHUB_TOKEN` secret and backend-only.
- Use `ctx.process.run`; fixed executables are only `git` and `gh`.
- Never expose arbitrary shell execution or arbitrary Git argv.
- Git's credential helper must remain a fixed, plugin-owned command; never accept helper text from a user or repository.
- Pass credentials only to authenticated child processes.
- Never put credentials in URLs, Git config, credential files, logs, route DTOs, or frontend state.
- Store repositories under `ctx.files.dataDir()/repositories`.
- Reject traversal, symlink roots, and arbitrary filesystem paths.
- Use `gh-auth.use` for read operations and `gh-auth.manage` for mutations.
- Operations must be declared in the manifest, registered once, risk-classified, and cancellation-aware.
- Keep routes RBAC-protected with OpenAPI comments and `authz.json` entries.
- Localize all user-facing strings.
- Keep docs, PRD, Spec Kit tasks, roadmap, changelog, and README synchronized.

## Verification and Git policy

Do not run tests, builds, typechecks, lint/format, plugin validation, migrations, Docker builds/validation, runtime debugging, CI/CD, or deployments until the project owner explicitly authorizes verification. CI/CD workflow changes and deployments require explicit approval.

Perform Git operations only at final delivery. Never force-push or perform destructive Git operations without explicit approval.

## Current implementation boundary

Implemented code currently covers authentication readiness, GitHub repository discovery, local repository listing, clone, status, bounded diff patches, bounded working-tree text-file reads and atomic text-file writes, branches, log, branch creation/checkout, fetch, fast-forward pull, explicit-path commit, and push. The UI currently covers connection state, local repositories, remote repository discovery, clone, and repository inspection (status, diff, branches, recent commits). Per-user workspaces are implemented using a SHA-256 digest of the Termix actor ID; the deployment token remains shared. PR/issue workflows, GitHub Enterprise, remote SSH-host execution, and destructive Git commands are not implemented.

Tests have been authored but not executed. Do not claim production readiness until owner-authorized verification and security review are complete.
