# Compatibility Matrix

**Status:** declared compatibility targets; runtime compatibility is not yet verified.

| Component | Declared target | Verification status |
| --- | --- | --- |
| Termix server | `>=26.11.1-0` | Not runtime-tested |
| Termix Plugin API | `^2.0.0` | Manifest constraint; host integration not tested |
| Termix Plugin SDK | Development dependency `^2.12.0`; peer range `^2.0.0` | Source authored against installed SDK; build/typecheck not run |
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
