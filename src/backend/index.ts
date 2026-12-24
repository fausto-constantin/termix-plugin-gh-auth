import type { Router } from "express";
import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import { createGitService } from "./git-service.js";
import { registerOperations } from "./operations.js";
import { registerRoutes } from "./routes.js";

export async function activate(ctx: PluginContext): Promise<void> {
  const service = createGitService(ctx);
  registerRoutes(ctx.http.router<Router>(), ctx, service);
  registerOperations(ctx, service);
}

export async function deactivate(): Promise<void> {
  // ctx.process owns and terminates every child process on deactivation.
}
