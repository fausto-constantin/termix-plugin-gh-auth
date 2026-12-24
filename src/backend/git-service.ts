import fs from "node:fs/promises";
import path from "node:path";
import type { PluginContext, PluginProcessHandle } from "@termix-ssh/plugin-sdk/backend";

const MAX_OUTPUT_BYTES = 256 * 1024;
const DEFAULT_TIMEOUT_MS = 30_000;
const GITHUB_OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const GITHUB_REPO = /^[A-Za-z0-9_.-]{1,100}$/;
const GIT_BRANCH = /^(?!-)(?!\.)(?!.*\.\.)(?!.*\/\/)(?!.*@\{)[A-Za-z0-9._/-]{1,128}(?<!\.)$/;

export interface CommandResult {
  stdout: string;
  stderr: string;
}

export interface GitHubRepository {
  nameWithOwner: string;
  description: string | null;
  isPrivate: boolean;
  url: string;
}

export interface GitService {
  authStatus(): Promise<{ configured: boolean; authenticated: boolean; login?: string; error?: string }>;
  listRemoteRepositories(limit?: number): Promise<GitHubRepository[]>;
  listLocalRepositories(): Promise<Array<{ repository: string; path: string }>>;
  cloneRepository(repository: string): Promise<{ repository: string; path: string }>;
  repositoryStatus(repository: string): Promise<{ repository: string; status: string }>;
  repositoryDiff(repository: string): Promise<{ repository: string; diff: string }>;
  repositoryBranches(repository: string): Promise<{ repository: string; branches: string[] }>;
  repositoryLog(repository: string, limit?: number, signal?: AbortSignal): Promise<{ repository: string; commits: Array<{ hash: string; subject: string; date: string }> }>;
  checkoutBranch(repository: string, branch: string, signal?: AbortSignal): Promise<{ repository: string; branch: string }>;
  fetchRepository(repository: string, signal?: AbortSignal): Promise<{ repository: string; fetched: boolean }>;
  pullRepository(repository: string, signal?: AbortSignal): Promise<{ repository: string; branch: string }>;
  commitChanges(repository: string, message: string, signal?: AbortSignal): Promise<{ repository: string; commit: string }>;
  pushChanges(repository: string, signal?: AbortSignal): Promise<{ repository: string; branch: string }>;
}

export class GitServiceError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "GitServiceError";
  }
}

export function parseRepositoryIdentifier(value: unknown): { owner: string; name: string; identifier: string } {
  if (typeof value !== "string" || value.length > 142) {
    throw new GitServiceError("Repository must use the owner/name format.", "invalid_input");
  }
  const parts = value.trim().split("/");
  if (parts.length !== 2 || !GITHUB_OWNER.test(parts[0]) || !GITHUB_REPO.test(parts[1]) || parts[0] === "." || parts[0] === ".." || parts[1] === "." || parts[1] === "..") {
    throw new GitServiceError("Repository must use a valid GitHub owner/name identifier.", "invalid_input");
  }
  return { owner: parts[0], name: parts[1], identifier: `${parts[0]}/${parts[1]}` };
}

function safeOutput(value: string, token: string | undefined): string {
  let result = value;
  if (token) result = result.split(token).join("[redacted]");
  return result.replace(/(authorization\s*:\s*(?:bearer|token)\s+)[^\s]+/gi, "$1[redacted]")
    .replace(/https:\/\/[^/@\s]+:[^/@\s]+@github\.com/gi, "https://[redacted]@github.com")
    .slice(0, MAX_OUTPUT_BYTES);
}

