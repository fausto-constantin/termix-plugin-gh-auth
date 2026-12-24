# Engineering Guide

## Repository conventions

- Follow the installed `@termix-ssh/plugin-sdk` guide and type declarations.
- Keep backend, frontend, process, GitHub, Git, workspace, and operation concerns separated.
- Use ESM imports with the repository's existing TypeScript conventions.
- Keep frontend text in `locales/en.json`.
- Every route must have an OpenAPI block and matching `authz.json` authorization entry.
- Preserve starter-kit sandbox/frame tests unless a documented SDK migration requires otherwise.

## Suggested source layout

```text
src/
  backend/
    index.ts
    config.ts
    process/
      runner.ts
      errors.ts
    github/
      client.ts
    git/
      client.ts
      validation.ts
    workspace/
      manager.ts
      paths.ts
      locks.ts
    operations.ts
    routes.ts
  frontend/
    index.tsx
    components/
```

This is a proposed organization. Align exact paths and abstractions with existing repository conventions and SDK constraints before creating files.

## Process execution rules

1. Call the SDK process API, not Node's unrestricted `child_process` module.
2. Fixed executable allowlist: `git` and `gh`.
3. Construct arguments through operation-specific functions.
4. Never accept arbitrary argv arrays, shell strings, executable names, or shell scripts from the UI or assistant.
5. Never enable shell execution.
6. Explicitly pass only required environment variables; include the token only for operations that need GitHub access.
7. Bound runtime, output bytes, and concurrency.
8. Capture exit code and signal; handle spawn failures and cancellation.
9. Redact secrets from all process output and errors before returning or logging them.

## Git command design

Use typed methods such as `status(repo)`, `diff(repo, options)`, `branches(repo)`, and `log(repo, limit)`. Do not build a public `runGit(args)` API that forwards caller-controlled arguments.

For GitHub HTTPS authentication, use GitHub CLI's credential helper via a per-invocation Git config or another SDK-compatible, non-persistent mechanism. Verify the exact helper syntax with the installed gh version before implementation. Do not write a token to `.git/config`, global Git config, credential files, remote URLs, or process output.

## GitHub CLI design

Use `GH_TOKEN` as the primary GitHub CLI token environment variable. Pass `GITHUB_TOKEN` only if compatibility with a specific CLI or operation requires it. Avoid `gh auth login --with-token` if it would persist credentials in the plugin workspace. Prefer stateless environment-based authentication.

## Workspace rules

- Use the SDK's plugin-owned data directory.
- Derive repository paths from validated identifiers or internal IDs.
- Resolve real paths and enforce containment under the canonical workspace root.
- Reject path traversal, absolute paths, and symlink escapes.
- Do not follow caller-controlled symlinks.
- Apply per-user ownership checks before every operation.
- Lock mutating operations per repository.
- Define disk quotas, cleanup, and retention policy before production release.

## Termix Operations

Every operation must be declared in `manifest.json` and registered in backend code. Keep operation IDs stable and namespaced by the plugin ID. Use separate read and change risks. The exact permission and approval behavior must follow the installed SDK guide and host behavior; do not assume that declaring a change risk alone guarantees human approval.

## API and frontend

- Route handlers must enforce Termix RBAC and validate inputs again.
- Return typed, bounded DTOs; never return raw environment or process objects.
- Do not expose token presence as a secret-bearing value; a boolean readiness state is acceptable.
- Use localized strings for every user-facing message.
- Preserve frame restrictions and test helpers.

## Error handling

Map low-level errors into stable categories. Keep detailed diagnostics server-side only after redaction. Avoid returning raw stderr to the browser; provide a concise summary and safe diagnostic identifier.

## Documentation maintenance

When behavior changes, update the PRD/spec as needed, engineering guide, security model, testing strategy, roadmap, README, changelog, and AGENTS. Mark a task complete only when the corresponding code exists and has been reviewed.
