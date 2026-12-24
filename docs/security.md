# Security Model

## Security objectives

Protect the GitHub credential, prevent arbitrary code execution, confine repository access, enforce Termix authorization, and make agent-accessible actions narrow and auditable.

## Assets

- GitHub personal/fine-grained access token.
- Source code and uncommitted repository contents.
- GitHub repository metadata.
- Termix user identity and permission context.
- Plugin workspace and local Git metadata.

## Threat actors and misuse cases

- A user attempts to access another user's repository.
- An assistant supplies malicious repository names, branch names, commit messages, or paths.
- A malicious repository contains symlinks or crafted Git metadata.
- A remote response or process stderr contains credential material.
- A caller attempts to turn the plugin into an arbitrary shell.
- Concurrent operations corrupt a working tree.
- A compromised plugin or host environment reads the deployment token.

## Required controls

### Secret handling

- Declare `GITHUB_TOKEN` as a secret in the plugin manifest.
- Keep the token backend-only.
- Pass it explicitly to the smallest possible subprocess environment.
- Prefer `GH_TOKEN` for GitHub CLI.
- Never write the token into Git remotes, `.git/config`, global configuration, credential files, logs, errors, API responses, telemetry, or frontend state.
- Redact the exact token and common authorization header forms from stdout/stderr and exceptions.
- Document token rotation and revocation.

### Process boundary

- Use the Termix SDK process API and required manifest capability.
- Allow only fixed `git` and `gh` executables.
- Use argv arrays; no shell, eval, command concatenation, or user-controlled executable.
- Construct commands through operation-specific methods.
- Apply timeout, output caps, concurrency limits, and cancellation.
- Treat subprocess output as untrusted.
- Fail closed when process capability or binaries are unavailable.

### Filesystem boundary

- Use plugin-owned data storage only.
- Resolve canonical paths and verify containment before each operation.
- Reject absolute paths, traversal, and symlink escapes.
- Do not allow repository selection by arbitrary absolute path.
- Ensure clone destination cannot overwrite existing data.
- Apply ownership checks and per-repository mutation locks.

### Authorization boundary

- Declare permissions in the manifest.
- Enforce route RBAC for every route.
- Register only declared operations.
- Separate read and change operations and classify risk correctly.
- Apply host approval policy to changes where supported.
- Do not treat assistant intent as authorization.
- Prevent cross-user repository access unless an explicit shared access model is approved.

### Git transport boundary

- Restrict remote hosts to approved GitHub domains.
- Validate owner/repository identifiers.
- Do not accept arbitrary remote URLs by default.
- Disallow force push and destructive options in the first release.
- Review submodule behavior, hooks, filters, and other repository-controlled execution surfaces before enabling operations that could trigger them.

## Git repository content risks

Git repositories can contain hooks, filters, submodules, symlinks, and configuration that affect local behavior. The implementation must avoid executing repository-controlled hooks or filters as a side effect of ordinary inspection. Clone and checkout behavior must be reviewed for submodule recursion, smudge/clean filters, and other code-execution surfaces. Do not enable recursive submodules or arbitrary hook execution in the initial release without a separate security decision.

## Token permission policy

Prefer a fine-grained token restricted to the minimum repositories and permissions required. The exact permission set must be validated for:
- Repository metadata discovery.
- Git clone/fetch/pull.
- Git push.
- Any later PR or issue APIs.

Do not publish a blanket permission recipe until each operation is tested against GitHub's current permission model. Never request organization-wide or administrative permissions unless a separately approved feature requires them.

## Operational controls

- Keep the token in a deployment secret manager or protected environment variable.
- Restrict who can edit deployment environment variables.
- Rotate and revoke tokens when administrators or systems change.
- Pin and update the custom runtime image through a controlled process.
- Keep Git and GitHub CLI versions current.
- Do not include secrets in support bundles or issue reports.

## Security acceptance checklist

- [ ] Secret never reaches frontend or operation output.
- [ ] Secret redaction tested against stdout, stderr, and thrown errors.
- [ ] No shell execution or arbitrary executable selection.
- [ ] Workspace traversal and symlink escape tests pass.
- [ ] Cross-user access tests pass.
- [ ] Mutations are permission-gated and risk-classified.
- [ ] GitHub remote allowlist enforced.
- [ ] Repository hooks/filters/submodule execution behavior reviewed.
- [ ] Timeouts, output limits, and concurrency limits enforced.
- [ ] Missing token/binary and invalid-token paths fail safely.

A security review and owner-authorized test phase are mandatory before production test readiness.
