# Engineering Tasks: GitHub-authenticated Git assistant

Checkboxes indicate implementation/documentation work present and reviewed at source level. They do not indicate tests, builds, runtime validation, or production acceptance. Verification tasks remain pending until the project owner authorizes that phase.

## Phase 0 — Product and repository foundation

- [x] T001 Replace starter manifest identity, author, repository, docs, icon, feature descriptions, and localized plugin metadata.
- [x] T002 Rename all starter identifiers, routes, tab IDs, permission IDs, and test fixtures consistently.
- [x] T003 Remove the notes example and obsolete database tables/migrations if no longer needed; regenerate migrations only if a database schema remains.
- [x] T004 Confirm SDK guide, capabilities, process API, files API, operation schemas, and sandbox constraints from installed SDK types.
- [x] T005 Record final operation IDs, permissions, and risk classification.

## Phase 1 — Configuration and security foundation

- [x] T010 Declare `GITHUB_TOKEN` as a secret environment variable in the manifest.
- [x] T011 Implement safe configuration readiness checks and non-sensitive error states.
- [x] T012 Implement fixed-executable process adapter for `git` and `gh`.
- [x] T013 Add timeout, cancellation, output limits, concurrency limits, and structured process errors.
- [x] T014 Add token redaction for stdout, stderr, exceptions, and operation summaries.
- [x] T015 Implement plugin-owned workspace root and canonical path/symlink containment.
- [x] T016 Define actor-scoped workspace policy (SHA-256 actor directory key, fail-closed when actor is absent; shared deployment token remains explicit).
- [x] T017 Author process cancellation/timeout, secret-redaction, and workspace security regression tests (execution remains gated).

## Phase 2 — GitHub adapter

- [x] T020 Implement GitHub CLI authentication status.
- [x] T021 Implement safe authenticated identity lookup.
- [x] T022 Implement bounded repository discovery with pagination validation.
- [x] T023 Map GitHub CLI/API failures into stable plugin error categories.
- [x] T024 Author token-permission failure and missing-binary regression coverage (execution remains gated).

## Phase 3 — Git adapter and repository workflows

- [x] T030 Implement repository registration and local repository discovery.
- [x] T031 Implement status and bounded diff inspection.
- [x] T032 Implement branch listing and recent history.
- [x] T033 Implement GitHub-only clone validation and safe destination creation.
- [x] T034 Implement branch checkout and fetch/pull.
- [x] T035 Implement commit with controlled identity and validated message.
- [x] T036 Implement push to an approved remote without force options.
- [x] T037 Add per-repository mutation locks and operation conflict handling.
- [x] T038 Author Git adapter regression coverage for failure, cancellation, timeout, clone cleanup, malformed input, path attacks, and non-recursive Git configuration inspection (execution remains gated).

- [x] T039 Implement bounded working-tree text-file reads for assistant context with repository-relative path and symlink validation.
- [x] T046 Implement atomic, 1 MiB-bounded text-file writes for the assistant with per-user workspace containment and change-risk authorization.
- [x] T047 Implement validated local branch creation and switch through a change-risk Termix Operation.
- [x] T048 Implement single-file deletion with symlink/directory rejection and destructive-risk approval.
- [x] T049 Revalidate file and parent device/inode identities across read, atomic replacement, and deletion boundaries to detect filesystem path swaps; residual host-level TOCTOU exposure is documented.
- [x] T078 Neutralize inherited Git system/global and environment-injected configuration, system attributes, and optional index-lock behavior in the shared subprocess environment; add regression assertions (execution remains gated).
- [x] T079 Reserve clone destinations before invoking Git and constrain failure cleanup to the reserved directory identity; add collision-preservation regression coverage (execution remains gated).

## Phase 4 — Termix operations and routes

- [x] T040 Declare assistant-capable operations in `manifest.json`.
- [x] T041 Register every declared operation and validate inputs at the handler boundary.
- [x] T042 Apply read/change risk classifications and permissions.
- [x] T043 Add RBAC-protected UI routes with OpenAPI documentation.
- [x] T044 Update `authz.json` for every route and permission.
- [x] T045 Author operation registration, permission/risk mapping, actor authorization, and route tests (execution remains gated).

