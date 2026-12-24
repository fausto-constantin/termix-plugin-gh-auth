# Contributing to Termix GitHub Auth

## Before changing code

Read [AGENTS.md](AGENTS.md), the [engineering guide](docs/engineering-guide.md), the [architecture](docs/architecture.md), and the [Spec Kit task list](../specs/001-github-git-assistant/tasks.md). Also read the SDK's `PLUGIN-GUIDE.md` from the installed package.

The repository is a Termix plugin, not a standalone Git server. Keep integrations within the public Termix Plugin SDK and preserve compatibility with upstream Termix.

## Development commands

```bash
npm install
npm run build
npm test
npm run typecheck
npm run validate
npm run format:check
npm run pack
```

These are the expected project checks, not evidence that they have been run. The project owner must explicitly authorize the verification phase before executing tests, builds, typechecks, lint/format checks, Docker validation, runtime debugging, CI/CD, or deployment.

## Implementation rules

- Add operations to both `manifest.json` and the backend registration code.
- Use fixed executable names and argument arrays; never use shell interpolation.
- Validate all user-controlled values, including repository identifiers, paths, branches, and commit metadata.
- Keep secrets server-side and redact them from all process output and errors.
- Enforce workspace containment and per-user authorization.
- Do not add destructive Git operations without an explicit product/security review.
- Add localized strings to `locales/en.json`.
- Document every route with an OpenAPI block and test it.
- Update `authz.json` whenever routes or permissions change.
- Update the PRD/spec/roadmap and changelog when scope or user-visible behavior changes.

## Documentation structure

- `docs/PRD.md`: product goals and requirements.
- `specs/001-github-git-assistant/`: feature specification, implementation plan, and tasks.
- `docs/architecture.md`: component and trust-boundary design.
- `docs/engineering-guide.md`: implementation conventions.
- `docs/security.md`: threat model and controls.
- `docs/testing.md`: verification requirements.
- `docs/roadmap.md`: milestones and release gates.
- `docs/decisions/`: architecture decision records.

## Pull request checklist

- [ ] Scope matches the PRD and feature specification.
- [ ] No secrets appear in source, logs, fixtures, screenshots, or docs.
- [ ] No arbitrary command execution or path escape is possible.
- [ ] New operations are declared, registered, permission-gated, and risk-classified.
- [ ] New routes have OpenAPI documentation, authorization entries, and tests.
- [ ] User-facing strings are localized.
- [ ] Docs and changelog reflect actual behavior.
- [ ] Required checks have been run only after authorization and their results are recorded accurately.
