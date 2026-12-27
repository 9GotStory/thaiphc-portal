import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../worker/app.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const PORTAL = "http://127.0.0.1";
const OSM_ID = "osm-origin-01";
const NOTE = { followUpStatus: "NOTIFIED_FACILITY", noteText: "แจ้ง รพ.สต. แล้ว" };

interface ApiCall {
  method: string;
  path: string;
  body?: unknown;
}

const API_CALLS: ApiCall[] = [
  { method: "GET", path: "/api/me" },
  { method: "HEAD", path: "/api/me" },
  { method: "OPTIONS", path: "/api/me" },
  { method: "GET", path: "/api/dashboard/summary" },
  { method: "GET", path: "/api/volunteers" },
  { method: "GET", path: `/api/volunteers/${OSM_ID}` },
  { method: "POST", path: `/api/volunteers/${OSM_ID}/reveal` },
  { method: "POST", path: `/api/volunteers/${OSM_ID}/notes`, body: NOTE },
  { method: "PATCH", path: `/api/volunteers/${OSM_ID}/notes/1`, body: { noteText: "แก้ไข" } },
  { method: "GET", path: "/api/export/volunteers?mode=safe" },
  { method: "POST", path: "/api/export/volunteers?mode=safe" },
  { method: "POST", path: "/api/export/volunteers?mode=full" },
  { method: "GET", path: "/api/sync/runs" },
  { method: "GET", path: "/api/sync/active" },
  { method: "POST", path: "/api/sync/plan", body: { mode: "FULL_REFRESH" } },
  { method: "POST", path: "/api/sync/run-1/step" },
  { method: "POST", path: "/api/sync/run-1/pause" },
  { method: "GET", path: "/api/sync/run-1/failures" },
  { method: "POST", path: "/api/sync/run-1/retry-failed" },
  { method: "POST", path: "/api/gate0/probe" },
];

function toInit(call: ApiCall): RequestInit {
  return call.body === undefined
    ? { method: call.method }
    : {
        method: call.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(call.body),
      };
}

