# Deployment Guide

**Status:** deployment files are present but the custom image has not been built or runtime-tested.

## Runtime requirements

The plugin requires:
- Git (`git`) for repository operations.
- GitHub CLI (`gh`) for GitHub API access and Git HTTPS credential-helper integration.
- A Termix version compatible with the manifest engine requirement.

The official Termix image is `ghcr.io/termix-ssh/termix:latest`. The official Dockerfile is based on Node 26 slim and the upstream entrypoint launches the Termix plugin launcher. Its documented runtime package set does not include Git or GitHub CLI.

## Build the additive runtime image

This repository includes `docker/termix-gh-auth.Dockerfile`. It extends the official Termix image and installs Git and GitHub CLI. It deliberately preserves the upstream entrypoint, command, data volume, and runtime user model.

```bash
docker build \
  -f docker/termix-gh-auth.Dockerfile \
  --build-arg TERMIX_BASE_IMAGE=ghcr.io/termix-ssh/termix:latest \
  -t termix-gh-auth:local .
```

For reproducible production use, pin `TERMIX_BASE_IMAGE` to a specific stable Termix version or digest after the image has been validated. Keep the custom image updated as upstream Termix and Git/GitHub CLI receive security updates.

## Compose integration

Merge `docker/compose.override.example.yml` with the official Termix Compose deployment. Set `GH_AUTH_PLUGIN_DIR` to the absolute path of this plugin repository if it is not colocated with the primary Compose project. The override builds the custom image and injects the token from the deployment environment.

```yaml
services:
  termix:
    build:
      context: ${GH_AUTH_PLUGIN_DIR:-.}
      dockerfile: docker/termix-gh-auth.Dockerfile
      args:
        TERMIX_BASE_IMAGE: ghcr.io/termix-ssh/termix:latest
    image: termix-gh-auth:local
    environment:
      GITHUB_TOKEN: ${GITHUB_TOKEN:?Set GITHUB_TOKEN in your deployment secrets}
```

Do not place the token in the Dockerfile, image build arguments, command line, labels, source control, or support bundles.

## Plugin environment contract

`GITHUB_TOKEN` is declared in `manifest.json` with `secret: true` and `required: false`. It is optional at activation so the plugin can load and show a useful not-configured state. The manifest declares the variable so Termix validation recognizes it; this is not per-plugin environment isolation. Termix backend plugins run in-process and any installed backend plugin may read process.env. Only install trusted backend plugins in the same Termix instance, or use a separate credential broker/Termix deployment.

When an authenticated operation runs, the backend passes `GH_TOKEN` and `GITHUB_TOKEN` explicitly to the child process. The token is not written to Git config, remote URLs, or credential files. Git HTTPS uses the fixed `gh auth git-credential` helper. The backend reads the environment at plugin activation; reload/restart the plugin after rotating the deployment secret.

## Token permissions

Use a fine-grained token limited to the repositories the plugin should access. Validate the exact repository permissions needed for list, clone, fetch, pull, and push before production. Repository files are isolated into per-user workspaces, but all users still use the deployment's shared GitHub token identity. Use repository-scoped fine-grained credentials and grant plugin permissions carefully.

## Persistent data

Git working trees are stored under `repositories/<actor-hash>/<owner>__<repo>` in the plugin-owned Termix data directory. Preserve the official `/app/data` volume. Backups include repository source and metadata and must be protected as sensitive data. Pre-isolation development clones stored directly under `repositories/<owner>__<repo>` are not automatically assigned to a user; back them up and manually migrate or reclone them into the intended user's workspace.

## Non-production verification gate

- [ ] Confirm the selected official Termix image tag/digest.
- [ ] Build the custom image and confirm Git and GitHub CLI versions.
- [ ] Confirm upstream entrypoint, command, volume, and runtime user behavior are unchanged.
- [ ] Confirm Git and gh are executable by the Termix plugin runtime user.
- [ ] Inject a test token using the deployment secret mechanism.
- [ ] Confirm the plugin reports configured/authenticated without exposing the token.
- [ ] Verify repository listing, clone, status, diff, branch, log, fetch, pull, commit, and push.
- [ ] Verify non-admin users cannot invoke mutation operations.
- [ ] Verify assistant operation discovery and Termix approval behavior.
- [ ] Rotate/revoke the test token and verify safe failure behavior.
- [ ] Review filesystem, hook/filter, and remote URL security behavior.

This guide and Dockerfile have not been built or runtime-tested. Production deployment is not authorized by this documentation change.
