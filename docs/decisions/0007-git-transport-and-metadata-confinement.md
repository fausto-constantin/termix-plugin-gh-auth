# ADR 0007: Constrain Git transport and repository metadata

- **Status:** Accepted
- **Date:** 2026-12-25
- **Decision owners:** Termix GitHub Auth maintainers

## Context

A repository-local Git configuration or malformed repository metadata can redirect transport, load external configuration, select credential helpers, or make Git read object data outside the actor-owned workspace. Checking only that the configured remote appears to be GitHub HTTPS is insufficient: Git URL rewrite rules and URL normalization can obscure the effective target.

## Decision

Before remote inspection or any fetch, pull, or push, validate repository-local Git configuration and the raw origin URL.

- Accept only canonical `https://github.com/{owner}/{repo}[.git]` origin URLs.
- Reject credentials, explicit ports (including the default HTTPS port), query/fragment components, encoded path separators, trailing paths, dot segments, and non-GitHub hosts.
- Require exactly one fetch URL and one push URL, and require both to resolve to the same repository. Construct repository-list navigation links from validated owner/name metadata, never from untrusted API-provided URL fields.
- Reject repository-local URL rewrite rules, included configuration, credential settings, external filters, HTTP transport overrides, and remote transport command overrides.
- Verify Git's reported worktree root, absolute Git metadata directory, and common Git directory all remain within the expected clone.
- Reject Git object alternate files so the repository cannot reference an external object store.
- Propagate the caller's AbortSignal through configuration and origin validation.

## Alternatives considered

1. Parse a normalized URL object: rejected because URL normalization can hide explicit default ports and normalize path syntax before validation.
2. Trust `git remote get-url` alone: rejected because repository-local URL rewrite rules can affect the effective URL.
3. Permit local Git configuration by default: rejected because configuration can alter transport, credential, filter, and metadata behavior.
4. Support alternate object stores and linked worktrees: deferred because they expand the filesystem trust boundary and are unnecessary for the managed clone workflow.

## Consequences

- Only standard GitHub.com HTTPS clones are supported for remote operations.
- Repositories with custom transport/configuration or external object stores are rejected rather than partially supported.
- Existing repositories that depend on URL rewrites, credential helpers, includes, or alternates may need to be recloned into the managed workspace.
- Regression tests are authored for canonical and malformed remotes, unsafe configuration, common-directory redirection, and external object alternates. These tests have not been executed; verification remains gated.
- The policy does not claim race-free protection against a hostile local process that can mutate the Termix data volume. The workspace remains dependent on host filesystem permissions and a trusted deployment boundary.
