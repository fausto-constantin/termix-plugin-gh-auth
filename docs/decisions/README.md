# Architecture Decision Records

This directory records decisions that materially affect product scope, security, or long-term compatibility.

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-termix-plugin-adapter.md) | Integrate through the Termix plugin SDK; do not fork Termix core. | Accepted |
| [0002](0002-github-token-and-credential-flow.md) | Use deployment-provided secret env and stateless child-process authentication. | Proposed |
| [0003](0003-managed-workspace-and-operation-boundary.md) | Use per-user managed workspaces and typed Operations, not arbitrary shell or remote hosts. | Accepted |
| [0004](0004-in-process-plugin-trust-boundary.md) | Treat all in-process backend plugins as part of the deployment-secret trust boundary. | Accepted |
| [0005](0005-bounded-assistant-file-editing.md) | Give the assistant bounded text-file read/write Operations, not arbitrary filesystem access. | Accepted |
| [0006](0006-destructive-single-file-deletion.md) | Permit only explicitly approved, bounded single-file deletion; reject directories and symlinks. | Accepted |
| [0007](0007-git-transport-and-metadata-confinement.md) | Restrict Git transport, local configuration, common directories, and object stores to the managed GitHub clone. | Accepted |
| [0008](0008-git-subprocess-environment.md) | Neutralize inherited Git system/global and environment-injected configuration in child processes. | Accepted |

New decisions should include context, decision, alternatives, consequences, and security/compatibility impact.
