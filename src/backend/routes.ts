import type { Request, Response, Router } from "express";
import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import { GitServiceError, parseRepositoryIdentifier, type GitService } from "./git-service.js";

function sendError(res: Response, error: unknown): void {
  if (error instanceof GitServiceError) {
    const status = error.code === "actor_required" || error.code === "authentication_failed" ? 401
      : error.code === "configuration_missing" || error.code === "binary_missing" ? 503
      : error.code === "repository_not_found" || error.code === "file_not_found" ? 404
      : error.code === "file_too_large" ? 413
      : error.code === "binary_file_not_supported" ? 415
      : error.code === "invalid_input" ? 400
      : error.code === "repository_exists" || error.code === "operation_conflict" || error.code === "workspace_changed" ? 409
      : error.code === "invalid_branch" ? 400
      : error.code === "workspace_violation" || error.code === "remote_not_allowed" || error.code === "repository_filter_not_allowed" || error.code === "repository_config_not_allowed" ? 403
      : error.code === "process_timeout" ? 504
      : error.code === "concurrency_limit" ? 429
      : 502;
    res.status(status).json({ error: error.message, code: error.code });
    return;
  }
  res.status(500).json({ error: "The GitHub Auth operation failed.", code: "internal_error" });
}

function sendOperationError(res: Response, outcome: { error?: string; errorCode?: string }): void {
  const code = outcome.errorCode ?? "operation_failed";
  const status = code === "actor_required" || code === "authentication_failed" ? 401
    : code === "configuration_missing" || code === "binary_missing" ? 503
    : code === "repository_not_found" || code === "file_not_found" ? 404
    : code === "file_too_large" ? 413
    : code === "binary_file_not_supported" ? 415
    : code === "invalid_input" ? 400
    : code === "repository_exists" || code === "operation_conflict" || code === "workspace_changed" ? 409
    : code === "invalid_branch" ? 400
    : code === "workspace_violation" || code === "remote_not_allowed" || code === "repository_filter_not_allowed" || code === "repository_config_not_allowed" ? 403
    : code === "process_timeout" ? 504
    : code === "concurrency_limit" ? 429
    : 502;
  res.status(status).json({ error: outcome.error ?? "The GitHub Auth operation failed.", code });
}

export function registerRoutes(router: Router, ctx: PluginContext, service: GitService): void {
  router.use(ctx.rbac.require("use") as never);

  /**
   * @openapi
   * /plugin-api/gh-auth/status:
   *   get:
   *     summary: Check GitHub authentication readiness
   *     tags: [GitHub Auth]
   *     responses:
   *       200:
   *         description: Non-sensitive authentication readiness
   */
  router.get("/status", async (_req: Request, res: Response) => {
    try { res.json(await service.authStatus()); } catch (error) { sendError(res, error); }
  });

  /**
   * @openapi
   * /plugin-api/gh-auth/repositories:
   *   get:
   *     summary: List repositories in the managed workspace
   *     tags: [GitHub Auth]
   *     responses:
   *       200:
   *         description: Managed local repositories
   */
  router.get("/repositories", async (_req: Request, res: Response) => {
    try { res.json({ repositories: await service.listLocalRepositories() }); } catch (error) { sendError(res, error); }
  });

  /**
   * @openapi
   * /plugin-api/gh-auth/remote-repositories:
   *   get:
   *     summary: List GitHub repositories visible to the configured identity
   *     tags: [GitHub Auth]
   *     responses:
   *       200:
   *         description: Bounded GitHub repository metadata
   */
  router.get("/remote-repositories", async (req: Request, res: Response) => {
    const rawLimit = req.query.limit;
    const limit = rawLimit === undefined ? 30 : Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      res.status(400).json({ error: "limit must be between 1 and 100", code: "invalid_input" });
      return;
    }
    try { res.json({ repositories: await service.listRemoteRepositories(limit) }); } catch (error) { sendError(res, error); }
  });

  /**
   * @openapi
   * /plugin-api/gh-auth/repositories/{owner}/{name}/inspect:
   *   get:
   *     summary: Inspect status, diff, branches, and recent history
   *     tags: [GitHub Auth]
   *     parameters:
   *       - in: path
   *         name: owner
   *         required: true
   *         schema: { type: string }
   *       - in: path
   *         name: name
   *         required: true
   *         schema: { type: string }
   *     responses:
   *       200:
   *         description: Bounded repository inspection results
   */
  router.get("/repositories/:owner/:name/inspect", async (req: Request, res: Response) => {
    let repository: string;
    try {
      repository = parseRepositoryIdentifier(String(req.params.owner) + "/" + String(req.params.name)).identifier;
    } catch {
      res.status(400).json({ error: "repository path must contain a valid owner and name", code: "invalid_input" });
      return;
    }
    try {
      const [status, diff, branches, log] = await Promise.all([
        ctx.operations.run("gh-auth.repository-status", { input: { repository }, via: "plugin-ui" }),
        ctx.operations.run("gh-auth.repository-diff", { input: { repository }, via: "plugin-ui" }),
        ctx.operations.run("gh-auth.repository-branches", { input: { repository }, via: "plugin-ui" }),
        ctx.operations.run("gh-auth.repository-log", { input: { repository, limit: 10 }, via: "plugin-ui" }),
      ]);
      const failed = [status, diff, branches, log].find((outcome) => outcome.error);
      if (failed) {
        sendOperationError(res, failed);
        return;
      }
      res.json({ repository, status: status.data, diff: diff.data, branches: branches.data, log: log.data });
    } catch (error) { sendError(res, error); }
  });

  /**
   * @openapi
   * /plugin-api/gh-auth/repositories/clone:
   *   post:
   *     summary: Clone a GitHub repository through a declared Termix operation
   *     tags: [GitHub Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [repository]
   *             properties:
   *               repository:
   *                 type: string
   *     responses:
   *       200:
   *         description: Operation result or approval state
   *       400:
   *         description: Invalid repository identifier
   */
  router.post("/repositories/clone", ctx.rbac.require("manage") as never, async (req: Request, res: Response) => {
    let repository: string;
    try {
      repository = parseRepositoryIdentifier(req.body?.repository).identifier;
    } catch {
      res.status(400).json({ error: "repository must use a valid owner/name identifier", code: "invalid_input" });
      return;
    }
    try {
      const outcome = await ctx.operations.run("gh-auth.clone-repository", { input: { repository } });
      if (outcome.error) {
        sendOperationError(res, outcome);
        return;
      }
      res.status(outcome.approvalId ? 202 : 200).json(outcome);
    } catch (error) { sendError(res, error); }
  });
}
