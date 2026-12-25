import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express, { type Router } from "express";
import { createMockCtx, type MockPluginContext } from "@termix-ssh/plugin-sdk/testing";
import { redactFields } from "@termix-ssh/plugin-sdk/operations";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import manifestJson from "../../manifest.json";
import authzJson from "../../authz.json";
import { activate } from "../../src/backend/index.js";
import { parseRepositoryIdentifier, validateGitBranchName, validateRepositoryRelativePath } from "../../src/backend/git-service.js";

const manifest = manifestJson as unknown as PluginManifest;
let mock: MockPluginContext;
let server: http.Server;
let port: number;

beforeEach(async () => {
  vi.stubEnv("GITHUB_TOKEN", "");
  let router: Router | null = null;
  mock = createMockCtx({
    pluginId: manifest.id,
    manifest,
    capabilities: manifest.capabilities,
    router: () => (router = express.Router()),
    permissions: ["gh-auth.use", "gh-auth.manage"],
  });
  await activate(mock.ctx);

  const app = express();
  app.use(express.json());
  app.use((_req, _res, next) => {
    mock.setActor("user-1");
    next();
  });
  app.use((req, res, next) => router!(req, res, next));
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  port = (server.address() as AddressInfo).port;
});

afterEach(async () => {
  if (server?.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
  vi.unstubAllEnvs();
});

async function request(path: string) {
  const response = await fetch("http://127.0.0.1:" + port + path);
  return { status: response.status, body: await response.json() };
}

describe("GitHub Auth routes", () => {
  it("reports missing token without exposing environment values", async () => {
    const result = await request("/status");
    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      configured: false,
      authenticated: false,
      error: "GITHUB_TOKEN is not configured.",
    });
    expect(JSON.stringify(result.body)).not.toContain("GITHUB_TOKEN=");
  });

  it("lists the exact declared operation handlers", () => {
    const declared = manifest.contributes?.operations?.actions?.map((action) => action.id) ?? [];
    expect([...mock.operationHandlers.keys()].sort()).toEqual([...declared].sort());
    expect(declared).toHaveLength(17);
    for (const action of manifest.contributes?.operations?.actions ?? []) {
      expect(action.permission).toBe(action.risk === "read" ? "use" : "manage");
    }
  });

  it("registers the clone operation handler", async () => {
    const handler = mock.operationHandlers.get("gh-auth.clone-repository");
    expect(handler).toBeDefined();
    expect(typeof handler?.run).toBe("function");
  });

  it("requires safe dry-run descriptions for every Git mutation", () => {
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ["gh-auth.checkout-branch", { repository: "octocat/hello-world", branch: "feature/work" }, "Would switch octocat/hello-world to branch feature/work."],
      ["gh-auth.fetch-repository", { repository: "octocat/hello-world" }, "Would fetch updates from the validated GitHub origin for octocat/hello-world."],
      ["gh-auth.pull-repository", { repository: "octocat/hello-world" }, "Would fast-forward the current branch of octocat/hello-world from its GitHub origin."],
      ["gh-auth.commit-changes", { repository: "octocat/hello-world", message: "Update source", paths: "src/index.ts\nREADME.md" }, "Would create a commit in octocat/hello-world for 2 explicitly selected file path(s)."],
      ["gh-auth.push-changes", { repository: "octocat/hello-world" }, "Would push the current branch of octocat/hello-world to its validated GitHub origin."],
    ];
    for (const [id, input, expected] of cases) {
      const action = manifest.contributes?.operations?.actions?.find((item) => item.id === id);
      expect(action?.dryRun).toBe("describe");
      expect(mock.operationHandlers.get(id)?.describe?.(input)).toBe(expected);
    }
    expect(() => mock.operationHandlers.get("gh-auth.commit-changes")?.describe?.({
      repository: "octocat/hello-world",
      message: "Update source",
      paths: "../outside",
    })).toThrow();
  });

  it("executes every mutating operation as a non-mutating dry run", async () => {
    const cases: Array<[string, Record<string, unknown>]> = [
      ["gh-auth.clone-repository", { repository: "octocat/hello-world" }],
      ["gh-auth.write-file", { repository: "octocat/hello-world", path: "src/index.ts", content: "safe content" }],
      ["gh-auth.delete-file", { repository: "octocat/hello-world", path: "src/unused.ts" }],
      ["gh-auth.checkout-branch", { repository: "octocat/hello-world", branch: "feature/work" }],
      ["gh-auth.create-branch", { repository: "octocat/hello-world", branch: "feature/new" }],
      ["gh-auth.fetch-repository", { repository: "octocat/hello-world" }],
      ["gh-auth.pull-repository", { repository: "octocat/hello-world" }],
      ["gh-auth.commit-changes", { repository: "octocat/hello-world", message: "Update source", paths: "src/index.ts\nREADME.md" }],
      ["gh-auth.push-changes", { repository: "octocat/hello-world" }],
    ];
    for (const [id, input] of cases) {
      const handler = mock.operationHandlers.get(id);
      const outcome = await handler?.run?.(input, { dryRun: true, signal: new AbortController().signal } as never);
      expect(outcome).toMatchObject({ changed: false });
    }
  });

  it("declares file deletion as a destructive manage-only assistant operation", () => {
    const action = manifest.contributes?.operations?.actions?.find((item) => item.id === "gh-auth.delete-file");
    expect(action).toMatchObject({
      risk: "destructive",
      permission: "manage",
      dryRun: "describe",
      surfaces: { assistant: true, mcp: false, palette: false, automations: false, mobile: false, cli: false },
    });
    const handler = mock.operationHandlers.get("gh-auth.delete-file");
    expect(typeof handler?.describe).toBe("function");
    expect(handler?.describe?.({ repository: "octocat/hello-world", path: "src/unused.ts" })).toBe(
      "Would permanently delete src/unused.ts from octocat/hello-world.",
    );
  });

  it("redacts assistant file content from operation history inputs", () => {
    const action = manifest.contributes?.operations?.actions?.find((item) => item.id === "gh-auth.write-file");
    expect(action?.inputs?.find((field) => field.key === "content")?.type).toBe("secret");
    expect(redactFields(action?.inputs, {
      repository: "octocat/hello-world",
      path: "src/index.ts",
      content: "source containing a private value",
    })).toMatchObject({ content: "[redacted]" });
  });

  it("denies workspace access when no Termix actor is present", async () => {
    mock.setActor(undefined);
    const result = await request("/repositories");
    expect(result.status).toBe(401);
    expect(result.body).toMatchObject({ code: "actor_required" });
  });

  it("rejects malformed repository inspection paths before invoking operations", async () => {
    const result = await request("/repositories/invalid%20owner/repo/inspect");
    expect(result.status).toBe(400);
    expect(result.body).toMatchObject({ code: "invalid_input" });
  });

  it("declares authorization for the repository inspection route", () => {
    expect(authzJson.routes["GET /plugin-api/gh-auth/repositories/:owner/:name/inspect"]).toMatchObject({
      access: "user",
      permission: "gh-auth.use",
    });
  });
});

