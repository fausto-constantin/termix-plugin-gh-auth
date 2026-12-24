# Product and Engineering Roadmap

**Status:** planned; all milestones below are pending unless explicitly marked otherwise in implementation tracking.

## Milestone 0 — Product foundation

**Outcome:** replace template identity and establish a shared product/engineering contract.

- PRD and user stories.
- Spec Kit feature specification, plan, and tasks.
- Architecture, engineering, security, and test strategy.
- README and contributor guidance.

**Exit gate:** scope and security boundaries reviewed by project owner.

## Milestone 1 — Plugin identity and secure foundation

**Outcome:** a real Termix plugin skeleton with safe configuration, process, and workspace adapters.

- Final manifest identity and capabilities.
- Secret environment contract.
- Fixed executable process adapter.
- Output/time/concurrency controls.
- Workspace path and ownership enforcement.
- Structured errors and redaction tests.

**Exit gate:** no secret exposure, no arbitrary command execution, no workspace escape.

## Milestone 2 — GitHub authentication and discovery

**Outcome:** reliable GitHub connection and repository discovery.

- gh authentication status and identity.
- Bounded repository listing.
- Token permission documentation.
- Missing binary, invalid token, and API error handling.

**Exit gate:** least-privilege credential can discover only intended repositories.

## Milestone 3 — Local Git inspection and clone

**Outcome:** safe local workspace repository workflows.

- Clone approved GitHub remotes.
- Local repository listing.
- Status, diff, branches, and recent history.
- Per-repository locking and output bounds.

**Exit gate:** inspection is read-only and all paths remain within workspace.

## Milestone 4 — Controlled Git mutations

**Outcome:** explicit developer collaboration operations.

- Checkout.
- Fetch and pull.
- Commit.
- Push without force options.
- Operation risk and permission enforcement.

**Exit gate:** host authorization/approval behavior verified; no destructive operations.

## Milestone 5 — Termix UI and AI assistant workflows

**Outcome:** users and assistant can discover and use supported operations.

- Connection and workspace dashboard.
- Operation registration and discoverability.
- Localized states and bounded output rendering.
- Assistant read workflows; approved mutations where host policy allows.

**Exit gate:** host integration and frame sandbox behavior verified.

## Milestone 6 — Deployment, security, and release

**Outcome:** reproducible installation and production-test-ready release candidate.

- Additive Docker image extension with Git and gh.
- Secret injection and rotation guide.
- Full tests, typecheck, validation, build, format, package.
- Security review and runtime integration verification.
- Release notes and operator handover.

**Exit gate:** all P0 requirements pass, owner authorizes verification, and production test checklist is complete.

## Deferred opportunities

- GitHub pull request and issue workflows.
- GitHub Enterprise Server.
- Multiple GitHub identities and credential profiles.
- Remote Termix host execution.
- Repository templates and organization policy.
- Code review and agent-generated change proposals.
- GitHub Actions observation (not workflow mutation) if separately scoped.

## Current progress

The product and engineering documentation baseline has been added. Feature implementation and verification remain separate workstreams and are still pending. See the Spec Kit task list for task-level status.
