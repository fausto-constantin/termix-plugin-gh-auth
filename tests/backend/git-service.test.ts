import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createMockCtx, type MockPluginContext } from "@termix-ssh/plugin-sdk/testing";
import type { PluginProcessHandle, PluginProcessOptions } from "@termix-ssh/plugin-sdk/backend";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import manifestJson from "../../manifest.json";
import { createGitService } from "../../src/backend/git-service.js";

const manifest = manifestJson as unknown as PluginManifest;

function createHandle(stdout: string, stderr = "", code = 0): PluginProcessHandle {
  return {
    pid: 123,
    onStdout: (listener) => { if (stdout) listener(stdout); },
    onStderr: (listener) => { if (stderr) listener(stderr); },
    exited: Promise.resolve({ code, signal: null }),
    kill: vi.fn(),
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GitHub process credential handling", () => {
  it("passes the configured token only to the authenticated child process", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    const processRun = vi.fn(async (_file: string, _args: readonly string[], _options?: PluginProcessOptions) => createHandle("octocat\n"));
    const mock = createMockCtx({
      pluginId: manifest.id,
      manifest,
      capabilities: manifest.capabilities,
      process: { run: processRun },
    });

    const status = await createGitService(mock.ctx).authStatus();

    expect(status).toEqual({ configured: true, authenticated: true, login: "octocat" });
    expect(processRun).toHaveBeenCalledWith(
      "gh",
      ["api", "user", "--jq", ".login"],
      expect.objectContaining({
        env: expect.objectContaining({
          GH_TOKEN: "ghp_test_secret_value",
          GITHUB_TOKEN: "ghp_test_secret_value",
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_CONFIG_SYSTEM: "/dev/null",
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_COUNT: "0",
          GIT_CONFIG_PARAMETERS: "",
          GIT_ATTR_NOSYSTEM: "1",
          GIT_OPTIONAL_LOCKS: "0",
        }),
      }),
    );
  });

  it("builds remote repository links from validated owner/name metadata", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    const payload = [{
      nameWithOwner: "OctoCat/Hello-World",
      description: "A test repository",
      isPrivate: true,
      url: "https://github.com.attacker.example/phishing",
    }];
    const processRun = vi.fn(async () => createHandle(JSON.stringify(payload)));
    const mock = createMockCtx({
      pluginId: manifest.id,
      manifest,
      capabilities: manifest.capabilities,
      process: { run: processRun },
    });

    await expect(createGitService(mock.ctx).listRemoteRepositories()).resolves.toEqual([{
      nameWithOwner: "octocat/hello-world",
      description: "A test repository",
      isPrivate: true,
      url: "https://github.com/octocat/hello-world",
    }]);
  });

  it("redacts the token from child process errors", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    const processRun = vi.fn(async () => createHandle("", "unexpected process response ghp_test_secret_value", 1));
    const mock = createMockCtx({
      pluginId: manifest.id,
      manifest,
      capabilities: manifest.capabilities,
      process: { run: processRun },
    });

    const status = await createGitService(mock.ctx).authStatus();

    expect(status.authenticated).toBe(false);
    expect(status.error).not.toContain("ghp_test_secret_value");
    expect(status.error).toContain("[redacted]");
  });

  it("reports a missing GitHub CLI binary without exposing process details", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    const processRun = vi.fn(async () => {
      throw Object.assign(new Error("spawn gh ENOENT at /private/runtime/path"), { code: "ENOENT" });
    });
    const mock = createMockCtx({
      pluginId: manifest.id,
      manifest,
      capabilities: manifest.capabilities,
      process: { run: processRun },
    });

    const result = await createGitService(mock.ctx).authStatus();

    expect(result).toMatchObject({ configured: true, authenticated: false });
    expect(result.error).toContain("gh is not installed");
    expect(result.error).not.toContain("/private/runtime/path");
    expect(result.error).not.toContain("ghp_test_secret_value");
  });

  it("maps insufficient GitHub token permissions to a safe authentication error", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    const processRun = vi.fn(async () => createHandle("", "HTTP 403: Resource not accessible by integration", 1));
    const mock = createMockCtx({
      pluginId: manifest.id,
      manifest,
      capabilities: manifest.capabilities,
      process: { run: processRun },
    });

    const result = await createGitService(mock.ctx).authStatus();

    expect(result.authenticated).toBe(false);
    expect(result.error).toContain("token lacks the required repository permissions");
    expect(result.error).not.toContain("Resource not accessible");
    expect(result.error).not.toContain("ghp_test_secret_value");
  });

  it("caps concurrent child processes at four", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const processRun = vi.fn(async () => {
      await gate;
      return createHandle("octocat\n");
    });
    const mock = createMockCtx({
      pluginId: manifest.id,
      manifest,
      capabilities: manifest.capabilities,
      process: { run: processRun },
    });

    const service = createGitService(mock.ctx);
    const pending = Array.from({ length: 5 }, () => service.authStatus());
    await Promise.resolve();
    expect(processRun).toHaveBeenCalledTimes(4);
    release();
    const results = await Promise.all(pending);
    expect(results.filter((result) => result.error === "The plugin is at its concurrent process limit; retry shortly.")).toHaveLength(1);
    expect(results.filter((result) => result.authenticated)).toHaveLength(4);
  });

  it("kills an active child process and reports cancellation when the operation signal aborts", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    let finish!: (value: { code: number | null; signal: string | null }) => void;
    const exited = new Promise<{ code: number | null; signal: string | null }>((resolve) => { finish = resolve; });
    const kill = vi.fn();
    const handle: PluginProcessHandle = {
      pid: 456,
      onStdout: () => {},
      onStderr: () => {},
      exited,
      kill,
    };
    const processRun = vi.fn(async () => handle);
    const mock = createMockCtx({
      pluginId: manifest.id,
      manifest,
      capabilities: manifest.capabilities,
      process: { run: processRun },
    });
    const controller = new AbortController();
    const pending = createGitService(mock.ctx).authStatus(controller.signal);
    await Promise.resolve();
    await Promise.resolve();
    controller.abort();
    expect(kill).toHaveBeenCalledWith("SIGTERM");
    finish({ code: null, signal: "SIGTERM" });
    await expect(pending).rejects.toMatchObject({ code: "cancelled" });
  });

  it("escalates cancellation to SIGKILL when a child ignores SIGTERM", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    vi.useFakeTimers();
    try {
      let finish!: (value: { code: number | null; signal: string | null }) => void;
      const exited = new Promise<{ code: number | null; signal: string | null }>((resolve) => { finish = resolve; });
      const kill = vi.fn();
      const handle: PluginProcessHandle = {
        pid: 457,
        onStdout: () => {},
        onStderr: () => {},
        exited,
        kill,
      };
      const processRun = vi.fn(async () => handle);
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        process: { run: processRun },
      });
      const controller = new AbortController();
      const pending = createGitService(mock.ctx).authStatus(controller.signal);
      await Promise.resolve();
      await Promise.resolve();
      controller.abort();
      expect(kill).toHaveBeenNthCalledWith(1, "SIGTERM");
      await vi.advanceTimersByTimeAsync(2_000);
      expect(kill).toHaveBeenNthCalledWith(2, "SIGKILL");
      finish({ code: null, signal: "SIGKILL" });
      await expect(pending).rejects.toMatchObject({ code: "cancelled" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("kills a child process at the operation timeout and reports a timeout", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    vi.useFakeTimers();
    try {
      let finish!: (value: { code: number | null; signal: string | null }) => void;
      const exited = new Promise<{ code: number | null; signal: string | null }>((resolve) => { finish = resolve; });
      const kill = vi.fn();
      const handle: PluginProcessHandle = {
        pid: 789,
        onStdout: () => {},
        onStderr: () => {},
        exited,
        kill,
      };
      const processRun = vi.fn(async () => handle);
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        process: { run: processRun },
      });
      const pending = createGitService(mock.ctx).authStatus();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(kill).toHaveBeenCalledWith("SIGKILL");
      finish({ code: null, signal: "SIGKILL" });
      const result = await pending;
      expect(result.authenticated).toBe(false);
      expect(result.error).toContain("time limit");
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects child process output beyond the configured byte limit", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    const processRun = vi.fn(async () => createHandle("x".repeat(300 * 1024)));
    const mock = createMockCtx({
      pluginId: manifest.id,
      manifest,
      capabilities: manifest.capabilities,
      process: { run: processRun },
    });

    const result = await createGitService(mock.ctx).authStatus();
    expect(result.authenticated).toBe(false);
    expect(result.error).toContain("output exceeded");
  });
});


