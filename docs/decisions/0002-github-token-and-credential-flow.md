# ADR 0002: GitHub token and credential flow

- **Status:** Proposed
- **Date:** 2026-12-25

## Context

GitHub API and Git HTTPS operations need credentials. Persisting tokens in repository configuration, remote URLs, or credential files increases exposure and complicates rotation.

## Decision

The operator supplies `GITHUB_TOKEN` through the Termix deployment environment. The plugin declares it as a secret and passes it explicitly to the minimal subprocess environment as `GH_TOKEN` (plus compatibility variables only when required). Git HTTPS authentication should use GitHub CLI's credential helper in a per-invocation, non-persistent manner.

## Alternatives considered

- Store a token in each repository's remote URL.
- Persist credentials using `gh auth login`.
- Write a plaintext credential helper or global Git config.
- Ask each end user to configure a separate GitHub credential.

## Consequences

- Deployment administrators own credential rotation.
- The plugin must never expose the token in UI, logs, or operation output.
- A shared token creates a shared GitHub identity; user-level repository authorization must be designed explicitly.
- Exact helper syntax and token permission requirements must be validated before release.
