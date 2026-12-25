# Compatibility Matrix

**Status:** declared compatibility targets; runtime compatibility is not yet verified.

| Component | Declared target | Verification status |
| --- | --- | --- |
| Termix server | `>=26.11.1-0` | Not runtime-tested |
| Termix Plugin API | `^2.0.0` | Manifest constraint; host integration not tested |
| Termix Plugin SDK | Development dependency `^2.12.0`; peer range `^2.0.0` | Installed SDK guide and exact host behavior not independently verified in this GitHub workspace |
| Node.js | `>=22.12.0` | Package engine constraint; runtime not tested |
| Operating system | Linux | Only declared manifest platform |
| React | Peer dependency `^19.2.8` | Frontend build not verified |
| Express | Peer dependency `^5.2.1` | Route integration not verified |
| Git | Required runtime binary | Version and runtime-user execution not verified |
| GitHub CLI | Required runtime binary | Version and credential-helper behavior not verified |
| Termix base image | `ghcr.io/termix-ssh/termix:latest` in example | Floating tag; pin a validated tag/digest before production |

## Compatibility policy

- The installed Termix SDK types and guide are authoritative for plugin API usage.
- Preserve the upstream Termix entrypoint, command, runtime user, and data volume.
- Git and GitHub CLI are external runtime dependencies installed by the additive Dockerfile.
- The plugin uses GitHub.com HTTPS only; GitHub Enterprise Server is not supported.
- The plugin uses one deployment-provided GitHub identity shared across Termix actors; each actor has a separate local workspace.
- Runtime and host approval behavior must be validated against the exact Termix image/version selected for deployment.

## Release verification record

No build, typecheck, plugin validation, Docker build, or runtime integration check has been executed. Update this matrix with exact image digest, Node/Git/GitHub CLI versions, and recorded verification results after the owner authorizes that phase.


## Upstream template provenance

The plugin repository is not itself a GitHub fork. Its template lineage is `fausto-constantin/Termix-Plugin-Template`, which is a fork of `Termix-SSH/Termix-Plugin-Template`. At the recorded comparison baseline, both template repositories resolve to upstream tree `2b20ad3a9d3c0da46322610767b553b7b534e064`; the plugin tree was `3bda511241b5bb96d6a5bdfcdc1eea252420f3a6`. The source-tree comparison found 65 plugin files and 43 upstream-template files: 38 shared paths, of which 22 were byte-identical and 16 had diverged; 27 paths were plugin-only and 5 upstream-only.

The five upstream-only paths are the starter notes persistence scaffold (`migrations/mysql/0001_create_notes.sql`, `migrations/postgres/0001_create_notes.sql`, `migrations/sqlite/0001_create_notes.sql`, `migrations/snapshot.json`, and `src/backend/tables.ts`). Their absence is intentional because this plugin uses the managed filesystem workspace and does not retain the template's notes database. Plugin-only paths comprise the Git adapter, tests, Docker extension, product/specification/operations documentation, and decision records. The comparison is a snapshot, not an ongoing upstream synchronization mechanism; repeat it when adopting a new template baseline.
