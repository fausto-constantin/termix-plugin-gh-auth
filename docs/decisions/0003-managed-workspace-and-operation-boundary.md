# ADR 0003: Managed workspace and typed operation boundary

- **Status:** Accepted
- **Date:** 2026-12-25

## Context

The Termix AI assistant needs Git context and controlled Git actions. A general-purpose shell or arbitrary Git argument interface would create a broad command-execution boundary and expose filesystem and credential risks.

## Decision

The first release uses a plugin-managed workspace isolated per signed-in Termix actor. A SHA-256 digest of the actor ID selects the workspace directory; calls without an actor fail closed. The deployment GitHub token remains shared. Reads require the plugin's use permission; mutations require the administrator-level manage permission. It exposes typed Termix Operations for specific Git/GitHub tasks. Arbitrary shell execution and remote SSH-host execution are excluded.

## Alternatives considered

- Arbitrary shell command operation.
- Accept arbitrary Git executable arguments.
- Execute commands on any Termix SSH host.
- Build a standalone Git agent service.

## Consequences

- Assistant capabilities are discoverable and auditable by operation ID.
- Workspace containment and per-user access must be enforced.
- New workflows require explicit schema, permission, risk classification, tests, and documentation.
- Remote host support requires a separate threat model and ADR.