## Phase 5 — Frontend

- [x] T050 Replace starter tab with a GitHub connection and repository workspace view.
- [x] T051 Add authentication readiness and missing-binary states.
- [x] T052 Add repository discovery and local workspace views.
- [x] T053 Add status/diff/history views with bounded rendering through the repository inspection panel.
- [ ] T054 Add mutation controls only where the operation's risk/approval model permits. Deferred until Termix host approval behavior is verified in an authorized non-production test instance; do not create UI paths that bypass operation approval.
- [x] T055 Localize all UI strings and preserve frame sandbox tests.

## Phase 6 — Deployment and documentation

- [x] T060 Add additive Termix image extension for Git and GitHub CLI.
- [x] T061 Verify upstream image tag, entrypoint, runtime user, and persistent volume contract.
- [x] T062 Document Compose secret injection and secret-manager alternatives.
- [x] T063 Document GitHub token permission requirements and rotation/revocation; exact least-privilege permission set remains a runtime verification gate.
- [x] T064 Synchronize README, PRD, Spec Kit, architecture, security, testing, roadmap, changelog, and AGENTS.

## Phase 7 — Owner-authorized verification and release

- [ ] T070 Run unit and integration tests after explicit authorization.
- [ ] T071 Run typecheck, plugin validation, migration check, build, format check, and package check after explicit authorization.
- [ ] T072 Run security-focused tests and review secret redaction and filesystem confinement.
- [x] T077 Add deterministic target-file and parent-directory replacement regression coverage for read, write, and delete; each case asserts safe rejection and preservation of displaced and replacement entries.
- [ ] T073 Validate the custom image and runtime integration after explicit authorization.
- [ ] T074 Review Termix assistant operation discovery and approval behavior in a test instance.
- [x] T075 Author release notes, compatibility matrix, and operator handover checklist; actual version recording and sign-off remain release gates.
- [ ] T076 Obtain owner sign-off for production test readiness.

## Exit criteria

All P0 requirements in the PRD must be implemented and verified. No test/build/runtime status may be marked as passing without actual execution and recorded output. Production test readiness requires security review and owner-authorized verification, not just implementation completion.
- [x] T080 Use `git commit --only` with validated literal pathspecs, reject duplicate paths, and avoid a preliminary `git add` against the shared index; author regression coverage (execution remains gated).
- [x] T081 Validate the cloned repository's Git metadata and object-store confinement before reporting clone success; author regression coverage (execution remains gated).
- [x] T082 Add handler-level non-mutating dry-run guards to all nine mutating Operations and author regression coverage (execution remains gated).
- [x] T083 Reject symlinked or wrong-type Git metadata entries before invoking Git and author regression coverage (execution remains gated).


- [x] Extend Git metadata confinement to recursively inspect object, ref, and reflog trees with explicit entry/depth bounds; add nested symlink regression cases. (Implementation and tests authored; execution pending.)


- [x] T084 Extend metadata symlink inspection to the complete .git tree (including info, hooks, and shallow state), with bounded traversal and representative regression cases. Implementation and test cases authored; execution pending.
- [x] T085 Reconcile the documentation landing page and add canonical feature and documentation inventories against the actual manifest, registrations, routes, and source tree. Source-level reconciliation completed; automated checks remain pending.

- [x] T086 Add a fail-closed regression case for metadata traversal depth overflow. Test authored, execution pending; the separate high-cardinality entry-count fixture was subsequently delivered in T088.

- [x] T087 Reject multiply-linked regular files throughout the complete Git metadata tree and author a regression case proving rejection occurs before Git execution; test execution remains pending.

- [x] T088 Enforce the remaining metadata-entry budget against each directory listing before per-entry lstat work; author a deterministic 100,001-entry fixture that asserts fail-closed behavior before Git execution. Test execution remains pending.

- [x] T089 Reject Git common-directory markers, object alternate files, and linked-worktree administrative metadata during filesystem-only preflight; pin preliminary identity inspection to the validated worktree path and distinguish metadata disappearance from inspection failures. Regression cases authored; execution pending.
