import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockCtx } from "@termix-ssh/plugin-sdk/testing";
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
        }),
      }),
    );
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
});
