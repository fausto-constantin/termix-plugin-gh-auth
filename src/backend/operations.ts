import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import { parseRepositoryIdentifier, validateGitBranchName, validateRepositoryRelativePath, type GitService } from "./git-service.js";

function repositoryInput(input: Record<string, unknown>): string {
  return typeof input.repository === "string" ? input.repository : "";
}

function numericLimit(input: Record<string, unknown>, fallback: number, maximum: number): number {
  const value = input.limit;
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > maximum) {
    throw new Error("Limit must be an integer between 1 and " + maximum + ".");
  }
  return value;
}

export function registerOperations(ctx: PluginContext, service: GitService): void {
  if (typeof ctx.operations?.register !== "function") return;

  ctx.operations.register("gh-auth.auth-status", {
    run: async (_input, context) => {
      const status = await service.authStatus(context.signal);
      return { summary: status.authenticated ? "Authenticated to GitHub as " + status.login : status.error ?? "GitHub authentication is not configured.", data: status };
    },
  });

  ctx.operations.register("gh-auth.list-remote-repositories", {
    run: async (input, context) => {
      const repositories = await service.listRemoteRepositories(numericLimit(input, 30, 100), context.signal);
      return { summary: "Found " + repositories.length + " GitHub repositories.", data: { repositories } };
    },
  });

  ctx.operations.register("gh-auth.list-local-repositories", {
    run: async (_input, context) => {
      const repositories = await service.listLocalRepositories(context.signal);
      return { summary: repositories.length + " repositories in the managed workspace.", data: { repositories } };
    },
  });

  ctx.operations.register("gh-auth.clone-repository", {
    describe: (input) => "Would clone " + parseRepositoryIdentifier(repositoryInput(input)).identifier + " into the managed Git workspace.",
    run: async (input, context) => {
      if (context.dryRun) return { summary: "Would clone " + parseRepositoryIdentifier(repositoryInput(input)).identifier + " into the managed Git workspace.", changed: false };
      const result = await service.cloneRepository(repositoryInput(input), context.signal);
      return { summary: "Cloned " + result.repository + " into the managed workspace.", changed: true, data: result };
    },
  });

  ctx.operations.register("gh-auth.repository-status", {
    run: async (input, context) => {
      const result = await service.repositoryStatus(repositoryInput(input), context.signal);
      return { summary: "Read Git status for " + result.repository + ".", data: result };
    },
  });

  ctx.operations.register("gh-auth.repository-diff", {
    run: async (input, context) => {
      const result = await service.repositoryDiff(repositoryInput(input), context.signal);
      return { summary: "Read diff summary for " + result.repository + ".", data: result };
    },
  });

  ctx.operations.register("gh-auth.read-file", {
    run: async (input, context) => {
      const result = await service.readFile(repositoryInput(input), String(input.path ?? ""), context.signal);
      return { summary: "Read " + result.path + " from the working tree of " + result.repository + ".", data: result };
    },
  });

  ctx.operations.register("gh-auth.write-file", {
    describe: (input) => {
      const repository = parseRepositoryIdentifier(repositoryInput(input)).identifier;
      const filePath = validateRepositoryRelativePath(input.path);
      if (typeof input.content !== "string" || input.content.includes(String.fromCharCode(0)) || Buffer.byteLength(input.content, "utf8") > 1024 * 1024) {
        throw new Error("File content must be text and no larger than 1 MiB.");
      }
      return "Would write " + filePath + " in " + repository + ".";
    },
    run: async (input, context) => {
      if (typeof input.content !== "string" || input.content.includes(String.fromCharCode(0)) || Buffer.byteLength(input.content, "utf8") > 1024 * 1024) throw new Error("File content must be text and no larger than 1 MiB.");
      if (context.dryRun) return { summary: "Would write " + validateRepositoryRelativePath(input.path) + " in " + parseRepositoryIdentifier(repositoryInput(input)).identifier + ".", changed: false };
      const result = await service.writeFile(repositoryInput(input), String(input.path ?? ""), input.content, context.signal);
      return {
        summary: "Wrote " + result.bytes + " bytes to " + result.path + " in " + result.repository + ".",
        changed: true,
        data: result,
      };
    },
  });

  ctx.operations.register("gh-auth.delete-file", {
    describe: (input) => {
      const repository = parseRepositoryIdentifier(repositoryInput(input)).identifier;
      const filePath = validateRepositoryRelativePath(input.path);
      return "Would permanently delete " + filePath + " from " + repository + ".";
    },
    run: async (input, context) => {
      if (context.dryRun) return { summary: "Would permanently delete " + validateRepositoryRelativePath(input.path) + " from " + parseRepositoryIdentifier(repositoryInput(input)).identifier + ".", changed: false };
      const result = await service.deleteFile(repositoryInput(input), String(input.path ?? ""), context.signal);
      return {
        summary: "Deleted " + result.path + " from " + result.repository + ".",
        changed: true,
        data: result,
      };
    },
  });

  ctx.operations.register("gh-auth.repository-branches", {
    run: async (input, context) => {
      const result = await service.repositoryBranches(repositoryInput(input), context.signal);
      return { summary: "Found " + result.branches.length + " branches in " + result.repository + ".", data: result };
    },
  });

  ctx.operations.register("gh-auth.repository-log", {
    run: async (input, context) => {
      const result = await service.repositoryLog(repositoryInput(input), numericLimit(input, 10, 50), context.signal);
      return { summary: "Read " + result.commits.length + " recent commits from " + result.repository + ".", data: result };
    },
  });

  ctx.operations.register("gh-auth.checkout-branch", {
    describe: (input) => {
      const repository = parseRepositoryIdentifier(repositoryInput(input)).identifier;
      const branch = validateGitBranchName(input.branch);
      return "Would switch " + repository + " to branch " + branch + ".";
    },
    run: async (input, context) => {
      if (context.dryRun) return { summary: "Would switch " + parseRepositoryIdentifier(repositoryInput(input)).identifier + " to branch " + validateGitBranchName(input.branch) + ".", changed: false };
      const result = await service.checkoutBranch(repositoryInput(input), String(input.branch ?? ""), context.signal);
      return { summary: "Switched " + result.repository + " to " + result.branch + ".", changed: true, data: result };
    },
  });

  ctx.operations.register("gh-auth.create-branch", {
    describe: (input) => {
      const repository = parseRepositoryIdentifier(repositoryInput(input)).identifier;
      const branch = validateGitBranchName(input.branch);
      return "Would create and switch to branch " + branch + " in " + repository + ".";
    },
    run: async (input, context) => {
      if (context.dryRun) return { summary: "Would create and switch to branch " + validateGitBranchName(input.branch) + " in " + parseRepositoryIdentifier(repositoryInput(input)).identifier + ".", changed: false };
      const result = await service.createBranch(repositoryInput(input), String(input.branch ?? ""), context.signal);
      return { summary: "Created and switched " + result.repository + " to branch " + result.branch + ".", changed: true, data: result };
    },
  });

  ctx.operations.register("gh-auth.fetch-repository", {
    describe: (input) => "Would fetch updates from the validated GitHub origin for " + parseRepositoryIdentifier(repositoryInput(input)).identifier + ".",
    run: async (input, context) => {
      if (context.dryRun) return { summary: "Would fetch updates from the validated GitHub origin for " + parseRepositoryIdentifier(repositoryInput(input)).identifier + ".", changed: false };
      const result = await service.fetchRepository(repositoryInput(input), context.signal);
      return { summary: "Fetched updates for " + result.repository + ".", changed: true, data: result };
    },
  });

  ctx.operations.register("gh-auth.pull-repository", {
    describe: (input) => "Would fast-forward the current branch of " + parseRepositoryIdentifier(repositoryInput(input)).identifier + " from its GitHub origin.",
    run: async (input, context) => {
      if (context.dryRun) return { summary: "Would fast-forward the current branch of " + parseRepositoryIdentifier(repositoryInput(input)).identifier + " from its GitHub origin.", changed: false };
      const result = await service.pullRepository(repositoryInput(input), context.signal);
      return { summary: "Fast-forwarded " + result.repository + " from origin/" + result.branch + ".", changed: true, data: result };
    },
  });

  ctx.operations.register("gh-auth.commit-changes", {
    describe: (input) => {
      const repository = parseRepositoryIdentifier(repositoryInput(input)).identifier;
      const message = input.message;
      const paths = typeof input.paths === "string" ? input.paths.split("\n").map((entry) => entry.trim()).filter(Boolean) : [];
      if (typeof message !== "string" || !message.trim() || message.length > 500 || message.includes(String.fromCharCode(0))) {
        throw new Error("Commit message must contain 1 to 500 characters.");
      }
      if (paths.length < 1 || paths.length > 100) throw new Error("Select between 1 and 100 repository-relative paths to commit.");
      const safePaths = paths.map((entry) => validateRepositoryRelativePath(entry));
      if (new Set(safePaths).size !== safePaths.length) throw new Error("Commit paths must be unique.");
      return "Would create a commit in " + repository + " for " + safePaths.length + " explicitly selected file path(s).";
    },
    run: async (input, context) => {
      const paths = typeof input.paths === "string" ? input.paths.split("\n").map((entry) => entry.trim()).filter(Boolean) : [];
      if (context.dryRun) {
        const repository = parseRepositoryIdentifier(repositoryInput(input)).identifier;
        if (typeof input.message !== "string" || !input.message.trim() || input.message.length > 500 || input.message.includes(String.fromCharCode(0))) throw new Error("Commit message must contain 1 to 500 characters.");
        const safePaths = paths.map((entry) => validateRepositoryRelativePath(entry));
        if (safePaths.length < 1 || safePaths.length > 100 || new Set(safePaths).size !== safePaths.length) throw new Error("Select 1 to 100 unique repository-relative paths to commit.");
        return { summary: "Would create a commit in " + repository + " for " + safePaths.length + " explicitly selected file path(s).", changed: false };
      }
      const result = await service.commitChanges(repositoryInput(input), String(input.message ?? ""), paths, context.signal);
      return { summary: "Created commit " + result.commit + " in " + result.repository + ".", changed: true, data: result };
    },
  });

  ctx.operations.register("gh-auth.push-changes", {
    describe: (input) => "Would push the current branch of " + parseRepositoryIdentifier(repositoryInput(input)).identifier + " to its validated GitHub origin.",
    run: async (input, context) => {
      if (context.dryRun) return { summary: "Would push the current branch of " + parseRepositoryIdentifier(repositoryInput(input)).identifier + " to its validated GitHub origin.", changed: false };
      const result = await service.pushChanges(repositoryInput(input), context.signal);
      return { summary: "Pushed " + result.repository + " branch " + result.branch + " to GitHub.", changed: true, data: result };
    },
  });
}