describe("selected-path commits", () => {
  it("commits only the explicitly selected paths without a preliminary index mutation", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-commit-"));
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        if (args.includes("config")) return createHandle("");
        if (args.includes("rev-parse") && args.includes("--show-toplevel")) {
          const cwdIndex = args.indexOf("-C");
          const cwd = String(args[cwdIndex + 1]);
          return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
        }
        if (args.includes("commit")) return createHandle("");
        if (args.includes("--short")) return createHandle("abc123\n");
        throw new Error("Unexpected Git command: " + args.join(" "));
      });
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      await fs.mkdir(path.join(root, actorDir, "octocat__hello-world", ".git"), { recursive: true });

      await expect(service.commitChanges("octocat/hello-world", "selected files", ["src/index.ts", "README.md"])).resolves.toEqual({
        repository: "octocat/hello-world",
        commit: "abc123",
      });
      const commands = processRun.mock.calls.map(([, args]) => [...args]);
      expect(commands.some((args) => args[0] === "add")).toBe(false);
      const commit = commands.find((args) => args.includes("commit"));
      expect(commit).toEqual(expect.arrayContaining(["--only", ":(literal)src/index.ts", ":(literal)README.md"]));
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("rejects duplicate commit paths before invoking Git", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-commit-duplicates-"));
    try {
      const processRun = vi.fn(async () => createHandle(""));
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await expect(service.commitChanges("octocat/hello-world", "duplicate", ["README.md", "README.md"])).rejects.toMatchObject({ code: "invalid_input" });
      expect(processRun).not.toHaveBeenCalled();
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });
});