describe("Seam 1 — requests from other websites", () => {
  let d1: LocalD1Harness;
  let env: WorkerEnv;
  let upstreamCalls: number;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    d1 = await createLocalD1Harness();
    env = {
      DB: d1.db,
      APP_ENV: "local",
      GATE0_PROBE_ENABLED: "true",
      LOCAL_DEV_AUTH_ENABLED: "true",
      LOCAL_DEV_OPERATOR_EMAIL: "officer.song@moph.go.th",
      THAIPHC_USERNAME: "synthetic-user",
      THAIPHC_PASSWORD: "synthetic-password",
      THAIPHC_CLIENT_ID: "synthetic-client",
      SYNC_SESSION_ENC_KEY: Buffer.alloc(32, 7).toString("base64"),
    };
    upstreamCalls = 0;
    app = createApp({
      thaiPhcFetch: async () => {
        upstreamCalls += 1;
        return Response.json({}, { status: 503 });
      },
    });
    await d1.db
      .prepare(
        `INSERT INTO osm_profiles (
           osm_id, osm_code, citizen_id, first_name, last_name, full_name,
           subdistrict_id, village_no, health_service_id, presence_status
         ) VALUES (?, '0054060101', '1540600000011', 'ทดสอบ', 'ระบบ', 'ทดสอบ ระบบ',
           '540601', '01', 'GA0006419', 'ACTIVE')`,
      )
      .bind(OSM_ID)
      .run();
  });

  afterEach(async () => {
    await d1.dispose();
  });

  async function countWrites(): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const table of ["audit_logs", "tracking_notes", "sync_runs"]) {
      const row = await d1.db
        .prepare(`SELECT COUNT(*) AS cnt FROM ${table}`)
        .first<{ cnt: number }>();
      counts[table] = row?.cnt ?? -1;
    }
    return counts;
  }

  it.each([
    ["another website", "cross-site"],
    ["a sibling site", "same-site"],
    ["no page at all, such as a typed address", "none"],
    ["a client that does not say where it comes from", null],
  ])("refuses every API request from %s and writes nothing", async (_label, site) => {
    for (const call of API_CALLS) {
      const request = new Request(`${PORTAL}${call.path}`, toInit(call));
      if (site !== null) {
        request.headers.set("Sec-Fetch-Site", site);
      }

      const response = await app.fetch(request, env);

      expect(response.status, `${call.method} ${call.path}`).toBe(403);
      expect(response.headers.get("cache-control")).toBe("no-store");
      if (call.method !== "HEAD") {
        expect(await response.json()).toMatchObject({
          error: { code: "CROSS_ORIGIN_REQUEST_REFUSED" },
        });
      }
    }

    expect(upstreamCalls).toBe(0);
    expect(await countWrites()).toEqual({ audit_logs: 0, tracking_notes: 0, sync_runs: 0 });
  });

  it("serves the same requests from the portal's own pages", async () => {
    const send = (call: ApiCall) =>
      app.fetch(portalRequest(`${PORTAL}${call.path}`, toInit(call)), env);

    expect((await send({ method: "GET", path: "/api/me" })).status).toBe(200);
    expect((await send({ method: "GET", path: `/api/volunteers/${OSM_ID}` })).status).toBe(200);
    expect((await send({ method: "POST", path: `/api/volunteers/${OSM_ID}/reveal` })).status).toBe(
      200,
    );
    expect(
      (await send({ method: "POST", path: `/api/volunteers/${OSM_ID}/notes`, body: NOTE })).status,
    ).toBe(201);
    expect(await countWrites()).toEqual({ audit_logs: 3, tracking_notes: 1, sync_runs: 0 });
  });

  it.each([
    ["text/plain", "text/plain;charset=UTF-8"],
    ["a form", "application/x-www-form-urlencoded"],
    ["a type that only mentions JSON", "text/plain; note=application/json"],
    ["no type", null],
  ])("refuses a request body sent as %s and writes nothing", async (_label, contentType) => {
    for (const call of API_CALLS.filter((candidate) => candidate.body !== undefined)) {
      const request = portalRequest(`${PORTAL}${call.path}`, toInit(call));
      if (contentType === null) {
        request.headers.delete("Content-Type");
      } else {
        request.headers.set("Content-Type", contentType);
      }

      const response = await app.fetch(request, env);

      expect(response.status, `${call.method} ${call.path}`).toBe(415);
      expect(await response.json()).toMatchObject({ error: { code: "JSON_BODY_REQUIRED" } });
    }

    expect(upstreamCalls).toBe(0);
    expect(await countWrites()).toEqual({ audit_logs: 0, tracking_notes: 0, sync_runs: 0 });
  });

  it("accepts a JSON body whatever the letter case or charset of its type", async () => {
    const response = await app.fetch(
      portalRequest(`${PORTAL}/api/volunteers/${OSM_ID}/notes`, {
        method: "POST",
        headers: { "Content-Type": "Application/JSON; charset=utf-8" },
        body: JSON.stringify(NOTE),
      }),
      env,
    );
    expect(response.status).toBe(201);
  });

  it("returns the operator to the portal page when Cloudflare Access redirects back from its sign-in site", async () => {
    const envWithPages = {
      ...env,
      ASSETS: { fetch: async () => new Response("<!doctype html>") },
    } as unknown as WorkerEnv;

    // The browser marks this navigation cross-site, because the sign-in page is on another site.
    const page = await app.fetch(
      new Request(`${PORTAL}/volunteers`, {
        headers: { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate" },
      }),
      envWithPages,
    );
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("<!doctype html>");

    const me = await app.fetch(portalRequest(`${PORTAL}/api/me`), envWithPages);
    expect(me.status).toBe(200);
  });
});
