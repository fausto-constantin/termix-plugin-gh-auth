# Architecture Decision Records

This directory records decisions that materially affect product scope, security, or long-term compatibility.

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-termix-plugin-adapter.md) | Integrate through the Termix plugin SDK; do not fork Termix core. | Accepted |
| [0002](0002-github-token-and-credential-flow.md) | Use deployment-provided secret env and stateless child-process authentication. | Proposed |
| [0003](0003-managed-workspace-and-operation-boundary.md) | Start with plugin-managed local repositories and typed Operations, not arbitrary shell or remote hosts. | Proposed |

New decisions should include context, decision, alternatives, consequences, and security/compatibility impact.
