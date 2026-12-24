# AGENTS.md

This repository is a Termix plugin. Read `node_modules/@termix-ssh/plugin-sdk/PLUGIN-GUIDE.md` before implementation work. The installed SDK's TypeScript types take precedence if they disagree with the guide.

## Project identity

- Plugin: **Termix GitHub Auth**
- Repository: `fausto-constantin/termix-plugin-gh-auth`
- Product goal: provide safe Git and GitHub workflows to Termix users and its AI assistant through typed plugin Operations.
- Credential source: operator-provided `GITHUB_TOKEN` secret environment variable.
- Initial execution target: repositories inside a plugin-managed workspace on the Termix server.
- Initial GitHub integration: GitHub CLI (`gh`) plus system Git.
- Compatibility rule: extend Termix through its public plugin SDK. Do not fork or patch Termix core.

## Read first

1. [README.md](README.md)
2. [Product requirements](docs/PRD.md)
3. [Spec Kit specification](specs/001-github-git-assistant/spec.md)
4. [Architecture](docs/architecture.md)
5. [Engineering guide](docs/engineering-guide.md)
6. [Security model](docs/security.md)
7. [Test strategy](docs/testing.md)
8. [Roadmap](docs/roadmap.md)
9. The SDK's `PLUGIN-GUIDE.md` and installed TypeScript types.

## Engineering constraints

- Use Termix SDK context APIs; do not reach into Termix internals.
- Declare every required environment variable and capability in `manifest.json`.
- Register only the Operations declared in `manifest.json`.
- Do not expose arbitrary shell execution, arbitrary executable selection, or arbitrary Git argument arrays.
- Invoke `git` and `gh` with fixed executable names and validated argument vectors; never interpolate user input into a shell command.
- Explicitly pass the token to the child process environment. The SDK child-process environment is intentionally minimal.
- Never return, log, persist, or place credentials in URLs/configuration.
- Resolve and validate repository paths beneath the plugin-owned workspace.
- Enforce per-user authorization and operation risk requirements on every route and operation.
- Bound process duration and output; handle spawn failures, non-zero exits, cancellation, and missing binaries.
- Keep all UI copy in `locales/en.json`.
- Add OpenAPI comments and tests for every new route; update `authz.json` for route authorization.
- Preserve the starter kit's frame and sandbox tests.
- Keep PRD, Spec Kit, architecture, test strategy, roadmap, README, and changelog synchronized with implementation.

## Verification policy

Do not run tests, builds, typechecks, lint/format checks, migrations, Docker validation, runtime debugging, CI/CD, or deployments until the project owner explicitly authorizes the verification phase. Do not claim verification that has not occurred. When authorized, run the SDK-required checks and report each result separately.

Do not modify GitHub Actions or other CI/CD workflows, and do not deploy, without explicit approval.

## Git operations

Perform commits, pushes, branches, pull requests, and merges only at the final delivery stage. Never force-push or perform destructive Git operations without explicit approval.

## About this plugin

Termix GitHub Auth is intended to bridge Termix's Operations system with Git and GitHub CLI. The initial design targets local repositories inside a plugin-managed workspace, authenticated to GitHub using a deployment-provided `GITHUB_TOKEN`. Operations are the integration boundary for the AI assistant, Automations, CLI, and other Termix surfaces. The plugin must expose typed actions, not a general-purpose shell. A custom image may add Git and GitHub CLI to the official Termix runtime without modifying upstream Termix. Current repository code still contains starter-kit scaffolding until implementation work replaces it.