export function createGitService(ctx: PluginContext): GitService {
  const token = process.env.GITHUB_TOKEN?.trim() || undefined;
  let workspacePromise: Promise<string> | undefined;

  const workspace = async (): Promise<string> => {
    workspacePromise ??= (async () => {
      const root = path.join(await ctx.files.dataDir(), "repositories");
      await fs.mkdir(root, { recursive: true, mode: 0o700 });
      return fs.realpath(root);
    })();
    return workspacePromise;
  };

  const run = async (
    executable: "git" | "gh",
    args: string[],
    options: { cwd?: string; timeoutMs?: number; githubAuth?: boolean; signal?: AbortSignal } = {},
  ): Promise<CommandResult> => {
    if (options.githubAuth && !token) {
      throw new GitServiceError("Configure GITHUB_TOKEN in the Termix deployment environment.", "configuration_missing");
    }

    const env: Record<string, string> = {
      GIT_TERMINAL_PROMPT: "0",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GH_PROMPT_DISABLED: "1",
      ...(options.githubAuth && token ? { GH_TOKEN: token, GITHUB_TOKEN: token } : {}),
    };

    let handle: PluginProcessHandle;
    try {
      handle = await ctx.process.run(executable, args, {
        cwd: options.cwd,
        env,
        timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      });
    } catch (error) {
      const message = safeOutput(error instanceof Error ? error.message : "Could not start the required executable.", token);
      if (/enoent|not found|no such file/i.test(message)) {
        throw new GitServiceError(`${executable} is not installed or is not available to the plugin runtime.`, "binary_missing");
      }
      throw new GitServiceError(message || "Could not start the Git process.", "process_failed");
    }

    let stdout = "";
    let stderr = "";
    let outputBytes = 0;
    let outputExceeded = false;
    const append = (current: string, chunk: string): string => {
      const bytes = Buffer.from(chunk, "utf8");
      const remaining = Math.max(0, MAX_OUTPUT_BYTES - outputBytes);
      outputBytes += bytes.byteLength;
      if (outputBytes > MAX_OUTPUT_BYTES) {
        outputExceeded = true;
        handle.kill("SIGKILL");
        return current + bytes.subarray(0, remaining).toString("utf8");
      }
      return current + chunk;
    };
    const abort = () => handle.kill("SIGTERM");
    if (options.signal?.aborted) abort();
    else options.signal?.addEventListener("abort", abort, { once: true });
    handle.onStdout((chunk) => { stdout = append(stdout, chunk); });
    handle.onStderr((chunk) => { stderr = append(stderr, chunk); });

    let exit: { code: number | null; signal: string | null };
    try {
      exit = await handle.exited;
    } catch (error) {
      throw new GitServiceError(safeOutput(error instanceof Error ? error.message : "Process could not start.", token), "process_failed");
    } finally {
      options.signal?.removeEventListener("abort", abort);
    }

    if (outputExceeded) throw new GitServiceError("Git command output exceeded the configured safety limit.", "output_limit_exceeded");
    if (exit.code !== 0) {
      const detail = safeOutput(stderr.trim() || stdout.trim(), token);
      const message = detail ? detail.slice(0, 1200) : "The Git command did not complete successfully.";
      if (/authentication failed|bad credentials|http 401|http 403|not logged in/i.test(message)) {
        throw new GitServiceError("GitHub authentication failed or the token lacks the required repository permissions.", "authentication_failed");
      }
      throw new GitServiceError(message, exit.signal ? "process_terminated" : "process_failed");
    }
    return { stdout: safeOutput(stdout, token), stderr: safeOutput(stderr, token) };
  };

  const repoPath = async (identifier: string): Promise<string> => {
    const parsed = parseRepositoryIdentifier(identifier);
    const root = await workspace();
    const candidate = path.join(root, `${parsed.owner}__${parsed.name}`);
    let stat;
    try {
      stat = await fs.lstat(candidate);
    } catch {
      throw new GitServiceError("Repository is not cloned into the managed workspace.", "repository_not_found");
    }
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw new GitServiceError("Repository path is not a managed directory.", "workspace_violation");
    }
    const real = await fs.realpath(candidate);
    const relative = path.relative(root, real);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative) || real !== candidate) {
      throw new GitServiceError("Repository path escaped the managed workspace.", "workspace_violation");
    }
    try {
      const gitDirectory = await fs.stat(path.join(real, ".git"));
      if (!gitDirectory.isDirectory()) throw new Error("not a git directory");
    } catch {
      throw new GitServiceError("The selected workspace directory is not a supported Git clone.", "repository_not_found");
    }
    return real;
  };

  const git = async (identifier: string, args: string[], options: { timeoutMs?: number; githubAuth?: boolean; signal?: AbortSignal } = {}) => {
    const cwd = await repoPath(identifier);
    const prefix = options.githubAuth
      ? ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", "-c", "core.hooksPath=/dev/null"]
      : ["-c", "core.hooksPath=/dev/null"];
    return run("git", [...prefix, "-C", cwd, ...args], { timeoutMs: options.timeoutMs, githubAuth: options.githubAuth, signal: options.signal });
  };

  return {
    async authStatus() {
      if (!token) return { configured: false, authenticated: false, error: "GITHUB_TOKEN is not configured." };
      try {
        const result = await run("gh", ["api", "user", "--jq", ".login"], { githubAuth: true });
        const login = result.stdout.trim();
        if (!/^[A-Za-z0-9-]{1,39}$/.test(login)) throw new GitServiceError("GitHub returned an unexpected account identity.", "invalid_response");
        return { configured: true, authenticated: true, login };
      } catch (error) {
        const message = error instanceof GitServiceError ? error.message : "GitHub authentication could not be verified.";
        return { configured: true, authenticated: false, error: message };
      }
    },

    async listRemoteRepositories(limit = 30) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new GitServiceError("Repository limit must be between 1 and 100.", "invalid_input");
      const result = await run("gh", ["repo", "list", "--limit", String(limit), "--json", "nameWithOwner,description,isPrivate,url"], { githubAuth: true });
      let parsed: unknown;
      try { parsed = JSON.parse(result.stdout); } catch { throw new GitServiceError("GitHub returned an invalid repository response.", "invalid_response"); }
      if (!Array.isArray(parsed)) throw new GitServiceError("GitHub returned an invalid repository list.", "invalid_response");
      return parsed.slice(0, limit).map((item): GitHubRepository => {
        if (!item || typeof item !== "object") throw new GitServiceError("GitHub returned malformed repository metadata.", "invalid_response");
        const row = item as Record<string, unknown>;
        const repo = parseRepositoryIdentifier(row.nameWithOwner);
        const url = typeof row.url === "string" && row.url.startsWith("https://github.com/") ? row.url : `https://github.com/${repo.identifier}`;
        return { nameWithOwner: repo.identifier, description: typeof row.description === "string" ? row.description.slice(0, 500) : null, isPrivate: row.isPrivate === true, url };
      });
    },

    async listLocalRepositories() {
      const root = await workspace();
      const entries = await fs.readdir(root, { withFileTypes: true });
      const repositories: Array<{ repository: string; path: string }> = [];
      for (const entry of entries.slice(0, 500)) {
        if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
        const split = entry.name.indexOf("__");
        if (split <= 0) continue;
        const identifier = `${entry.name.slice(0, split)}/${entry.name.slice(split + 2)}`;
        try {
          const resolved = await repoPath(identifier);
          repositories.push({ repository: identifier, path: path.relative(root, resolved) });
        } catch { /* Ignore non-repository folders and unsafe entries. */ }
      }
      return repositories;
    },

    async cloneRepository(identifier) {
      const parsed = parseRepositoryIdentifier(identifier);
      const root = await workspace();
      const destination = path.join(root, `${parsed.owner}__${parsed.name}`);
      try {
        await fs.lstat(destination);
        throw new GitServiceError("A workspace entry already exists for this repository.", "repository_exists");
      } catch (error) {
        if (error instanceof GitServiceError) throw error;
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      const remote = `https://github.com/${parsed.identifier}.git`;
      await run("git", ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", "-c", "core.hooksPath=/dev/null", "clone", "--", remote, destination], { cwd: root, timeoutMs: 180_000, githubAuth: true });
      return { repository: parsed.identifier, path: path.relative(root, destination) };
    },

    async repositoryStatus(identifier) {
      const result = await git(identifier, ["status", "--short", "--branch"]);
      return { repository: parseRepositoryIdentifier(identifier).identifier, status: result.stdout.trim() };
    },

    async repositoryDiff(identifier) {
      const result = await git(identifier, ["diff", "--stat", "--"]);
      return { repository: parseRepositoryIdentifier(identifier).identifier, diff: result.stdout.trim() };
    },

    async repositoryBranches(identifier) {
      const result = await git(identifier, ["branch", "--list", "--format=%(refname:short)"]);
      return { repository: parseRepositoryIdentifier(identifier).identifier, branches: result.stdout.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 200) };
    },

    async repositoryLog(identifier, limit = 10, signal) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new GitServiceError("Commit limit must be between 1 and 50.", "invalid_input");
      const result = await git(identifier, ["log", "--max-count=" + limit, "--format=%h%x09%s%x09%cs"], { signal });
      const commits = result.stdout.split("\n").filter(Boolean).slice(0, limit).map((line) => {
        const [hash, subject, date] = line.split("\t");
        return { hash: (hash ?? "").slice(0, 40), subject: (subject ?? "").slice(0, 300), date: (date ?? "").slice(0, 20) };
      });
      return { repository: parseRepositoryIdentifier(identifier).identifier, commits };
    },
  };
}
