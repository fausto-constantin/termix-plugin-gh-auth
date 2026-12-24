# ADR 0001: Integrate through the Termix plugin adapter

- **Status:** Accepted
- **Date:** 2026-12-25

## Context

The plugin needs to provide GitHub and Git capabilities inside Termix. Modifying or forking Termix core would create an unnecessary maintenance burden and make upstream updates harder.

## Decision

Use the public Termix Plugin SDK, declared capabilities, plugin routes, and Operations. Keep Git/GitHub integration in adapters owned by this repository. Any runtime dependency missing from the official Termix image should be supplied by an additive image extension.

## Alternatives considered

- Fork Termix core and embed Git features.
- Patch the upstream Termix Docker image or entrypoint.
- Build a standalone Git service unrelated to Termix plugin APIs.

## Consequences

- Termix remains independently updateable.
- Plugin code follows SDK contracts and capability boundaries.
- Deployment may require a small custom image layer.
- SDK compatibility must be verified for every supported Termix release.
