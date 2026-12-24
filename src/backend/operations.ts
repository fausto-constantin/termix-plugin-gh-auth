import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import type { GitService } from "./git-service.js";

function repositoryInput(input: Record<string, unknown>): string {
  return typeof input.repository === "string" ? input.repository : "";
}

function numericLimit(input: Record<string, unknown>, fallback: number, maximum: number): number {
  const value = input.limit;
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > maximum) {
    throw new Error(`Limit must be an integer between 1 and ${maximum}.`);
  }
  return value;
}

export function registerOperations(ctx: PluginContext, service: GitService): void {
  if (typeof ctx.operations?.register !== "function") return;

  ctx.operations.register("gh-auth.auth-status", {
    run: async () => {
      const status = await service.authStatus();
      return { summary: status.authenticated ? `Authenticated to GitHub as ${status.login}` : status.error ?? "GitHub authentication is not configured.", data: status };
    },
  });

  ctx.operations.register("gh-auth.list-remote-repositories", {
    run: async (input) => {
      const repositories = await service.listRemoteRepositories(numericLimit(input, 30, 100));
      return { summary: `Found ${repositories.length} GitHub repositories.`, data: { repositories } };
    },
  });

  ctx.operations.register("gh-auth.list-local-repositories", {
    run: async () => {
      const repositories = await service.listLocalRepositories();
      return { summary: `${repositories.length} repositories in the managed workspace.`, data: { repositories } };
    },
  });

  ctx.operations.register("gh-auth.clone-repository", {
    describe: (input) => `Would clone ${String(input.repository)} into the managed Git workspace.`,
    run: async (input, context) => {
      if (context.dryRun) return { summary: `Would clone ${String(input.repository)}.`, changed: false };
      const result = await service.cloneRepository(repositoryInput(input));
      return { summary: `Cloned ${result.repository} into the managed workspace.`, changed: true, data: result };
    },
  });

  ctx.operations.register("gh-auth.repository-status", {
    run: async (input) => {
      const result = await service.repositoryStatus(repositoryInput(input));
      return { summary: `Read Git status for ${result.repository}.`, data: result };
    },
  });

  ctx.operations.register("gh-auth.repository-diff", {
    run: async (input) => {
      const result = await service.repositoryDiff(repositoryInput(input));
      return { summary: `Read diff summary for ${result.repository}.`, data: result };
    },
  });

  ctx.operations.register("gh-auth.repository-branches", {
    run: async (input) => {
      const result = await service.repositoryBranches(repositoryInput(input));
      return { summary: `Found ${result.branches.length} branches in ${result.repository}.`, data: result };
    },
  });

  ctx.operations.register("gh-auth.repository-log", {
    run: async (input) => {
      const result = await service.repositoryLog(repositoryInput(input), numericLimit(input, 10, 50));
      return { summary: `Read ${result.commits.length} recent commits from ${result.repository}.`, data: result };
    },
  });
}
