import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithApp, type RenderedPluginApp } from "@termix-ssh/plugin-sdk/testing";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import * as plugin from "../../src/frontend/index";
import manifestJson from "../../manifest.json";
import locales from "../../locales/en.json";

const manifest = manifestJson as unknown as PluginManifest;
let rendered: RenderedPluginApp | null = null;

afterEach(async () => {
  await rendered?.deactivate();
  rendered = null;
});

function apiGet(path: string) {
  if (path === "/status") {
    return { data: { configured: true, authenticated: true, login: "octocat" } };
  }
  if (path === "/repositories") {
    return { data: { repositories: [{ repository: "octocat/hello-world", path: "octocat__hello-world" }] } };
  }
  if (path.startsWith("/remote-repositories")) {
    return { data: { repositories: [{ nameWithOwner: "octocat/another-repo", description: "A sample repository", isPrivate: false, url: "https://github.com/octocat/another-repo" }] } };
  }
  if (path === "/repositories/octocat/hello-world/inspect") {
    return { data: {
      repository: "octocat/hello-world",
      status: { status: "## main" },
      diff: { diff: "diff --git a/README.md b/README.md" },
      branches: { branches: ["main", "feature/test"] },
      log: { commits: [{ hash: "abc1234", subject: "Initial commit", date: "2026-12-24" }] },
    } };
  }
  throw new Error("Unexpected API route: " + path);
}

describe(manifest.id + " activate", () => {
  it("registers the GitHub Auth rail item and tab", async () => {
    rendered = await renderWithApp(plugin, { manifest, locales });
    expect(rendered.registered.tabs()).toEqual(["workspace"]);
    expect(rendered.registered.railItems()).toEqual([
      expect.objectContaining({
        id: "workspace",
        permission: "use",
      }),
    ]);
  });

  it("shows authentication state and local/remote repositories", async () => {
    rendered = await renderWithApp(plugin, {
      manifest,
      locales,
      api: { get: vi.fn(async (path: string) => apiGet(path)) } as never,
    });
    rendered.renderTab("workspace", { isVisible: true });
    expect(await screen.findByText("Authenticated as octocat")).toBeTruthy();
    expect(screen.getByText("octocat/hello-world")).toBeTruthy();
    expect(screen.getByText("octocat/another-repo")).toBeTruthy();
  });

  it("loads repository status, branches, history, and diff", async () => {
    const get = vi.fn(async (path: string) => apiGet(path));
    rendered = await renderWithApp(plugin, { manifest, locales, api: { get } as never });
    rendered.renderTab("workspace", { isVisible: true });
    await screen.findByText("octocat/hello-world");
    fireEvent.click(screen.getByText(locales.tab.inspect));
    expect(await screen.findByText(/Repository inspection/)).toBeTruthy();
    expect(screen.getByText("Initial commit")).toBeTruthy();
    expect(screen.getByText("feature/test", { exact: false })).toBeTruthy();
    expect(get).toHaveBeenCalledWith("/repositories/octocat/hello-world/inspect");
  });

  it("hides clone controls from users without manage permission", async () => {
    rendered = await renderWithApp(plugin, {
      manifest,
      locales,
      permissions: ["use"],
      api: { get: vi.fn(async (path: string) => apiGet(path)) } as never,
    });
    rendered.renderTab("workspace", { isVisible: true });
    await screen.findByText("octocat/another-repo");
    expect(await screen.findByText(locales.tab.manageRequired)).toBeTruthy();
    expect(screen.queryByText(locales.tab.clone)).toBeNull();
  });

  it("routes clone requests through the backend API", async () => {
    const post = vi.fn(async () => ({ data: { summary: "Cloned octocat/another-repo into the managed workspace." } }));
    rendered = await renderWithApp(plugin, {
      manifest,
      locales,
      permissions: ["use", "manage"],
      api: {
        get: vi.fn(async (path: string) => apiGet(path)),
        post,
      } as never,
    });
    rendered.renderTab("workspace", { isVisible: true });
    await screen.findByText("octocat/another-repo");
    fireEvent.click(await screen.findByText(locales.tab.clone));
    expect(await screen.findByText("Cloned octocat/another-repo into the managed workspace.")).toBeTruthy();
    expect(post).toHaveBeenCalledWith("/repositories/clone", { repository: "octocat/another-repo" });
  });

  it("shows an error when cloning is rejected", async () => {
    rendered = await renderWithApp(plugin, {
      manifest,
      locales,
      permissions: ["use", "manage"],
      api: {
        get: vi.fn(async (path: string) => apiGet(path)),
        post: vi.fn(async () => { throw new Error("forbidden"); }),
      } as never,
    });
    rendered.renderTab("workspace", { isVisible: true });
    await screen.findByText("octocat/another-repo");
    fireEvent.click(screen.getByText(locales.tab.clone));
    expect(await screen.findByText(locales.tab.cloneError)).toBeTruthy();
  });
});
