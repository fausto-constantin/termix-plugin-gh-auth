# Documentation Register

**Baseline:** source-level reconciliation against main after Git metadata hard-link confinement (implementation commit 98f07749e45329f5636fbee5e7c80208ef46af12); update this register whenever canonical paths or artifact status changes.
**Owner:** Termix GitHub Auth maintainers.
**Rule:** this register is the canonical index of maintained project documentation; README and docs/index.md link here rather than duplicating status claims.

| Artifact | Canonical path | Audience / purpose | Status | Maintenance trigger |
|---|---|---|---|---|
| Product requirements | docs/PRD.md | Product scope, goals, non-goals, acceptance | Current draft; reconcile with capability inventory | Scope or acceptance changes |
| Feature/function inventory | docs/feature-inventory.md | Canonical capability, operation, ownership and status ledger | Current source-level baseline; verification pending | Manifest, service, route, UI or deployment change |
| Documentation register | docs/register.md | Canonical documentation map and maintenance rules | Current | Documentation path/status changes |
| Architecture | docs/architecture.md | Runtime components, trust boundaries, operation map | Current; reconcile with code changes | Module, data-flow, trust-boundary or contract changes |
| Engineering guide | docs/engineering-guide.md | Implementation conventions and SDK constraints | Current; installed SDK guide access remains to be confirmed | SDK/API or workflow changes |
| Security model | docs/security.md | Credentials, process, filesystem, Git config and authorization risks | Current source-level description; security review pending | Security boundary changes |
| Test strategy | docs/testing.md | Test layers, cases, fixtures and authorization gate | Current; tests authored, not executed | Behavior, risk or fixture changes |
| Compatibility matrix | docs/compatibility.md | Supported versions and observed verification | Declared versions; runtime compatibility unverified | Dependency or runtime version changes |
| Deployment guide | docs/deployment.md | Image, Compose, secrets and installation | Draft; image/runtime unverified | Deployment topology or configuration changes |
| Operator handover | docs/handover.md | Installation, permissions, release gates and rollback | Draft checklist; not accepted | Release process or operational controls |
| Roadmap | docs/roadmap.md | Milestones, status and next actions | Current; implementation present, verification pending | Milestone progress changes |
| Changelog | CHANGELOG.md | User-visible and operational changes | Maintained | Every material implementation slice |
| Agent instructions | AGENTS.md | Canonical repository workflow, security and validation gates | Current; SDK guide not available through repository source | Workflow, architecture, constraints or canonical path changes |
| Feature specification / plan / tasks | specs/001-github-git-assistant/spec.md, plan.md, tasks.md | Acceptance, architecture plan and actionable checklist | Draft / implementation task tracking; verification pending | Requirements or implementation state changes |
| ADRs | docs/decisions/ | Consequential technical decisions | Maintained; update when trade-offs change | Architecture/security decision changes |
| API and route contract | src/backend/routes.ts, authz.json, manifest | Executable route/permission/operation contract | Implemented in source; SDK/host behavior unverified | Route, permission or operation changes |
| Deployment artifact | docker/ | Additive runtime image and Compose example | Present; build/runtime unverified | Runtime dependency or image change |

**Not applicable:** database schema/migration guide is not currently applicable because the plugin has no declared database schema or migration-backed persistent data model; repository files are stored in the plugin data directory. Reassess if persistent structured state is introduced.
