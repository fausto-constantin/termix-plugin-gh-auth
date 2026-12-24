# ADR 0004: In-process plugin credential trust boundary

- **Status:** Accepted
- **Date:** 2026-12-25

## Context

Termix API 2 loads backend plugin code in-process. The SDK guide explicitly states that plugins are not isolated by an OS security sandbox. Manifest capabilities are declarations and SDK API checks, not a barrier against arbitrary code using Node built-ins. Environment declarations are validation metadata; a variable present in process.env is visible to other backend plugin code in the same process.

The product uses a deployment-provided GITHUB_TOKEN to authenticate Git and GitHub CLI operations.

## Decision

Treat every backend plugin installed in the same Termix instance as trusted code with access to process.env. The GITHUB_TOKEN environment variable is not a plugin-private secret.

For the initial implementation:
- Keep the token out of frontend state, API responses, logs, Git URLs, and persistent Git config.
- Pass it only to the child processes that need GitHub access.
- Install only trusted backend plugins in the Termix instance holding the token.
- Use a dedicated Termix instance or a separately isolated credential broker if the operator requires a stronger plugin-to-plugin credential boundary.

## Alternatives considered

- Assume manifest secret declarations isolate environment variables per plugin.
- Store the token in an ordinary plugin setting and assume it is inaccessible to other in-process code.
- Build a credential-broker sidecar and move the token out of the Termix process.
- Run a dedicated Termix instance for GitHub automation.

## Consequences

- The environment-variable approach is operationally simple and matches the requested deployment model.
- It does not provide plugin-private secret isolation.
- Trust in all installed backend plugins becomes part of the security review.
- A separate broker/instance is the future path if untrusted plugins must coexist.
