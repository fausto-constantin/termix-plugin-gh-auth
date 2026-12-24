# ADR 0006: Destructive single-file deletion

- **Status:** Accepted
- **Date:** 2026-12-25
- **Decision owners:** Termix GitHub Auth maintainers

## Context

An AI coding workflow needs to remove obsolete or generated files as well as create and update them. A general filesystem delete operation would create unnecessary risk and could allow directory-tree cleanup or symlink surprises.

## Decision

Expose one narrow gh-auth.delete-file Operation that can unlink exactly one validated repository-relative regular file in the current actor's managed working tree.

- The operation is classified as destructive and requires gh-auth.manage.
- It is assistant-only and disabled on MCP, palette, automation, mobile, and CLI surfaces.
- The dry-run description names the repository and path without including file contents.
- Directories, symlinks, Git metadata paths, traversal, and paths outside the managed repository are rejected.
- Deletion runs under the actor-scoped per-repository mutation lock.
- The operation does not delete branches, repositories, Git history, or directory trees.

Termix host approval policy remains authoritative; the plugin does not approve destructive actions itself.

## Alternatives considered

1. No deletion support: safe but prevents routine coding-agent cleanup.
2. Generic filesystem deletion: rejected because it expands the capability beyond the repository workflow.
3. Git clean/reset or directory-tree deletion: rejected as substantially broader and harder to make predictable.

## Consequences

- The assistant can remove a single regular working-tree file after host authorization.
- The UI does not expose a separate delete control; the action is available only through the assistant operation surface.
- Runtime verification must confirm destructive-risk approval behavior and operation input redaction/retention behavior before production use.
