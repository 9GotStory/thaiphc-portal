import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../worker/app.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { connectRealApiClient } from "./helpers/real-api-client.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const FIRST_OPERATOR = "officer.song@moph.go.th";
const SECOND_OPERATOR = "officer2.song@moph.go.th";
const START = Date.parse("2026-12-27T03:00:00.000Z");
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const CITIZEN_ID = "1540600000013";
const BANK_ACCOUNT = "0987654321";

const REVEAL = "/api/volunteers/osm-01/reveal";
const FULL_EXPORT = "/api/export/volunteers?mode=full";
const SAFE_EXPORT = "/api/export/volunteers?mode=safe";

describe("Seam 1 — limits on reveals and Full Audit Exports", () => {
  let d1: LocalD1Harness;
  let nowMs: number;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    d1 = await createLocalD1Harness();
    nowMs = START;
    app = createApp({ now: () => nowMs });
    await d1.db
      .prepare(
        `INSERT INTO osm_profiles (osm_id, citizen_id, first_name, last_name, bank_account_number)
         VALUES ('osm-01', ?, 'สมชาย', 'ใจดี', ?)`,
      )
      .bind(CITIZEN_ID, BANK_ACCOUNT)
      .run();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await d1.dispose();
  });

  function envFor(operator: string): WorkerEnv {
    return {
      DB: d1.db,
      APP_ENV: "local",
      LOCAL_DEV_AUTH_ENABLED: "true",
      LOCAL_DEV_OPERATOR_EMAIL: operator,
    };
  }

  async function send(path: string, operator = FIRST_OPERATOR, method = "POST"): Promise<Response> {
    return app.fetch(portalRequest(`http://127.0.0.1${path}`, { method }), envFor(operator));
  }

  /** Adds earlier uses, as the Worker records them, one second apart from `startMs`. */
  async function recordEarlierUses(
    actionType: "PII_REVEAL" | "EXPORT_FULL",
    count: number,
    startMs: number,
  ): Promise<void> {
    const insert = d1.db.prepare(
      `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
       VALUES (?, ?, 'synthetic', '{}', ?)`,
    );
    await d1.db.batch(
      Array.from({ length: count }, (_, index) =>
        insert.bind(FIRST_OPERATOR, actionType, new Date(startMs + index * SECOND).toISOString()),
      ),
    );
  }

  async function countAuditRows(actionType: string): Promise<number> {
    const row = await d1.db
      .prepare("SELECT COUNT(*) AS total FROM audit_logs WHERE action_type = ?")
      .bind(actionType)
      .first<{ total: number }>();
    return row?.total ?? 0;
  }

  async function expectRefusal(response: Response, retryAtUtc: string): Promise<void> {
    const body = await response.text();
    expect(response.status).toBe(429);
    expect(JSON.parse(body)).toEqual({
      error: { code: "ACTION_LIMIT_REACHED", message: expect.any(String), retryAtUtc },
    });
    expect(body).not.toContain(CITIZEN_ID);
    expect(body).not.toContain(BANK_ACCOUNT);
  }

  it("refuses the 61st reveal within an hour until the time it gives", async () => {
    for (let use = 0; use < 60; use += 1) {
      nowMs = START + use * SECOND;
      expect((await send(REVEAL)).status).toBe(200);
    }

    nowMs = START + 30 * MINUTE;
    await expectRefusal(await send(REVEAL), "2026-12-27T04:00:00.000Z");
    // A refused attempt returned nothing, so it is not recorded and does not extend the wait.
    expect(await countAuditRows("PII_REVEAL")).toBe(60);

    nowMs = START + HOUR - 1;
    await expectRefusal(await send(REVEAL), "2026-12-27T04:00:00.000Z");
    nowMs = START + HOUR;
    expect((await send(REVEAL)).status).toBe(200);
    // The window rolls: only the first reveal has left it, so the second one sets the next time.
    await expectRefusal(await send(REVEAL), "2026-12-27T04:00:01.000Z");
  });

  it("refuses the 11th Full Audit Export within 24 hours until the time it gives", async () => {
    for (let use = 0; use < 10; use += 1) {
      nowMs = START + use * MINUTE;
      expect((await send(FULL_EXPORT)).status).toBe(200);
    }

    nowMs = START + 23 * HOUR;
    await expectRefusal(await send(FULL_EXPORT), "2026-12-28T03:00:00.000Z");
    expect(await countAuditRows("EXPORT_FULL")).toBe(10);

    nowMs = START + 24 * HOUR;
    expect((await send(FULL_EXPORT)).status).toBe(200);
    await expectRefusal(await send(FULL_EXPORT), "2026-12-28T03:01:00.000Z");
  });

  it.each([
    { path: REVEAL, actionType: "PII_REVEAL", limit: 60 },
    { path: FULL_EXPORT, actionType: "EXPORT_FULL", limit: 10 },
  ] as const)(
    "lets only one of several $actionType requests sent together take the last place",
    async ({ path, actionType, limit }) => {
      await recordEarlierUses(actionType, limit - 1, START - 5 * MINUTE);

      const responses = await Promise.all(Array.from({ length: 5 }, () => send(path)));

      expect(responses.map((response) => response.status).sort()).toEqual([
        200, 429, 429, 429, 429,
      ]);
      expect(await countAuditRows(actionType)).toBe(limit);
    },
  );

  it("counts each operator separately, whatever the letter case of the email", async () => {
    await recordEarlierUses("PII_REVEAL", 60, START - 5 * MINUTE);
    await recordEarlierUses("EXPORT_FULL", 10, START - 5 * MINUTE);

    expect((await send(REVEAL, SECOND_OPERATOR)).status).toBe(200);
    expect((await send(FULL_EXPORT, SECOND_OPERATOR)).status).toBe(200);
    expect((await send(REVEAL, "Officer.Song@moph.go.th")).status).toBe(429);
    expect((await send(FULL_EXPORT, "Officer.Song@moph.go.th")).status).toBe(429);
  });

  it("keeps the two limits apart", async () => {
    await recordEarlierUses("PII_REVEAL", 60, START - 5 * MINUTE);
    expect((await send(REVEAL)).status).toBe(429);
    expect((await send(FULL_EXPORT)).status).toBe(200);
  });

  it("keeps browsing, searching, notes and Safe Handoff Export working after both limits", async () => {
    await recordEarlierUses("PII_REVEAL", 60, START - 5 * MINUTE);
    await recordEarlierUses("EXPORT_FULL", 10, START - 5 * MINUTE);

    for (const path of [
      "/api/dashboard/summary",
      "/api/volunteers",
      `/api/volunteers?q=${CITIZEN_ID}`,
      "/api/volunteers/osm-01",
    ]) {
      expect((await send(path, FIRST_OPERATOR, "GET")).status, path).toBe(200);
    }
    const note = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/osm-01/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ followUpStatus: "NOT_STARTED", noteText: "ติดตามแล้ว" }),
      }),
      envFor(FIRST_OPERATOR),
    );
    expect(note.status).toBe(201);
    for (let use = 0; use < 11; use += 1) {
      expect((await send(SAFE_EXPORT)).status).toBe(200);
    }
  });

  it("does not record a citizen ID search for a refused Full Audit Export", async () => {
    await recordEarlierUses("EXPORT_FULL", 10, START - 5 * MINUTE);

    expect((await send(`${FULL_EXPORT}&q=${CITIZEN_ID}`)).status).toBe(429);
    expect(await countAuditRows("CITIZEN_ID_SEARCH")).toBe(0);
  });

  it("gives the time to the API client that the portal ships", async () => {
    await recordEarlierUses("PII_REVEAL", 60, START - 5 * MINUTE);
    await recordEarlierUses("EXPORT_FULL", 10, START - 5 * MINUTE);
    const client = connectRealApiClient(app, envFor(FIRST_OPERATOR));

    await expect(client.revealVolunteerPii("osm-01")).rejects.toMatchObject({
      status: 429,
      code: "ACTION_LIMIT_REACHED",
      retryAtUtc: "2026-12-27T03:55:00.000Z",
    });
    await expect(client.exportVolunteers("full")).rejects.toMatchObject({
      status: 429,
      code: "ACTION_LIMIT_REACHED",
      retryAtUtc: "2026-12-28T02:55:00.000Z",
    });
  });
});
