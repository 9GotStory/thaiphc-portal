import { vi } from "vitest";
import {
  createHttpPortalApiClient,
  type PortalApiClient,
} from "../../../src/api/portal-api-client.ts";
import type { createApp } from "../../../worker/app.ts";
import type { WorkerEnv } from "../../../worker/env.ts";
import { portalRequest } from "./portal-request.ts";

/**
 * Connects the API client that the portal ships to the Worker, with no mock between them.
 * Replaces the global `fetch`, so call `vi.unstubAllGlobals()` after the test.
 */
export function connectRealApiClient(
  app: ReturnType<typeof createApp>,
  env: WorkerEnv,
): PortalApiClient {
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) =>
    app.fetch(portalRequest(new URL(path, "http://127.0.0.1").toString(), init), env),
  );
  return createHttpPortalApiClient();
}
