# ADR 0008: Neutralize inherited Git configuration in subprocesses

- **Status:** Accepted
- **Date:** 2026-12-25

## Context

Git behavior can be influenced by configuration loaded from system and global files, environment-counted configuration entries, and the `GIT_CONFIG_PARAMETERS` environment variable. A plugin that invokes a fixed Git executable and fixed argument vectors can still inherit configuration that changes transport, attributes, filters, or command behavior unless the child-process environment is deliberately constrained.

The Termix plugin SDK process adapter accepts an explicit environment map. This plugin must keep one consistent Git baseline across identity checks, repository inspection, mutations, and authenticated transport.

## Decision

The shared child-process environment will:

- Set `GIT_CONFIG_NOSYSTEM=1`.
- Point `GIT_CONFIG_SYSTEM` and `GIT_CONFIG_GLOBAL` to `/dev/null`.
- Set `GIT_CONFIG_COUNT=0` and `GIT_CONFIG_PARAMETERS` to an empty string.
- Set `GIT_ATTR_NOSYSTEM=1`.
- Set `GIT_OPTIONAL_LOCKS=0`.
- Keep operation-specific `-c` options explicit and plugin-owned.

Authenticated GitHub operations may additionally receive `GH_TOKEN` and `GITHUB_TOKEN` for the child process. The token is never placed in argv or Git configuration.

## Alternatives considered

1. **Rely only on `GIT_CONFIG_NOSYSTEM` and `GIT_CONFIG_GLOBAL`:** rejected because environment-injected config entries can still influence Git.
2. **Attempt to enumerate and delete every possible inherited Git variable:** rejected as brittle; the shared process API should receive a minimal explicit environment, with the known config-injection controls explicitly neutralized.
3. **Use repository-local config as the sole policy boundary:** rejected because it does not address inherited system/global or environment-based configuration.

## Consequences

- All Git commands use the same constrained configuration baseline.
- Repository-local configuration still requires explicit inspection and rejection of dangerous keys.
- `/dev/null` assumes the supported Linux runtime, which is already the manifest platform.
- Regression assertions cover the environment passed to child processes, but they have not been executed.
- This does not turn the in-process plugin into an OS sandbox; trusted Termix plugins and trusted writers to the data directory remain part of the deployment trust boundary.

## Security and compatibility impact

The decision reduces ambient Git configuration influence without changing the GitHub adapter contract or forking Termix. Any future platform expansion beyond Linux must revisit the `/dev/null` paths and environment behavior.