describe("working-tree file operations", () => {
  it("reads current files and atomically writes text files inside the actor workspace", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-files-"));
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        const cwdIndex = args.indexOf("-C");
        const cwd = String(args[cwdIndex + 1]);
        return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
      });
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const repositoryPath = path.join(root, actorDir, "octocat__hello-world");
      await fs.mkdir(path.join(repositoryPath, ".git"), { recursive: true });
      await fs.mkdir(path.join(repositoryPath, "src"), { recursive: true });

      const initial = await service.writeFile("octocat/hello-world", "src/index.ts", "export const answer = 42;\n");
      expect(initial.bytes).toBe(Buffer.byteLength("export const answer = 42;\n"));
      const read = await service.readFile("octocat/hello-world", "src/index.ts");
      expect(read.content).toBe("export const answer = 42;\n");
      await fs.chmod(path.join(repositoryPath, "src/index.ts"), 0o755);
      await service.writeFile("octocat/hello-world", "src/index.ts", "export const answer = 43;\n");
      expect((await service.readFile("octocat/hello-world", "src/index.ts")).content).toBe("export const answer = 43;\n");
      expect((await fs.stat(path.join(repositoryPath, "src/index.ts"))).mode & 0o777).toBe(0o644);

      const outsideFile = path.join(dataDir, "outside.txt");
      const outsideDirectory = path.join(dataDir, "outside-directory");
      await fs.writeFile(outsideFile, "outside");
      await fs.mkdir(outsideDirectory);
      await fs.writeFile(path.join(outsideDirectory, "outside.txt"), "outside");
      await fs.symlink(outsideFile, path.join(repositoryPath, "linked.txt"));
      await fs.symlink(outsideDirectory, path.join(repositoryPath, "linked-directory"));
      await expect(service.readFile("octocat/hello-world", "linked.txt")).rejects.toMatchObject({ code: "workspace_violation" });
      await expect(service.writeFile("octocat/hello-world", "linked.txt", "overwrite")).rejects.toMatchObject({ code: "workspace_violation" });
      await expect(service.readFile("octocat/hello-world", "linked-directory/outside.txt")).rejects.toMatchObject({ code: "workspace_violation" });
      await expect(service.writeFile("octocat/hello-world", "linked-directory/new.txt", "outside")).rejects.toMatchObject({ code: "workspace_violation" });
      await expect(service.writeFile("octocat/hello-world", "src/huge.ts", "x".repeat(1024 * 1024 + 1))).rejects.toMatchObject({ code: "file_too_large" });
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });
  it.each(["read", "write", "delete"] as const)("rejects a target-file replacement during %s", async (operation) => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-file-race-"));
    let lstatSpy: ReturnType<typeof vi.spyOn> | undefined;
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        const cwdIndex = args.indexOf("-C");
        const cwd = String(args[cwdIndex + 1]);
        return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
      });
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const repositoryPath = path.join(root, actorDir, "octocat__hello-world");
      await fs.mkdir(path.join(repositoryPath, ".git"), { recursive: true });
      await fs.mkdir(path.join(repositoryPath, "src"), { recursive: true });
      const target = path.join(repositoryPath, "src", "race.txt");
      const displaced = path.join(repositoryPath, "src", "race.original.txt");
      await fs.writeFile(target, "original");
      const originalLstat = fs.lstat.bind(fs);
      let replaced = false;
      lstatSpy = vi.spyOn(fs, "lstat").mockImplementation(async (filePath) => {
        const stat = await originalLstat(filePath);
        if (!replaced && path.resolve(String(filePath)) === target) {
          replaced = true;
          await fs.rename(target, displaced);
          await fs.writeFile(target, "replacement");
        }
        return stat;
      });

      if (operation === "read") {
        await expect(service.readFile("octocat/hello-world", "src/race.txt")).rejects.toMatchObject({ code: "workspace_changed" });
      } else if (operation === "write") {
        await expect(service.writeFile("octocat/hello-world", "src/race.txt", "assistant update")).rejects.toMatchObject({ code: "workspace_changed" });
      } else {
        await expect(service.deleteFile("octocat/hello-world", "src/race.txt")).rejects.toMatchObject({ code: "workspace_changed" });
      }

      expect(replaced).toBe(true);
      lstatSpy.mockRestore();
      lstatSpy = undefined;
      await expect(fs.readFile(target, "utf8")).resolves.toBe("replacement");
      await expect(fs.readFile(displaced, "utf8")).resolves.toBe("original");
    } finally {
      lstatSpy?.mockRestore();
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it.each(["read", "write", "delete"] as const)("rejects a parent-directory replacement during %s", async (operation) => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-parent-race-"));
    let lstatSpy: ReturnType<typeof vi.spyOn> | undefined;
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        const cwdIndex = args.indexOf("-C");
        const cwd = String(args[cwdIndex + 1]);
        return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
      });
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const repositoryPath = path.join(root, actorDir, "octocat__hello-world");
      await fs.mkdir(path.join(repositoryPath, ".git"), { recursive: true });
      const parent = path.join(repositoryPath, "src");
      const displacedParent = path.join(repositoryPath, "src.original");
      await fs.mkdir(parent);
      const target = path.join(parent, "race.txt");
      await fs.writeFile(target, "original");
      const originalLstat = fs.lstat.bind(fs);
      let parentChecks = 0;
      let replaced = false;
      lstatSpy = vi.spyOn(fs, "lstat").mockImplementation(async (filePath) => {
        const stat = await originalLstat(filePath);
        if (!replaced && path.resolve(String(filePath)) === parent && ++parentChecks === 2) {
          replaced = true;
          await fs.rename(parent, displacedParent);
          await fs.mkdir(parent);
          await fs.writeFile(target, "replacement");
        }
        return stat;
      });

      if (operation === "read") {
        await expect(service.readFile("octocat/hello-world", "src/race.txt")).rejects.toMatchObject({ code: "workspace_changed" });
      } else if (operation === "write") {
        await expect(service.writeFile("octocat/hello-world", "src/race.txt", "assistant update")).rejects.toMatchObject({ code: "workspace_changed" });
      } else {
        await expect(service.deleteFile("octocat/hello-world", "src/race.txt")).rejects.toMatchObject({ code: "workspace_changed" });
      }

      expect(replaced).toBe(true);
      lstatSpy.mockRestore();
      lstatSpy = undefined;
      await expect(fs.readFile(target, "utf8")).resolves.toBe("replacement");
      await expect(fs.readFile(path.join(displacedParent, "race.txt"), "utf8")).resolves.toBe("original");
    } finally {
      lstatSpy?.mockRestore();
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });


});

