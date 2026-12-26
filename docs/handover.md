# Operator Handover Checklist

**Release state:** implementation in progress; not production-test-ready and not approved for production deployment.

## 1. Before installation

- [ ] Select and pin a supported Termix image tag or digest.
- [ ] Build the additive image from `docker/termix-gh-auth.Dockerfile`.
- [ ] Record the exact Termix, Node.js, Git, and GitHub CLI versions in [the compatibility matrix](compatibility.md).
- [ ] Confirm the upstream entrypoint, startup command, runtime user, and persistent data volume are unchanged.
- [ ] Confirm Git and GitHub CLI are executable by the Termix plugin runtime user.
- [ ] Review [the security model](security.md), especially the in-process plugin trust boundary.

## 2. GitHub credential

- [ ] Create a fine-grained GitHub token restricted to the repositories this deployment needs.
- [ ] Validate the minimum token permissions for repository listing, clone, fetch, pull, and push in a non-production environment.
- [ ] Store `GITHUB_TOKEN` in the deployment secret manager; never place it in source control, Docker build arguments, labels, or command-line arguments.
- [ ] Restrict access to deployment secrets and document the rotation owner.
- [ ] Restart/reload the plugin after token rotation because the backend reads the token at activation.
- [ ] Confirm the plugin never returns or logs the token.

## 3. Termix authorization

- [ ] Install and enable the plugin using the supported Termix plugin lifecycle.
- [ ] Grant `gh-auth.use` only to users allowed to inspect repositories.
- [ ] Grant `gh-auth.manage` only to trusted users allowed to mutate repositories.
- [ ] Verify change-risk and destructive-risk operations respect host approval policy.
- [ ] Verify assistant operation discovery and policy behavior in the actual host.
- [ ] Keep mutation UI deferred until host approval semantics are confirmed; do not bypass Termix Operations.

## 4. Workspace and operations

- [ ] Confirm each signed-in Termix actor receives a separate workspace.
- [ ] Confirm anonymous/background workspace access fails closed.
- [ ] Verify clone, status, diff, file read/write/delete, branch, fetch, pull, commit, and push workflows.
- [ ] Verify remote URL allowlisting, Git local config rejection, preflight common-directory/object-alternate/linked-worktree redirector rejection, and repository identity checks.
- [ ] Verify backups protect repository source and Git metadata.
- [ ] Define retention and cleanup procedures for actor workspaces.

## 5. Required release gates

- [ ] Owner authorizes automated verification.
- [ ] Tests, typecheck, plugin validation, format checks, build, and package validation pass with recorded output.
- [ ] Security review covers credential handling, process execution, filesystem confinement, Git config, authorization, and operation approval.
- [ ] Docker image and non-production runtime integration are verified.
- [ ] Token rotation and revocation behavior are verified.
- [ ] Compatibility matrix is updated with actual versions and results.
- [ ] Release notes and rollback instructions are reviewed.
- [ ] Owner signs off production-test readiness.

## 6. Rollback and incident response

- Disable the plugin or remove its operations if a security issue is suspected.
- Revoke and replace the GitHub token if it may have been exposed.
- Preserve relevant safe Termix operation records without exporting process environments or secrets.
- Restore repository workspaces only from protected backups.
- Rebuild from a pinned, reviewed image; do not modify the upstream Termix entrypoint as an emergency workaround.

No production deployment or CI/CD action is authorized by this checklist.

**Additional Git metadata boundary:** repository validation recursively rejects symlinks, special filesystem entries, and regular metadata files with `nlink > 1` anywhere beneath `.git`. A hard-link regression is authored but remains unexecuted. This narrows external inode-sharing risks for mutable metadata such as reflogs; it is not a race-free OS sandbox.


**Metadata redirector boundary:** `.git/commondir`, object alternate files, and linked-worktree administrative metadata are rejected by the filesystem-only scan before Git is invoked. The preliminary identity command pins `core.worktree` to the validated workspace path. These source changes and regression cases remain unexecuted pending owner authorization.
