# Engineering Tasks: GitHub-authenticated Git assistant

Task status is intentionally initialized as **not started**. Update checkboxes only when implementation is present in the repository and reviewed. Verification tasks must remain pending until the project owner authorizes that phase.

## Phase 0 — Product and repository foundation

- [ ] T001 Replace starter manifest identity, author, repository, docs, icon, feature descriptions, and localized plugin metadata.
- [ ] T002 Rename all starter identifiers, routes, tab IDs, permission IDs, and test fixtures consistently.
- [ ] T003 Remove the notes example and obsolete database tables/migrations if no longer needed; regenerate migrations only if a database schema remains.
- [ ] T004 Confirm SDK guide, capabilities, process API, files API, operation schemas, and sandbox constraints from installed SDK types.
- [ ] T005 Record final operation IDs, permissions, and risk classification.

## Phase 1 — Configuration and security foundation

- [ ] T010 Declare `GITHUB_TOKEN` as a secret environment variable in the manifest.
- [ ] T011 Implement safe configuration readiness checks and non-sensitive error states.
- [ ] T012 Implement fixed-executable process adapter for `git` and `gh`.
- [ ] T013 Add timeout, cancellation, output limits, concurrency limits, and structured process errors.
- [ ] T014 Add token redaction for stdout, stderr, exceptions, and operation summaries.
- [ ] T015 Implement plugin-owned workspace root and canonical path/symlink containment.
- [ ] T016 Define per-user repository ownership and access-control behavior.
- [ ] T017 Add process, secret, and workspace security tests.

## Phase 2 — GitHub adapter

- [ ] T020 Implement GitHub CLI authentication status.
- [ ] T021 Implement safe authenticated identity lookup.
- [ ] T022 Implement bounded repository discovery with pagination validation.
- [ ] T023 Map GitHub CLI/API failures into stable plugin error categories.
- [ ] T024 Add token permission and missing-binary test coverage.

## Phase 3 — Git adapter and repository workflows

- [ ] T030 Implement repository registration and local repository discovery.
- [ ] T031 Implement status and bounded diff inspection.
- [ ] T032 Implement branch listing and recent history.
- [ ] T033 Implement GitHub-only clone validation and safe destination creation.
- [ ] T034 Implement branch checkout and fetch/pull.
- [ ] T035 Implement commit with controlled identity and validated message.
- [ ] T036 Implement push to an approved remote without force options.
- [ ] T037 Add per-repository mutation locks and operation conflict handling.
- [ ] T038 Add Git adapter tests for success, failure, timeout, malformed input, and path attacks.

## Phase 4 — Termix operations and routes

- [ ] T040 Declare assistant-capable operations in `manifest.json`.
- [ ] T041 Register every declared operation and validate inputs at the handler boundary.
- [ ] T042 Apply read/change risk classifications and permissions.
- [ ] T043 Add RBAC-protected UI routes with OpenAPI documentation.
- [ ] T044 Update `authz.json` for every route and permission.
- [ ] T045 Add operation registration, authorization, and route tests.

## Phase 5 — Frontend

- [ ] T050 Replace starter tab with a GitHub connection and repository workspace view.
- [ ] T051 Add authentication readiness and missing-binary states.
- [ ] T052 Add repository discovery and local workspace views.
- [ ] T053 Add status/diff/history views with bounded rendering.
- [ ] T054 Add mutation controls only where the operation's risk/approval model permits.
- [ ] T055 Localize all UI strings and preserve frame sandbox tests.

## Phase 6 — Deployment and documentation

- [ ] T060 Add additive Termix image extension for Git and GitHub CLI.
- [ ] T061 Verify upstream image tag, entrypoint, runtime user, and persistent volume contract.
- [ ] T062 Document Compose secret injection and secret-manager alternatives.
- [ ] T063 Document GitHub token permission requirements and rotation/revocation.
- [ ] T064 Synchronize README, PRD, Spec Kit, architecture, security, testing, roadmap, changelog, and AGENTS.

## Phase 7 — Owner-authorized verification and release

- [ ] T070 Run unit and integration tests after explicit authorization.
- [ ] T071 Run typecheck, plugin validation, migration check, build, format check, and package check after explicit authorization.
- [ ] T072 Run security-focused tests and review secret redaction and filesystem confinement.
- [ ] T073 Validate the custom image and runtime integration after explicit authorization.
- [ ] T074 Review Termix assistant operation discovery and approval behavior in a test instance.
- [ ] T075 Complete release notes, compatibility matrix, and operator handover.
- [ ] T076 Obtain owner sign-off for production test readiness.

## Exit criteria

All P0 requirements in the PRD must be implemented and verified. No test/build/runtime status may be marked as passing without actual execution and recorded output. Production test readiness requires security review and owner-authorized verification, not just implementation completion.