describe("per-user repository workspace isolation", () => {
  it("keeps each Termix actor in a separate managed workspace", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-workspace-"));
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        const cwdIndex = args.indexOf("-C");
        const cwd = String(args[cwdIndex + 1]);
        return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
      });
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);

      const alice = await service.listLocalRepositories();
      expect(alice).toEqual([]);
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const aliceKey = (await fs.readdir(root))[0];
      const aliceRepository = path.join(root, aliceKey, "octocat__hello-world");
      await fs.mkdir(path.join(aliceRepository, ".git"), { recursive: true });

      mock.setActor("bob");
      const bob = await service.listLocalRepositories();
      expect(bob).toEqual([]);

      mock.setActor("alice");
      const aliceAgain = await service.listLocalRepositories();
      expect(aliceAgain).toEqual([{ repository: "octocat/hello-world", path: "octocat__hello-world" }]);

      const entries = await fs.readdir(root);
      expect(entries).toHaveLength(2);
      expect(entries[0]).not.toBe(entries[1]);
      expect(entries.every((entry) => /^[a-f0-9]{32}$/.test(entry))).toBe(true);
      for (const entry of entries) {
        const stat = await fs.stat(path.join(root, entry));
        expect(stat.isDirectory()).toBe(true);
        expect(stat.mode & 0o777).toBe(0o700);
      }
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("does not overwrite or remove a pre-existing repository destination", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-clone-existing-"));
    try {
      const processRun = vi.fn(async () => createHandle("", "", 0));
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const destination = path.join(root, actorDir, "octocat__hello-world");
      await fs.mkdir(destination);
      await fs.writeFile(path.join(destination, "keep.txt"), "preserve me");

      await expect(service.cloneRepository("octocat/hello-world")).rejects.toMatchObject({ code: "repository_exists" });
      expect(processRun).not.toHaveBeenCalled();
      await expect(fs.readFile(path.join(destination, "keep.txt"), "utf8")).resolves.toBe("preserve me");
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("preserves a clone destination replaced while Git is running", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-clone-replaced-"));
    try {
      let replacementPath = "";
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        const destination = String(args[args.length - 1]);
        replacementPath = destination;
        await fs.rename(destination, destination + ".reserved");
        await fs.mkdir(destination);
        await fs.writeFile(path.join(destination, "keep.txt"), "replacement data");
        return createHandle("", "simulated clone failure", 1);
      });
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await expect(service.cloneRepository("octocat/hello-world")).rejects.toMatchObject({ code: "process_failed" });
      await expect(fs.readFile(path.join(replacementPath, "keep.txt"), "utf8")).resolves.toBe("replacement data");
      const displaced = await fs.stat(replacementPath + ".reserved");
      expect(displaced.isDirectory()).toBe(true);
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("validates Git metadata before reporting a successful clone", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-clone-success-"));
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        if (args.includes("clone")) {
          const destination = String(args[args.length - 1]);
          await fs.mkdir(path.join(destination, ".git"), { recursive: true });
          return createHandle("");
        }
        if (args.includes("rev-parse")) {
          const cwdIndex = args.indexOf("-C");
          const cwd = String(args[cwdIndex + 1]);
          return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
        }
        throw new Error("Unexpected Git command: " + args.join(" "));
      });
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await expect(service.cloneRepository("octocat/hello-world")).resolves.toEqual({
        repository: "octocat/hello-world",
        path: "octocat__hello-world",
      });
      expect(processRun.mock.calls.some(([, args]) => args.includes("rev-parse"))).toBe(true);
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("removes an incomplete clone destination after a failed clone", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-clone-cleanup-"));
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        const destination = String(args[args.length - 1]);
        await fs.mkdir(destination, { recursive: true });
        await fs.writeFile(path.join(destination, "partial.txt"), "partial clone");
        return createHandle("", "simulated clone failure", 1);
      });
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await expect(service.cloneRepository("octocat/hello-world")).rejects.toMatchObject({ code: "process_failed" });
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      await expect(fs.lstat(path.join(root, actorDir, "octocat__hello-world"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("deletes only regular files inside the actor workspace", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-delete-"));
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        const cwdIndex = args.indexOf("-C");
        const cwd = String(args[cwdIndex + 1]);
        return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
      });
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const repositoryPath = path.join(root, actorDir, "octocat__hello-world");
      await fs.mkdir(path.join(repositoryPath, ".git"), { recursive: true });
      await fs.mkdir(path.join(repositoryPath, "src"), { recursive: true });
      await fs.writeFile(path.join(repositoryPath, "src", "remove.ts"), "remove me");
      const outside = path.join(dataDir, "outside.txt");
      await fs.writeFile(outside, "keep me");
      await fs.symlink(outside, path.join(repositoryPath, "linked.txt"));

      await expect(service.deleteFile("octocat/hello-world", "src/remove.ts")).resolves.toMatchObject({
        repository: "octocat/hello-world",
        path: "src/remove.ts",
        deleted: true,
      });
      await expect(fs.lstat(path.join(repositoryPath, "src", "remove.ts"))).rejects.toMatchObject({ code: "ENOENT" });
      await expect(service.deleteFile("octocat/hello-world", "linked.txt")).rejects.toMatchObject({ code: "workspace_violation" });
      await expect(service.deleteFile("octocat/hello-world", "src")).rejects.toMatchObject({ code: "workspace_violation" });
      await expect(service.deleteFile("octocat/hello-world", "missing/file.ts")).rejects.toMatchObject({ code: "file_not_found" });
      await expect(service.deleteFile("octocat/hello-world", "src/missing.ts")).rejects.toMatchObject({ code: "file_not_found" });
      await expect(fs.readFile(outside, "utf8")).resolves.toBe("keep me");
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("creates and switches to a validated local branch", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-branch-"));
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        if (args.includes("config")) return createHandle("");
        if (args.includes("--create")) return createHandle("");
        const cwdIndex = args.indexOf("-C");
        const cwd = String(args[cwdIndex + 1]);
        return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
      });
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      await fs.mkdir(path.join(root, actorDir, "octocat__hello-world", ".git"), { recursive: true });

      await expect(service.createBranch("octocat/hello-world", "feature/new-work")).resolves.toEqual({
        repository: "octocat/hello-world",
        branch: "feature/new-work",
      });
      expect(processRun).toHaveBeenCalledWith("git", expect.arrayContaining(["--create", "feature/new-work"]), expect.anything());
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("rejects repository-local transport overrides before fetching", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-config-"));
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        if (args.includes("config")) return createHandle("http.proxy\nurl.https://github.com/.insteadof\ninclude.path\ncredential.helper\ndiff.external\ndiff.review.textconv\nmerge.custom.driver\ncore.excludesfile\ncore.gitproxy\n");
        if (args.includes("remote")) return createHandle("https://github.com/octocat/hello-world.git\n");
        const cwdIndex = args.indexOf("-C");
        const cwd = String(args[cwdIndex + 1]);
        return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
      });
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      await fs.mkdir(path.join(root, actorDir, "octocat__hello-world", ".git"), { recursive: true });

      await expect(service.fetchRepository("octocat/hello-world")).rejects.toMatchObject({ code: "repository_config_not_allowed" });
      expect(processRun).toHaveBeenCalledWith("git", expect.arrayContaining(["--no-includes", "--name-only"]), expect.anything());
      await expect(service.pullRepository("octocat/hello-world")).rejects.toMatchObject({ code: "repository_config_not_allowed" });
      await expect(service.pushChanges("octocat/hello-world")).rejects.toMatchObject({ code: "repository_config_not_allowed" });
      expect(processRun.mock.calls.some(([, args]) => args.includes("remote") || args.includes("fetch") || args.includes("pull") || args.includes("push"))).toBe(false);
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it.each([
    "https://github.com:443/octocat/hello-world.git",
    "https://github.com/octocat/hello-world/",
    "https://github.com/octocat/../hello-world.git",
    "https://github.com/octocat\\hello-world.git",
    "https://github.com/octocat%2Fhello-world.git",
  ])("rejects non-canonical GitHub origin URLs: %s", async (remoteUrl) => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-remote-"));
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        if (args.includes("config")) return createHandle("");
        if (args.includes("remote")) return createHandle(remoteUrl + "\n");
        const cwdIndex = args.indexOf("-C");
        const cwd = String(args[cwdIndex + 1]);
        return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
      });
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      await fs.mkdir(path.join(root, actorDir, "octocat__hello-world", ".git"), { recursive: true });

      await expect(service.fetchRepository("octocat/hello-world")).rejects.toMatchObject({ code: "remote_not_allowed" });
      expect(processRun).not.toHaveBeenCalledWith("git", expect.arrayContaining(["fetch"]), expect.anything());
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("accepts a canonical GitHub origin and propagates cancellation through origin checks", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_test_secret_value");
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-valid-remote-"));
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[], _options?: PluginProcessOptions) => {
        if (args.includes("config")) return createHandle("");
        if (args.includes("remote")) return createHandle("https://github.com/octocat/hello-world.git\\n");
        if (args.includes("fetch")) return createHandle("");
        const cwdIndex = args.indexOf("-C");
        const cwd = String(args[cwdIndex + 1]);
        return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
      });
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      await fs.mkdir(path.join(root, actorDir, "octocat__hello-world", ".git"), { recursive: true });
      const controller = new AbortController();

      await expect(service.fetchRepository("octocat/hello-world", controller.signal)).resolves.toEqual({
        repository: "octocat/hello-world",
        fetched: true,
      });
      expect(processRun).toHaveBeenCalledWith(
        "git",
        expect.arrayContaining(["remote", "get-url"]),
        expect.objectContaining({ signal: controller.signal }),
      );
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("rejects Git metadata that redirects the worktree outside the actor workspace", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-redirect-"));
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-outside-"));
    try {
      const processRun = vi.fn(async () => createHandle(outside + "\n" + path.join(outside, ".git") + "\n" + path.join(outside, ".git") + "\n"));
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      await fs.mkdir(path.join(root, actorDir, "octocat__hello-world", ".git"), { recursive: true });

      await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({ code: "workspace_violation" });
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
      await fs.rm(outside, { recursive: true, force: true });
    }
  });

  it("rejects Git common-directory redirection outside the actor workspace", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-common-dir-"));
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-common-outside-"));
    try {
      await fs.mkdir(path.join(outside, ".git"), { recursive: true });
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        const cwdIndex = args.indexOf("-C");
        const cwd = String(args[cwdIndex + 1]);
        return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(outside, ".git") + "\n");
      });
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      await fs.mkdir(path.join(root, actorDir, "octocat__hello-world", ".git"), { recursive: true });

      await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({ code: "workspace_violation" });
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
      await fs.rm(outside, { recursive: true, force: true });
    }
  });

  it.each(["objects", "refs", "config", "HEAD", "index"])("rejects symlinked Git metadata entry %s", async (entry) => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-metadata-link-"));
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-metadata-outside-"));
    try {
      const processRun = vi.fn(async () => createHandle(""));
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const gitDir = path.join(root, actorDir, "octocat__hello-world", ".git");
      await fs.mkdir(gitDir, { recursive: true });
      const outsideEntry = path.join(outside, entry);
      const directoryEntry = entry === "objects" || entry === "refs";
      if (directoryEntry) await fs.mkdir(outsideEntry);
      else await fs.writeFile(outsideEntry, "external metadata");
      await fs.symlink(outsideEntry, path.join(gitDir, entry), directoryEntry ? "dir" : "file");

      await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({ code: "workspace_violation" });
      expect(processRun).not.toHaveBeenCalled();
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
      await fs.rm(outside, { recursive: true, force: true });
    }
  });

  it.each(["refs/heads/linked", "objects/aa/linked", "logs/refs/heads/linked", "info/exclude", "shallow", "hooks/pre-commit"])(
    "rejects Git metadata symlink %s before invoking Git",
    async (relativeEntry) => {
      const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-nested-metadata-"));
      const outside = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-nested-outside-"));
      try {
        const processRun = vi.fn(async () => createHandle(""));
        const mock = createMockCtx({
          pluginId: manifest.id,
          manifest,
          capabilities: manifest.capabilities,
          actor: "alice",
          dataDir,
          process: { run: processRun },
        });
        const service = createGitService(mock.ctx);
        await service.listLocalRepositories();
        const root = await fs.realpath(path.join(dataDir, "repositories"));
        const actorDir = (await fs.readdir(root))[0];
        const gitDir = path.join(root, actorDir, "octocat__hello-world", ".git");
        const linkPath = path.join(gitDir, relativeEntry);
        await fs.mkdir(path.dirname(linkPath), { recursive: true });
        const outsideTarget = path.join(outside, "target");
        await fs.mkdir(outsideTarget);
        await fs.symlink(outsideTarget, linkPath, "dir");

        await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({
          code: "workspace_violation",
        });
        expect(processRun).not.toHaveBeenCalled();
      } finally {
        await fs.rm(dataDir, { recursive: true, force: true });
        await fs.rm(outside, { recursive: true, force: true });
      }
    },
  );

  it("fails closed when a Git metadata directory exceeds the entry-count bound", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-metadata-count-"));
    try {
      const processRun = vi.fn(async () => createHandle(""));
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const gitDir = path.join(root, actorDir, "octocat__hello-world", ".git");
      await fs.mkdir(gitDir, { recursive: true });
      const oversizedListing = Array.from({ length: 100_001 }, (_, index) => ({
        name: `entry-${index}`,
        isDirectory: () => false,
        isFile: () => true,
        isSymbolicLink: () => false,
      })) as unknown as import("node:fs").Dirent[];
      const readdir = vi.spyOn(fs, "readdir").mockResolvedValueOnce(oversizedListing);

      try {
        await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({
          code: "workspace_violation",
          message: "Git metadata exceeds the supported inspection limit.",
        });
        expect(readdir).toHaveBeenCalledWith(gitDir, { withFileTypes: true });
        expect(processRun).not.toHaveBeenCalled();
      } finally {
        readdir.mockRestore();
      }
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("fails closed when Git metadata nesting exceeds the traversal bound", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-metadata-depth-"));
    try {
      const processRun = vi.fn(async () => createHandle(""));
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const gitDir = path.join(root, actorDir, "octocat__hello-world", ".git");
      const nestedDirectory = path.join(gitDir, "refs", ...Array.from({ length: 17 }, (_, index) => "level" + index));
      await fs.mkdir(nestedDirectory, { recursive: true });
      await fs.writeFile(path.join(nestedDirectory, "entry"), "ref");
      await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({
        code: "workspace_violation",
        message: "Git metadata nesting exceeds the supported safety limit.",
      });
      expect(processRun).not.toHaveBeenCalled();
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("rejects hard-linked Git metadata files before Git can modify an external inode", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-hardlink-metadata-"));
    try {
      const processRun = vi.fn(async () => createHandle(""));
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const gitDir = path.join(root, actorDir, "octocat__hello-world", ".git");
      await fs.mkdir(path.join(gitDir, "logs"), { recursive: true });
      const externalLog = path.join(dataDir, "external-reflog.txt");
      await fs.writeFile(externalLog, "external data must remain unchanged\\n");
      await fs.link(externalLog, path.join(gitDir, "logs", "HEAD"));

      await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({
        code: "workspace_violation",
      });
      expect(processRun).not.toHaveBeenCalled();
      await expect(fs.readFile(externalLog, "utf8")).resolves.toBe("external data must remain unchanged\\n");
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("rejects Git object alternate files inside a managed repository", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-alternates-"));
    try {
      const processRun = vi.fn(async (_file: string, args: readonly string[]) => {
        const cwdIndex = args.indexOf("-C");
        const cwd = String(args[cwdIndex + 1]);
        return createHandle(cwd + "\n" + path.join(cwd, ".git") + "\n" + path.join(cwd, ".git") + "\n");
      });
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const gitDir = path.join(root, actorDir, "octocat__hello-world", ".git");
      await fs.mkdir(path.join(gitDir, "objects", "info"), { recursive: true });
      await fs.writeFile(path.join(gitDir, "objects", "info", "alternates"), "/outside/object-store\\n");

      await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({ code: "workspace_violation" });
      expect(processRun).not.toHaveBeenCalled();
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("rejects Git common-directory redirectors before invoking Git", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-commondir-"));
    try {
      const processRun = vi.fn(async () => createHandle(""));
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const gitDir = path.join(root, actorDir, "octocat__hello-world", ".git");
      await fs.writeFile(path.join(gitDir, "commondir"), "/outside/common-git-dir\\n");

      await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({
        code: "workspace_violation",
        message: "Git metadata redirection files are not supported.",
      });
      expect(processRun).not.toHaveBeenCalled();
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("rejects linked-worktree administrative metadata before invoking Git", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-worktrees-"));
    try {
      const processRun = vi.fn(async () => createHandle(""));
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const root = await fs.realpath(path.join(dataDir, "repositories"));
      const actorDir = (await fs.readdir(root))[0];
      const gitDir = path.join(root, actorDir, "octocat__hello-world", ".git");
      await fs.mkdir(path.join(gitDir, "worktrees", "external-worktree"), { recursive: true });
      await fs.writeFile(path.join(gitDir, "worktrees", "external-worktree", "gitdir"), "/outside/worktree/.git\\n");

      await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({
        code: "workspace_violation",
        message: "Git linked-worktree administrative metadata is not supported.",
      });
      expect(processRun).not.toHaveBeenCalled();
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("normalizes metadata disappearance separately from inspection failures", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-metadata-errors-"));
    try {
      const processRun = vi.fn(async () => createHandle(""));
      const mock = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        actor: "alice",
        dataDir,
        process: { run: processRun },
      });
      const service = createGitService(mock.ctx);
      await service.listLocalRepositories();
      const readdir = vi.spyOn(fs, "readdir")
        .mockRejectedValueOnce(Object.assign(new Error("metadata disappeared"), { code: "ENOENT" }))
        .mockRejectedValueOnce(Object.assign(new Error("metadata access denied"), { code: "EACCES" }));

      try {
        await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({
          code: "workspace_changed",
          message: "Git metadata changed during inspection.",
        });
        await expect(service.repositoryStatus("octocat/hello-world")).rejects.toMatchObject({
          code: "workspace_violation",
          message: "Git metadata could not be inspected safely.",
        });
        expect(processRun).not.toHaveBeenCalled();
      } finally {
        readdir.mockRestore();
      }
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });

  it("refuses workspace access without a Termix actor", async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "termix-gh-auth-anon-"));
    try {
      const mock: MockPluginContext = createMockCtx({
        pluginId: manifest.id,
        manifest,
        capabilities: manifest.capabilities,
        dataDir,
      });
      await expect(createGitService(mock.ctx).listLocalRepositories()).rejects.toMatchObject({ code: "actor_required" });
      await expect(fs.stat(path.join(dataDir, "repositories"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await fs.rm(dataDir, { recursive: true, force: true });
    }
  });
});
