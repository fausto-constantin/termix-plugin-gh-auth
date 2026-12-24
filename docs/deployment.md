# Deployment Guide

- **Status:** planned deployment contract; not yet validated as an installable image.
- **Scope:** self-hosted Termix deployment with the GitHub Auth plugin.
- **Principle:** extend the official Termix runtime; do not fork Termix or replace its startup behavior.

## 1. Runtime prerequisites

The plugin backend needs:
- Git (`git`) for local repository operations.
- GitHub CLI (`gh`) for GitHub API access and Git HTTPS credential integration.
- A Termix runtime version compatible with the plugin manifest and installed SDK.

Do not assume these binaries exist in the stock Termix image. Confirm their availability in the exact image tag being deployed.

## 2. Additive image strategy

Use a separate Dockerfile that extends a pinned official Termix image and adds only the required packages. Before using the image in a real environment, verify:
- The exact official image reference and tag.
- The base distribution and package manager.
- The upstream entrypoint and command.
- The expected runtime user and filesystem permissions.
- The persistent Termix data volume path.
- Git and GitHub CLI versions and update cadence.

Do not overwrite the upstream entrypoint, CMD, user, or volume contract unless the pinned upstream image requires a documented adjustment. Keep the Dockerfile separate from the plugin's normal package build.

A conceptual Dockerfile shape is:

```dockerfile
ARG TERMIX_BASE_IMAGE
FROM ${TERMIX_BASE_IMAGE}

# Install git and GitHub CLI using the package installation instructions
# for the exact pinned base image. Preserve upstream startup configuration.
```

This is intentionally a template, not a complete build recipe. Do not build or deploy it until the upstream base image and package instructions have been verified.

## 3. Inject the GitHub token

Configure the secret in the deployment platform's secret manager or protected environment. For Compose, the expected environment contract is:

```yaml
services:
  termix:
    environment:
      GITHUB_TOKEN: ${GITHUB_TOKEN:?GITHUB_TOKEN must be configured}
```

The environment variable is the credential source. The plugin manifest must declare it as a secret, and the backend must pass it explicitly to the child process that requires it. Never add the literal token to the Compose file, Dockerfile, image build arguments, labels, command line, or source control.

Prefer a fine-grained token scoped to only the repositories and permissions required by the enabled operations. Validate exact permissions before production use. Establish a rotation and revocation procedure.

## 4. Plugin installation

1. Confirm the Termix version satisfies the plugin manifest engine requirement.
2. Install the plugin using the supported Termix plugin installation flow.
3. Configure the `GITHUB_TOKEN` secret in the Termix runtime.
4. Ensure `git` and `gh` are present in the plugin process environment.
5. Grant the plugin permission only to intended users.
6. Verify authentication readiness without exposing the credential.
7. Enable assistant-facing operations only after reviewing each operation's risk and permission.

## 5. Persistent storage

Repository working trees must be stored in the plugin-owned data directory provided by the SDK. Do not bind-mount arbitrary host paths into the plugin or accept arbitrary absolute paths from users. Backups of the Termix data volume may contain source code and repository metadata; protect them accordingly.

## 6. Operational maintenance

- Pin the official Termix base image to a tested version.
- Update the base image and Git/gh packages through a controlled change.
- Monitor GitHub token expiration and rotate before expiry.
- Revoke the token immediately if it may have been exposed.
- Keep repository storage quotas and cleanup policy under review.
- Do not collect logs that contain process environment or raw authorization headers.

## 7. Deployment verification gate

Before production testing, verify in a non-production Termix instance:
- [ ] Official base image tag and startup contract are confirmed.
- [ ] Git and gh binaries are installed and executable by the plugin runtime user.
- [ ] Termix persistent data mounts remain unchanged.
- [ ] Secret injection works without appearing in container metadata or logs.
- [ ] Plugin sees the secret only in backend context.
- [ ] Authentication and Git HTTPS work without token-bearing URLs.
- [ ] Workspace ownership and path confinement work with the actual volume.
- [ ] Token rotation and revocation behave as expected.

This guide describes the target deployment contract. It is not evidence that a custom image has been built or runtime-tested.
