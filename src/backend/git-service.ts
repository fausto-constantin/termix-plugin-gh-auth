import fs from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type { PluginContext, PluginProcessHandle } from "@termix-ssh/plugin-sdk/backend";

const MAX_OUTPUT_BYTES = 256 * 1024;
const MAX_FILE_BYTES = 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 30_000;
const GITHUB_OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const GITHUB_REPO = /^[A-Za-z0-9_.-]{1,100}$/;
const GIT_BRANCH = /^(?!-)(?!\.)(?!.*\.\.)(?!.*\/\/)(?!.*@\{)[A-Za-z0-9._\/-]{1,128}(?<!\.)$/;

const sameFileIdentity = (left: { dev: number | bigint; ino: number | bigint }, right: { dev: number | bigint; ino: number | bigint }): boolean =>
  left.dev === right.dev && left.ino === right.ino;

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
  authStatus(signal?: AbortSignal): Promise<{ configured: boolean; authenticated: boolean; login?: string; error?: string }>;
  listRemoteRepositories(limit?: number, signal?: AbortSignal): Promise<GitHubRepository[]>;
  listLocalRepositories(signal?: AbortSignal): Promise<Array<{ repository: string; path: string }>>;
  cloneRepository(repository: string, signal?: AbortSignal): Promise<{ repository: string; path: string }>;
  repositoryStatus(repository: string, signal?: AbortSignal): Promise<{ repository: string; status: string }>;
  repositoryDiff(repository: string, signal?: AbortSignal): Promise<{ repository: string; diff: string }>;
  readFile(repository: string, filePath: string, signal?: AbortSignal): Promise<{ repository: string; path: string; content: string }>;
  writeFile(repository: string, filePath: string, content: string, signal?: AbortSignal): Promise<{ repository: string; path: string; bytes: number }>;
  deleteFile(repository: string, filePath: string, signal?: AbortSignal): Promise<{ repository: string; path: string; deleted: true }>;
  repositoryBranches(repository: string, signal?: AbortSignal): Promise<{ repository: string; branches: string[] }>;
  repositoryLog(repository: string, limit?: number, signal?: AbortSignal): Promise<{ repository: string; commits: Array<{ hash: string; subject: string; date: string }> }>;
  checkoutBranch(repository: string, branch: string, signal?: AbortSignal): Promise<{ repository: string; branch: string }>;
  createBranch(repository: string, branch: string, signal?: AbortSignal): Promise<{ repository: string; branch: string }>;
  fetchRepository(repository: string, signal?: AbortSignal): Promise<{ repository: string; fetched: boolean }>;
  pullRepository(repository: string, signal?: AbortSignal): Promise<{ repository: string; branch: string }>;
  commitChanges(repository: string, message: string, paths: string[], signal?: AbortSignal): Promise<{ repository: string; commit: string }>;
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

export function validateGitBranchName(value: unknown): string {
  if (typeof value !== "string" || !GIT_BRANCH.test(value) || value.split("/").some((part) => !part || part.startsWith(".") || part.endsWith(".lock"))) {
    throw new GitServiceError("Branch name is not a supported Git reference.", "invalid_input");
  }
  return value;
}

export function validateRepositoryRelativePath(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 200 || value.startsWith("/") || value.includes(String.fromCharCode(92)) || /[\u0000-\u001f:*?"<>|]/.test(value)) {
    throw new GitServiceError("Path must be a safe repository-relative file path.", "invalid_input");
  }
  const normalized = path.posix.normalize(value);
  if (normalized !== value || normalized === "." || normalized === ".." || normalized.startsWith("../") || normalized.split("/").some((part) => part === ".git" || part === "..")) {
    throw new GitServiceError("Path cannot escape the repository or target Git metadata.", "invalid_input");
  }
  return normalized;
}


export function parseRepositoryIdentifier(value: unknown): { owner: string; name: string; identifier: string } {
  if (typeof value !== "string" || value.length > 142) {
    throw new GitServiceError("Repository must use the owner/name format.", "invalid_input");
  }
  const parts = value.trim().split("/");
  if (parts.length !== 2 || !GITHUB_OWNER.test(parts[0]) || !GITHUB_REPO.test(parts[1]) || parts[0] === "." || parts[0] === ".." || parts[1] === "." || parts[1] === "..") {
    throw new GitServiceError("Repository must use a valid GitHub owner/name identifier.", "invalid_input");
  }
  const owner = parts[0].toLowerCase();
  const name = parts[1].toLowerCase();
  return { owner, name, identifier: owner + "/" + name };
}

function isWithinDirectory(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === "" || (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative));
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
  const workspacePromises = new Map<string, Promise<string>>();


  const workspace = async (): Promise<string> => {
    const actor = ctx.currentActor();
    if (!actor || !actor.trim()) {
      throw new GitServiceError("A signed-in Termix user is required to access a repository workspace.", "actor_required");
    }
    const workspaceKey = createHash("sha256").update(actor).digest("hex").slice(0, 32);
    let pending = workspacePromises.get(workspaceKey);
    if (!pending) {
      pending = (async () => {
        const dataDir = await ctx.files.dataDir();
        await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
        const dataRoot = await fs.realpath(dataDir);
        const rootCandidate = path.join(dataRoot, "repositories");
        await fs.mkdir(rootCandidate, { recursive: true, mode: 0o700 });
        const rootStat = await fs.lstat(rootCandidate);
        if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
          throw new GitServiceError("The managed workspace root must be a real directory.", "workspace_violation");
        }
        await fs.chmod(rootCandidate, 0o700);
        const root = await fs.realpath(rootCandidate);
        const rootRelative = path.relative(dataRoot, root);
        if (!rootRelative || rootRelative.startsWith("..") || path.isAbsolute(rootRelative)) {
          throw new GitServiceError("The managed workspace root escaped plugin storage.", "workspace_violation");
        }

        const userCandidate = path.join(root, workspaceKey);
        await fs.mkdir(userCandidate, { recursive: true, mode: 0o700 });
        const userStat = await fs.lstat(userCandidate);
        if (!userStat.isDirectory() || userStat.isSymbolicLink()) {
          throw new GitServiceError("The user workspace must be a real directory.", "workspace_violation");
        }
        await fs.chmod(userCandidate, 0o700);
        const userRoot = await fs.realpath(userCandidate);
        const userRelative = path.relative(root, userRoot);
        if (userRelative !== workspaceKey || path.isAbsolute(userRelative)) {
          throw new GitServiceError("The user workspace escaped the managed workspace root.", "workspace_violation");
        }
        return userRoot;
      })();
      workspacePromises.set(workspaceKey, pending);
    }
    try {
      return await pending;
    } catch (error) {
      workspacePromises.delete(workspaceKey);
      throw error;
    }
  };

  let activeProcesses = 0;
  const MAX_CONCURRENT_PROCESSES = 4;

  const runProcess = async (
    executable: "git" | "gh",
    args: string[],
    options: { cwd?: string; timeoutMs?: number; githubAuth?: boolean; signal?: AbortSignal } = {},
  ): Promise<CommandResult> => {
    if (options.signal?.aborted) throw new GitServiceError("Operation was cancelled.", "cancelled");
    if (options.githubAuth && !token) {
      throw new GitServiceError("Configure GITHUB_TOKEN in the Termix deployment environment.", "configuration_missing");
    }

    const env: Record<string, string> = {
      GIT_TERMINAL_PROMPT: "0",
      GIT_ASKPASS: "/bin/false",
      SSH_ASKPASS: "/bin/false",
      GIT_PAGER: "cat",
      PAGER: "cat",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_SYSTEM: "/dev/null",
      GIT_CONFIG_GLOBAL: "/dev/null",
      // Neutralize inherited Git environment-based configuration injection.
      GIT_CONFIG_COUNT: "0",
      GIT_CONFIG_PARAMETERS: "",
      GIT_ATTR_NOSYSTEM: "1",
      GIT_OPTIONAL_LOCKS: "0",
      GH_PROMPT_DISABLED: "1",
      ...(options.githubAuth && token ? { GH_TOKEN: token, GITHUB_TOKEN: token } : {}),
    };

    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    let handle: PluginProcessHandle;
    try {
      handle = await ctx.process.run(executable, args, {
        cwd: options.cwd,
        env,
        timeoutMs,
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
    let timedOut = false;
    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      handle.kill("SIGKILL");
    }, Math.max(1, timeoutMs - 25));
    let cancellationTimer: ReturnType<typeof setTimeout> | undefined;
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
    const abort = () => {
      handle.kill("SIGTERM");
      cancellationTimer = setTimeout(() => handle.kill("SIGKILL"), 2_000);
    };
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
      clearTimeout(timeoutTimer);
      if (cancellationTimer) clearTimeout(cancellationTimer);
      options.signal?.removeEventListener("abort", abort);
    }

    if (options.signal?.aborted) throw new GitServiceError("Operation was cancelled.", "cancelled");
    if (timedOut) throw new GitServiceError("Git command exceeded its execution time limit.", "process_timeout");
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

  const run = async (
    executable: "git" | "gh",
    args: string[],
    options: { cwd?: string; timeoutMs?: number; githubAuth?: boolean; signal?: AbortSignal } = {},
  ): Promise<CommandResult> => {
    if (activeProcesses >= MAX_CONCURRENT_PROCESSES) {
      throw new GitServiceError("The plugin is at its concurrent process limit; retry shortly.", "concurrency_limit");
    }
    activeProcesses += 1;
    try {
      return await runProcess(executable, args, options);
    } finally {
      activeProcesses -= 1;
    }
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
    const gitDirectoryPath = path.join(real, ".git");
    try {
      const gitDirectory = await fs.lstat(gitDirectoryPath);
      if (!gitDirectory.isDirectory() || gitDirectory.isSymbolicLink()) throw new Error("not a real git directory");
    } catch {
      throw new GitServiceError("The selected workspace directory is not a supported Git clone.", "repository_not_found");
    }

    // Git metadata is part of the trust boundary too: a symlinked config,
    // object store, refs directory, or index could make Git read or mutate
    // data outside this actor's managed clone.
    const metadataDirectories = ["objects", "objects/info", "objects/pack", "refs", "logs"];
    for (const relative of metadataDirectories) {
      try {
        const entry = await fs.lstat(path.join(gitDirectoryPath, relative));
        if (!entry.isDirectory() || entry.isSymbolicLink()) {
          throw new GitServiceError("Git metadata contains an unsupported directory or symlink.", "workspace_violation");
        }
      } catch (error) {
        if (error instanceof GitServiceError) throw error;
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw new GitServiceError("Git metadata could not be inspected safely.", "workspace_violation");
        }
      }
    }
    const metadataFiles = ["config", "config.worktree", "HEAD", "index", "packed-refs"];
    for (const relative of metadataFiles) {
      try {
        const entry = await fs.lstat(path.join(gitDirectoryPath, relative));
        if (!entry.isFile() || entry.isSymbolicLink()) {
          throw new GitServiceError("Git metadata contains an unsupported file or symlink.", "workspace_violation");
        }
      } catch (error) {
        if (error instanceof GitServiceError) throw error;
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw new GitServiceError("Git metadata could not be inspected safely.", "workspace_violation");
        }
      }
    }

    // Git may follow symlinks in any metadata subtree (including info,
    // hooks, shallow state, and nested refs/objects), not only the common
    // object/ref/log directories. Inspect the complete .git tree before Git
    // runs, with explicit bounds against hostile or unexpectedly huge trees.
    const MAX_METADATA_ENTRIES = 100_000;
    const MAX_METADATA_DEPTH = 16;
    let inspectedMetadataEntries = 0;
    const inspectMetadataTree = async (directory: string, depth: number): Promise<void> => {
      if (depth > MAX_METADATA_DEPTH) {
        throw new GitServiceError("Git metadata nesting exceeds the supported safety limit.", "workspace_violation");
      }
      let entries: import("node:fs").Dirent[];
      try {
        entries = await fs.readdir(directory, { withFileTypes: true });
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR") {
          throw new GitServiceError("Git metadata changed during inspection.", "workspace_changed");
        }
        throw new GitServiceError("Git metadata could not be inspected safely.", "workspace_violation");
      }
      // Reject an oversized directory listing before issuing one lstat per entry.
      // This makes the entry-count ceiling an effective work bound, not merely
      // a counter checked after potentially expensive filesystem operations.
      if (inspectedMetadataEntries + entries.length > MAX_METADATA_ENTRIES) {
        throw new GitServiceError("Git metadata exceeds the supported inspection limit.", "workspace_violation");
      }
      for (const entry of entries) {
        inspectedMetadataEntries += 1;
        if (inspectedMetadataEntries > MAX_METADATA_ENTRIES) {
          throw new GitServiceError("Git metadata exceeds the supported inspection limit.", "workspace_violation");
        }
        const entryPath = path.join(directory, entry.name);
        let stat;
        try {
          stat = await fs.lstat(entryPath);
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code === "ENOENT" || code === "ENOTDIR") {
            throw new GitServiceError("Git metadata changed during inspection.", "workspace_changed");
          }
          throw new GitServiceError("Git metadata could not be inspected safely.", "workspace_violation");
        }
        const relativeMetadataPath = path.relative(gitDirectoryPath, entryPath).split(path.sep).join("/");
        if (relativeMetadataPath === "worktrees" && stat.isDirectory()) {
          throw new GitServiceError("Git linked-worktree metadata is not supported.", "workspace_violation");
        }
        if (
          stat.isFile()
          && (
            relativeMetadataPath === "commondir"
            || relativeMetadataPath === "objects/info/alternates"
            || relativeMetadataPath === "objects/info/http-alternates"
            || /^worktrees\/[^/]+\/(?:commondir|gitdir)$/.test(relativeMetadataPath)
          )
        ) {
          throw new GitServiceError("Git metadata redirection files are not supported.", "workspace_violation");
        }
        if (stat.isSymbolicLink()) {
          throw new GitServiceError("Git metadata symlinks are not supported.", "workspace_violation");
        }
        // Git may append reflogs and update other metadata files in place.
        // A hard link would let those writes affect an inode outside the
        // managed workspace even though the path itself contains no symlink.
        if (stat.isFile() && stat.nlink > 1) {
          throw new GitServiceError("Git metadata hard links are not supported.", "workspace_violation");
        }
        if (stat.isDirectory()) {
          await inspectMetadataTree(entryPath, depth + 1);
        } else if (!stat.isFile()) {
          throw new GitServiceError("Git metadata contains an unsupported filesystem entry.", "workspace_violation");
        }
      }
    };
    await inspectMetadataTree(gitDirectoryPath, 0);

    // A repository-local core.worktree setting can redirect Git outside the
    // managed directory even when the .git directory itself is contained.
    const identity = await run("git", [
      "-c", "core.hooksPath=/dev/null",
      "-c", "core.fsmonitor=false",
      // Pin identity inspection to the already validated worktree. A hostile
      // local core.worktree value is rejected by the later config audit, but
      // must not redirect this preliminary Git invocation.
      "-c", `core.worktree=${real}`,
      "-C", real,
      "rev-parse", "--show-toplevel", "--absolute-git-dir", "--path-format=absolute", "--git-common-dir",
    ]);
    const [reportedRoot, reportedGitDir, reportedCommonDir] = identity.stdout.trim().split(/\r?\n/);
    try {
      const canonicalRoot = reportedRoot ? await fs.realpath(reportedRoot) : "";
      const canonicalGitDir = reportedGitDir ? await fs.realpath(reportedGitDir) : "";
      const canonicalCommonDir = reportedCommonDir ? await fs.realpath(reportedCommonDir) : "";
      if (canonicalRoot !== real || canonicalGitDir !== path.join(real, ".git") || canonicalCommonDir !== path.join(real, ".git")) {
        throw new Error("Git repository identity escaped its managed directory.");
      }
    } catch {
      throw new GitServiceError("Git metadata redirects outside the managed repository workspace or uses external object alternates.", "workspace_violation");
    }
    return real;
  };

  const git = async (identifier: string, args: string[], options: { timeoutMs?: number; githubAuth?: boolean; signal?: AbortSignal } = {}) => {
    const cwd = await repoPath(identifier);
    const prefix = options.githubAuth
      ? ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false"]
      : ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false"];
    return run("git", [...prefix, "-C", cwd, ...args], { timeoutMs: options.timeoutMs, githubAuth: options.githubAuth, signal: options.signal });
  };

  const assertGitHubOrigin = async (identifier: string, signal?: AbortSignal): Promise<string> => {
    const fetchResult = await git(identifier, ["remote", "get-url", "--all", "origin"], { signal });
    const pushResult = await git(identifier, ["remote", "get-url", "--push", "--all", "origin"], { signal });
    const parseRemote = (value: string): string => {
      const urls = value.split("\n").map((line) => line.trim()).filter(Boolean);
      if (urls.length !== 1) throw new GitServiceError("Only one origin URL is supported.", "remote_not_allowed");
      // Validate the raw URL instead of relying on URL normalization: URL would
      // silently normalize default ports, dot segments, and backslash paths.
      const match = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)\/([A-Za-z0-9_.-]{1,100})$/i.exec(urls[0]);
      if (!match) throw new GitServiceError("Only canonical, credential-free GitHub HTTPS repository URLs are supported.", "remote_not_allowed");
      const repositoryName = match[2].endsWith(".git") ? match[2].slice(0, -4) : match[2];
      return parseRepositoryIdentifier(match[1] + "/" + repositoryName).identifier;
    };
    const fetchRepository = parseRemote(fetchResult.stdout);
    const pushRepository = parseRemote(pushResult.stdout);
    if (fetchRepository !== pushRepository) throw new GitServiceError("The origin fetch and push URLs must target the same GitHub repository.", "remote_not_allowed");
    return fetchRepository;
  };

  const assertSafeGitConfiguration = async (identifier: string, signal?: AbortSignal): Promise<void> => {
    const result = await git(identifier, ["config", "--local", "--no-includes", "--name-only", "--list"], { signal });
    const configuredKeys = result.stdout.split("\n").map((key) => key.trim()).filter(Boolean);
    const blockedKeys = configuredKeys.filter((key) =>
      /^filter\..+\.(clean|smudge|process)$/i.test(key)
      || /^http(?:\..+)?\.(proxy|extraheader|sslverify|sslcainfo|sslcapath)$/i.test(key)
      || /^remote\.origin\.(uploadpack|receivepack|proxy|vcs)$/i.test(key)
      || /^core\.(askpass|sshcommand|gitproxy|worktree|attributesfile|excludesfile)$/i.test(key)
      || /^diff\.(?:external|.+\.(?:command|textconv))$/i.test(key)
      || /^merge\..+\.driver$/i.test(key)
      || /^credential\./i.test(key)
      || /^url\..+\.(insteadof|pushinsteadof)$/i.test(key)
      || /^include(?:if\..+)?\.path$/i.test(key)
    );
    if (blockedKeys.length > 0) {
      throw new GitServiceError("Repository config contains external filters, includes, credential helpers, URL rewrites, transport overrides, or worktree redirection; this operation is disabled.", "repository_config_not_allowed");
    }
  };

  const activeMutations = new Set<string>();
  const withRepositoryLock = async <T>(identifier: string, operation: () => Promise<T>): Promise<T> => {
    const parsed = parseRepositoryIdentifier(identifier).identifier;
    const root = await workspace();
    const key = path.basename(root) + ":" + parsed;
    if (activeMutations.has(key)) throw new GitServiceError("Another mutation is already running for this repository.", "operation_conflict");
    activeMutations.add(key);
    try { return await operation(); }
    finally { activeMutations.delete(key); }
  };

  return {
    async authStatus(signal) {
      if (!token) return { configured: false, authenticated: false, error: "GITHUB_TOKEN is not configured." };
      try {
        const result = await run("gh", ["api", "user", "--jq", ".login"], { githubAuth: true, signal });
        const login = result.stdout.trim();
        if (!/^[A-Za-z0-9-]{1,39}$/.test(login)) throw new GitServiceError("GitHub returned an unexpected account identity.", "invalid_response");
        return { configured: true, authenticated: true, login };
      } catch (error) {
        if (signal?.aborted) throw new GitServiceError("Operation was cancelled.", "cancelled");
        const message = error instanceof GitServiceError ? error.message : "GitHub authentication could not be verified.";
        return { configured: true, authenticated: false, error: message };
      }
    },

    async listRemoteRepositories(limit = 30, signal) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new GitServiceError("Repository limit must be between 1 and 100.", "invalid_input");
      const result = await run("gh", ["api", "user/repos", "-F", "per_page=" + limit, "-F", "page=1", "--jq", "[.[] | {nameWithOwner: .full_name, description: .description, isPrivate: .private, url: .html_url}]"], { githubAuth: true, signal });
      let parsed: unknown;
      try { parsed = JSON.parse(result.stdout); } catch { throw new GitServiceError("GitHub returned an invalid repository response.", "invalid_response"); }
      if (!Array.isArray(parsed)) throw new GitServiceError("GitHub returned an invalid repository list.", "invalid_response");
      return parsed.slice(0, limit).map((item): GitHubRepository => {
        if (!item || typeof item !== "object") throw new GitServiceError("GitHub returned malformed repository metadata.", "invalid_response");
        const row = item as Record<string, unknown>;
        const repo = parseRepositoryIdentifier(row.nameWithOwner);
        // Build links from the validated repository identity; never trust an
        // API-provided URL as a navigation target.
        const url = `https://github.com/${repo.identifier}`;
        return { nameWithOwner: repo.identifier, description: typeof row.description === "string" ? row.description.slice(0, 500) : null, isPrivate: row.isPrivate === true, url };
      });
    },

    async listLocalRepositories(_signal) {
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

    async cloneRepository(identifier, signal) {
      const parsed = parseRepositoryIdentifier(identifier);
      return withRepositoryLock(parsed.identifier, async () => {
        const root = await workspace();
        const destination = path.join(root, parsed.owner + "__" + parsed.name);
        // Reserve the final path before starting Git. Cloning into an existing
        // empty directory is supported by Git and prevents a pre-existing path
        // from being mistaken for a failed clone's cleanup target.
        try {
          await fs.mkdir(destination, { mode: 0o700 });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "EEXIST") {
            throw new GitServiceError("A workspace entry already exists for this repository.", "repository_exists");
          }
          throw new GitServiceError("The repository destination could not be reserved safely.", "workspace_violation");
        }
        const reservation = await fs.lstat(destination);
        if (!reservation.isDirectory() || reservation.isSymbolicLink()) {
          throw new GitServiceError("The repository destination is not a real directory.", "workspace_violation");
        }
        const remote = "https://github.com/" + parsed.identifier + ".git";
        try {
          await run("git", ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "clone", "--", remote, destination], { cwd: root, timeoutMs: 180_000, githubAuth: true, signal });
          const completed = await fs.lstat(destination);
          if (!sameFileIdentity(reservation, completed) || !completed.isDirectory() || completed.isSymbolicLink() || await fs.realpath(destination) !== destination) {
            throw new GitServiceError("The repository destination changed while cloning.", "workspace_changed");
          }
          // Validate the resulting Git metadata before reporting a successful
          // clone; later operations must not be the first to discover that the
          // clone contains redirected metadata or external object alternates.
          await repoPath(parsed.identifier);
          return { repository: parsed.identifier, path: path.relative(root, destination) };
        } catch (error) {
          // Never recursively remove a path that no longer identifies the
          // directory this invocation reserved.
          try {
            const current = await fs.lstat(destination);
            if (sameFileIdentity(reservation, current) && current.isDirectory() && !current.isSymbolicLink()) {
              await fs.rm(destination, { recursive: true, force: true });
            }
          } catch { /* Preserve the original clone error and any replacement path. */ }
          throw error;
        }
      });
    },

    async repositoryStatus(identifier, signal) {
      await assertSafeGitConfiguration(identifier, signal);
      const result = await git(identifier, ["status", "--short", "--branch"], { signal });
      return { repository: parseRepositoryIdentifier(identifier).identifier, status: result.stdout.trim() };
    },

    async repositoryDiff(identifier, signal) {
      await assertSafeGitConfiguration(identifier, signal);
      const result = await git(identifier, ["--no-ext-diff", "--no-textconv", "diff", "HEAD", "--"], { signal });
      return { repository: parseRepositoryIdentifier(identifier).identifier, diff: result.stdout.trim() };
    },

    async readFile(identifier, filePath, signal) {
      if (signal?.aborted) throw new GitServiceError("Operation was cancelled.", "cancelled");
      const safePath = validateRepositoryRelativePath(filePath);
      const root = await repoPath(identifier);
      const parts = safePath.split("/");
      let parent = root;
      for (const segment of parts.slice(0, -1)) {
        parent = path.join(parent, segment);
        let stat;
        try { stat = await fs.lstat(parent); }
        catch { throw new GitServiceError("The requested repository file does not exist.", "file_not_found"); }
        if (!stat.isDirectory() || stat.isSymbolicLink()) throw new GitServiceError("Repository file paths cannot traverse symlinks.", "workspace_violation");
      }
      const target = path.join(parent, parts[parts.length - 1]);
      let stat;
      try { stat = await fs.lstat(target); }
      catch { throw new GitServiceError("The requested repository file does not exist.", "file_not_found"); }
      if (stat.isSymbolicLink() || !stat.isFile()) throw new GitServiceError("Only regular repository files can be read.", "workspace_violation");
      if (stat.size > MAX_FILE_BYTES) throw new GitServiceError("Repository files larger than 1 MiB cannot be read.", "file_too_large");
      const canonicalParent = await fs.realpath(parent);
      if (!isWithinDirectory(root, canonicalParent)) throw new GitServiceError("Repository file path escaped the managed workspace.", "workspace_violation");
      const expectedParentStat = await fs.lstat(parent);
      if (!expectedParentStat.isDirectory() || expectedParentStat.isSymbolicLink()) throw new GitServiceError("Repository file paths cannot traverse symlinks.", "workspace_violation");
      let buffer: Buffer;
      try {
        const handle = await fs.open(target, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
        try {
          const openedStat = await handle.stat();
          const currentParentStat = await fs.lstat(parent);
          if (!openedStat.isFile() || !sameFileIdentity(openedStat, stat) || !sameFileIdentity(currentParentStat, expectedParentStat)) {
            throw new GitServiceError("Repository file or parent changed during the read; retry the operation.", "workspace_changed");
          }
          if (openedStat.size > MAX_FILE_BYTES) throw new GitServiceError("Repository files larger than 1 MiB cannot be read.", "file_too_large");
          buffer = await handle.readFile();
        } finally {
          await handle.close();
        }
      } catch (error) {
        if (error instanceof GitServiceError) throw error;
        if ((error as NodeJS.ErrnoException).code === "ELOOP") throw new GitServiceError("Repository file paths cannot traverse symlinks.", "workspace_violation");
        throw new GitServiceError("The requested repository file could not be read safely.", "file_read_failed");
      }
      if (buffer.byteLength > MAX_FILE_BYTES) throw new GitServiceError("Repository files larger than 1 MiB cannot be read.", "file_too_large");
      if (buffer.includes(0)) throw new GitServiceError("Binary files are not returned by the repository read operation.", "binary_file_not_supported");
      let content: string;
      try { content = new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
      catch { throw new GitServiceError("Only valid UTF-8 text files can be read.", "binary_file_not_supported"); }
      return { repository: parseRepositoryIdentifier(identifier).identifier, path: safePath, content };
    },

    async writeFile(identifier, filePath, content, signal) {
      return withRepositoryLock(identifier, async () => {
        if (signal?.aborted) throw new GitServiceError("Operation was cancelled.", "cancelled");
        const safePath = validateRepositoryRelativePath(filePath);
        if (typeof content !== "string" || content.includes(String.fromCharCode(0))) {
          throw new GitServiceError("File content must be valid text without NUL characters.", "invalid_input");
        }
        const bytes = Buffer.byteLength(content, "utf8");
        if (bytes > MAX_FILE_BYTES) throw new GitServiceError("File content cannot exceed 1 MiB.", "file_too_large");
        const root = await repoPath(identifier);
        const parts = safePath.split("/");
        let parent = root;
        for (const segment of parts.slice(0, -1)) {
          parent = path.join(parent, segment);
          try {
            const stat = await fs.lstat(parent);
            if (!stat.isDirectory() || stat.isSymbolicLink()) throw new GitServiceError("Repository file paths cannot traverse symlinks.", "workspace_violation");
          } catch (error) {
            if (error instanceof GitServiceError) throw error;
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
            await fs.mkdir(parent, { mode: 0o700 });
          }
        }
        const canonicalParent = await fs.realpath(parent);
        if (!isWithinDirectory(root, canonicalParent)) throw new GitServiceError("Repository file path escaped the managed workspace.", "workspace_violation");
        const expectedParentStat = await fs.lstat(parent);
        if (!expectedParentStat.isDirectory() || expectedParentStat.isSymbolicLink()) throw new GitServiceError("Repository file paths cannot traverse symlinks.", "workspace_violation");
        const target = path.join(parent, parts[parts.length - 1]);
        let expectedTargetStat: Awaited<ReturnType<typeof fs.lstat>> | undefined;
        let mode = 0o600;
        try {
          const stat = await fs.lstat(target);
          if (stat.isSymbolicLink() || !stat.isFile()) throw new GitServiceError("Only regular repository files can be replaced.", "workspace_violation");
          expectedTargetStat = stat;
          mode = stat.mode & 0o666;
        } catch (error) {
          if (error instanceof GitServiceError) throw error;
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
        if (signal?.aborted) throw new GitServiceError("Operation was cancelled.", "cancelled");
        const temporary = path.join(parent, ".termix-write-" + randomUUID() + ".tmp");
        try {
          const handle = await fs.open(temporary, "wx", mode);
          try {
            await handle.writeFile(content, "utf8");
            await handle.sync();
          } finally {
            await handle.close();
          }
          if (signal?.aborted) throw new GitServiceError("Operation was cancelled.", "cancelled");
          const currentParentStat = await fs.lstat(parent);
          if (!sameFileIdentity(currentParentStat, expectedParentStat) || !currentParentStat.isDirectory() || currentParentStat.isSymbolicLink()) {
            throw new GitServiceError("Repository file parent changed during the write; retry the operation.", "workspace_changed");
          }
          let currentTargetStat: Awaited<ReturnType<typeof fs.lstat>> | undefined;
          try { currentTargetStat = await fs.lstat(target); }
          catch (inspectError) { if ((inspectError as NodeJS.ErrnoException).code !== "ENOENT") throw inspectError; }
          if ((expectedTargetStat && (!currentTargetStat || !sameFileIdentity(currentTargetStat, expectedTargetStat))) || (!expectedTargetStat && currentTargetStat)) {
            throw new GitServiceError("Repository file changed during the write; retry the operation.", "workspace_changed");
          }
          await fs.rename(temporary, target);
        } catch (error) {
          await fs.rm(temporary, { force: true }).catch(() => {});
          if (error instanceof GitServiceError) throw error;
          throw new GitServiceError("The repository file could not be written safely.", "file_write_failed");
        }
        return { repository: parseRepositoryIdentifier(identifier).identifier, path: safePath, bytes };
      });
    },

    async deleteFile(identifier, filePath, signal) {
      return withRepositoryLock(identifier, async () => {
        if (signal?.aborted) throw new GitServiceError("Operation was cancelled.", "cancelled");
        const safePath = validateRepositoryRelativePath(filePath);
        const root = await repoPath(identifier);
        const parts = safePath.split("/");
        let parent = root;
        for (const segment of parts.slice(0, -1)) {
          parent = path.join(parent, segment);
          let parentStat;
          try {
            parentStat = await fs.lstat(parent);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") {
              throw new GitServiceError("The requested repository file does not exist.", "file_not_found");
            }
            throw new GitServiceError("The repository file path could not be inspected safely.", "file_delete_failed");
          }
          if (!parentStat.isDirectory() || parentStat.isSymbolicLink()) {
            throw new GitServiceError("Repository file paths cannot traverse symlinks.", "workspace_violation");
          }
        }
        const canonicalParent = await fs.realpath(parent);
        if (!isWithinDirectory(root, canonicalParent)) {
          throw new GitServiceError("Repository file path escaped the managed workspace.", "workspace_violation");
        }
        const expectedParentStat = await fs.lstat(parent);
        if (!expectedParentStat.isDirectory() || expectedParentStat.isSymbolicLink()) throw new GitServiceError("Repository file paths cannot traverse symlinks.", "workspace_violation");
        const target = path.join(parent, parts[parts.length - 1]);
        let targetStat;
        try {
          targetStat = await fs.lstat(target);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            throw new GitServiceError("The requested repository file does not exist.", "file_not_found");
          }
          throw new GitServiceError("The repository file could not be inspected safely.", "file_delete_failed");
        }
        if (targetStat.isSymbolicLink() || !targetStat.isFile()) {
          throw new GitServiceError("Only regular files can be deleted; directories and symlinks are not supported.", "workspace_violation");
        }
        if (signal?.aborted) throw new GitServiceError("Operation was cancelled.", "cancelled");
        try {
          const currentParentStat = await fs.lstat(parent);
          const currentTargetStat = await fs.lstat(target);
          if (!sameFileIdentity(currentParentStat, expectedParentStat) || !sameFileIdentity(currentTargetStat, targetStat) ||
              !currentParentStat.isDirectory() || currentParentStat.isSymbolicLink() || currentTargetStat.isSymbolicLink() || !currentTargetStat.isFile()) {
            throw new GitServiceError("Repository file or parent changed during deletion; retry the operation.", "workspace_changed");
          }
          await fs.unlink(target);
        } catch (error) {
          if (error instanceof GitServiceError) throw error;
          if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            throw new GitServiceError("The requested repository file no longer exists.", "file_not_found");
          }
          throw new GitServiceError("The repository file could not be deleted safely.", "file_delete_failed");
        }
        return { repository: parseRepositoryIdentifier(identifier).identifier, path: safePath, deleted: true as const };
      });
    },

    async repositoryBranches(identifier, signal) {
      await assertSafeGitConfiguration(identifier, signal);
      const result = await git(identifier, ["branch", "--list", "--format=%(refname:short)"], { signal });
      return { repository: parseRepositoryIdentifier(identifier).identifier, branches: result.stdout.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 200) };
    },

    async repositoryLog(identifier, limit = 10, signal) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new GitServiceError("Commit limit must be between 1 and 50.", "invalid_input");
      await assertSafeGitConfiguration(identifier, signal);
      const result = await git(identifier, ["log", "--max-count=" + limit, "--format=%h%x09%s%x09%cs"], { signal });
      const commits = result.stdout.split("\n").filter(Boolean).slice(0, limit).map((line) => {
        const [hash, subject, date] = line.split("\t");
        return { hash: (hash ?? "").slice(0, 40), subject: (subject ?? "").slice(0, 300), date: (date ?? "").slice(0, 20) };
      });
      return { repository: parseRepositoryIdentifier(identifier).identifier, commits };
    },

    async checkoutBranch(identifier, branch, signal) {
      return withRepositoryLock(identifier, async () => {
        const safeBranch = validateGitBranchName(branch);
        await assertSafeGitConfiguration(identifier, signal);
        await git(identifier, ["switch", "--no-recurse-submodules", "--", safeBranch], { signal });
        return { repository: parseRepositoryIdentifier(identifier).identifier, branch: safeBranch };
      });
    },

    async createBranch(identifier, branch, signal) {
      return withRepositoryLock(identifier, async () => {
        const safeBranch = validateGitBranchName(branch);
        await assertSafeGitConfiguration(identifier, signal);
        await git(identifier, ["switch", "--no-recurse-submodules", "--create", safeBranch], { signal });
        return { repository: parseRepositoryIdentifier(identifier).identifier, branch: safeBranch };
      });
    },

    async fetchRepository(identifier, signal) {
      return withRepositoryLock(identifier, async () => {
        await assertSafeGitConfiguration(identifier, signal);
        await assertGitHubOrigin(identifier, signal);
        await git(identifier, ["fetch", "--prune", "--no-tags", "--recurse-submodules=no", "origin", "+refs/heads/*:refs/remotes/origin/*"], { githubAuth: true, timeoutMs: 120_000, signal });
        return { repository: parseRepositoryIdentifier(identifier).identifier, fetched: true };
      });
    },

    async pullRepository(identifier, signal) {
      return withRepositoryLock(identifier, async () => {
        await assertSafeGitConfiguration(identifier, signal);
        await assertGitHubOrigin(identifier, signal);
        const current = await git(identifier, ["branch", "--show-current"], { signal });
        const branch = current.stdout.trim();
        if (!branch || !GIT_BRANCH.test(branch)) throw new GitServiceError("Checkout a local branch before pulling.", "invalid_branch");
        await git(identifier, ["pull", "--ff-only", "--no-rebase", "--no-tags", "--recurse-submodules=no", "origin", branch], { githubAuth: true, timeoutMs: 120_000, signal });
        return { repository: parseRepositoryIdentifier(identifier).identifier, branch };
      });
    },

    async commitChanges(identifier, message, paths, signal) {
      return withRepositoryLock(identifier, async () => {
        if (typeof message !== "string" || !message.trim() || message.length > 500 || message.includes("\u0000")) {
          throw new GitServiceError("Commit message must contain 1 to 500 characters.", "invalid_input");
        }
        if (!Array.isArray(paths) || paths.length < 1 || paths.length > 100) {
          throw new GitServiceError("Select between 1 and 100 repository-relative paths to commit.", "invalid_input");
        }
        const safePaths = paths.map((entry) => validateRepositoryRelativePath(entry));
        if (new Set(safePaths).size !== safePaths.length) {
          throw new GitServiceError("Commit paths must be unique.", "invalid_input");
        }
        if (signal?.aborted) throw new GitServiceError("Operation was cancelled.", "cancelled");
        await assertSafeGitConfiguration(identifier, signal);
        const pathspecs = safePaths.map((entry) => ":(literal)" + entry);
        // commit --only commits selected working-tree paths while preserving
        // unrelated staged changes. A preceding git add would mutate the
        // shared index before commit and leave partial staging if it failed.
        await git(identifier, ["-c", "user.name=Termix GitHub Auth", "-c", "user.email=termix-git-auth@users.noreply.github.com", "commit", "--only", "--no-gpg-sign", "-m", message.trim(), "--", ...pathspecs], { signal });
        const hash = await git(identifier, ["rev-parse", "--short", "HEAD"], { signal });
        return { repository: parseRepositoryIdentifier(identifier).identifier, commit: hash.stdout.trim() };
      });
    },

    async pushChanges(identifier, signal) {
      return withRepositoryLock(identifier, async () => {
        await assertSafeGitConfiguration(identifier, signal);
        const remote = await assertGitHubOrigin(identifier, signal);
        const current = await git(identifier, ["branch", "--show-current"], { signal });
        const branch = current.stdout.trim();
        if (!branch || !GIT_BRANCH.test(branch)) throw new GitServiceError("Checkout a local branch before pushing.", "invalid_branch");
        await git(identifier, ["push", "--porcelain", "--no-follow-tags", "--recurse-submodules=no", "origin", "HEAD:refs/heads/" + branch], { githubAuth: true, timeoutMs: 120_000, signal });
        return { repository: remote, branch };
      });
    },
  };
}