describe("repository identifier validation", () => {
  it("accepts a GitHub owner/name identifier", () => {
    expect(parseRepositoryIdentifier("octocat/hello-world")).toEqual({
      owner: "octocat",
      name: "hello-world",
      identifier: "octocat/hello-world",
    });
  });

  it.each(["../secret", "/etc/passwd", "owner/name/extra", "owner/..", "owner name/repo", "https://github.com/owner/repo"])(
    "rejects unsafe repository identifier %s",
    (value) => {
      expect(() => parseRepositoryIdentifier(value)).toThrow();
    },
  );
});

describe("Git branch name validation", () => {
  it("accepts a safe feature branch name", () => {
    expect(validateGitBranchName("feature/new-work")).toBe("feature/new-work");
  });

  it.each(["../outside", "-option", "feature/..", "feature//name", "feature/.hidden", "feature/name.lock", "feature/"])(
    "rejects unsafe branch name %s",
    (value) => {
      expect(() => validateGitBranchName(value)).toThrow();
    },
  );
});

describe("repository file path validation", () => {
  it("accepts a repository-relative source path", () => {
    expect(validateRepositoryRelativePath("src/index.ts")).toBe("src/index.ts");
  });

  it.each(["../secret", "/etc/passwd", ".git/config", "src/../secret", "src\\index.ts", "file:stream", ""])(
    "rejects unsafe file path %s",
    (value) => {
      expect(() => validateRepositoryRelativePath(value)).toThrow();
    },
  );
});
