# ADR 0005: Bounded assistant working-tree file editing

- **Status:** Accepted
- **Date:** 2026-12-25

## Context

The GitHub Auth plugin exposes Git status, diff, history, and commit operations to the Termix assistant. Inspection and commit alone are insufficient for a coding workflow: the assistant also needs to read uncommitted working-tree content and create or update source files before reviewing and committing changes.

A generic filesystem or shell operation would grant too much authority and would bypass the plugin's repository and user boundaries.

## Decision

Expose two narrow assistant Operations:
- `gh-auth.read-file`: read a regular UTF-8 text file from the current working tree, including uncommitted changes, with a 1 MiB limit.
- `gh-auth.write-file`: create or atomically replace a UTF-8 text file with a 1 MiB limit. This is a change-risk operation requiring `gh-auth.manage` and the host's normal approval policy. Its content input uses the SDK's `secret` field type so the host redacts file contents from stored/displayed operation history.

Both operations:
- Require a validated GitHub `owner/name` repository identifier and a repository-relative path.
- Reject traversal, Git metadata paths, symlinks, and non-regular file targets.
- Operate only within the signed-in actor's isolated workspace.
- Use the per-repository mutation lock for writes.
- Do not expose arbitrary filesystem paths, executable names, or command arguments.

Single-file deletion was added separately by ADR 0006 as a destructive-risk operation; this decision continues to exclude binary file editing and does not authorize directory or repository deletion.

## Alternatives considered

- Give the assistant arbitrary shell or filesystem access.
- Require a separate file-management plugin and coordinate repository ownership externally.
- Permit writes through raw absolute paths and rely on container permissions alone.

## Consequences

- The assistant can inspect and modify code, then use the existing status, diff, commit, and push Operations.
- Writes are auditable and subject to the plugin's change-risk permission/approval boundary.
- The 1 MiB text-only limit is a deliberate safety and payload bound.
- File deletion, binary assets, and larger files require separate requirements and security review.
