import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../worker/app.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { connectRealApiClient } from "./helpers/real-api-client.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const FIRST_OPERATOR = "officer.song@moph.go.th";
const SECOND_OPERATOR = "officer2.song@moph.go.th";
const OPENED_AT = Date.parse("2026-12-27T03:00:00.000Z");
const MINUTE = 60_000;

const PERSONAL_DATA = {
  citizenId: "1540600000013",
  firstName: "สมชาย",
  lastName: "ใจดี",
  phone: "0812345678",
  birthDate: "1985-04-12",
  addressNumber: "99/7",
  bankAccountNumber: "0987654321",
};

describe("Seam 1 — Profile View", () => {
  let d1: LocalD1Harness;
  let nowMs: number;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    d1 = await createLocalD1Harness();
    nowMs = OPENED_AT;
    app = createApp({ now: () => nowMs });
    const insertProfile = d1.db.prepare(
      `INSERT INTO osm_profiles (
         osm_id, citizen_id, first_name, last_name, phone, birth_date, address_number,
         bank_account_number
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    await d1.db.batch(
      ["osm-01", "osm-02"].map((osmId) =>
        insertProfile.bind(osmId, ...Object.values(PERSONAL_DATA)),
      ),
    );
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

  async function openProfile(osmId = "osm-01", operator = FIRST_OPERATOR): Promise<Response> {
    return app.fetch(portalRequest(`http://127.0.0.1/api/volunteers/${osmId}`), envFor(operator));
  }

  async function readAuditRows() {
    const { results } = await d1.db
      .prepare(
        `SELECT actor_email, action_type, target_id, metadata_json, created_at_utc
         FROM audit_logs ORDER BY id`,
      )
      .all();
    return results;
  }

  function view(operator: string, osmId: string, atMs: number) {
    return {
      actor_email: operator,
      action_type: "PROFILE_VIEW",
      target_id: osmId,
      metadata_json: "{}",
      created_at_utc: new Date(atMs).toISOString(),
    };
  }

  it("records the operator, the volunteer and the time, and no personal data", async () => {
    const response = await openProfile();

    expect(response.status).toBe(200);
    expect(await response.text()).toContain(PERSONAL_DATA.phone);
    // Every stored column is compared, so nothing from the profile can hide in the row.
    expect(await readAuditRows()).toEqual([view(FIRST_OPERATOR, "osm-01", OPENED_AT)]);
  });

  it("counts reopening within 10 minutes once, measured from the recorded view", async () => {
    for (const minutes of [0, 1, 6, 9.99]) {
      nowMs = OPENED_AT + minutes * MINUTE;
      expect((await openProfile()).status).toBe(200);
    }
    expect(await readAuditRows()).toEqual([view(FIRST_OPERATOR, "osm-01", OPENED_AT)]);

    // The view at 9.99 minutes was not recorded, so it does not extend the 10 minutes.
    nowMs = OPENED_AT + 10 * MINUTE;
    await openProfile();
    expect(await readAuditRows()).toEqual([
      view(FIRST_OPERATOR, "osm-01", OPENED_AT),
      view(FIRST_OPERATOR, "osm-01", OPENED_AT + 10 * MINUTE),
    ]);
  });

  it("records a different operator and a different profile separately", async () => {
    await openProfile("osm-01", FIRST_OPERATOR);
    await openProfile("osm-01", SECOND_OPERATOR);
    await openProfile("osm-02", FIRST_OPERATOR);
    await openProfile("osm-01", FIRST_OPERATOR);

    expect(await readAuditRows()).toEqual([
      view(FIRST_OPERATOR, "osm-01", OPENED_AT),
      view(SECOND_OPERATOR, "osm-01", OPENED_AT),
      view(FIRST_OPERATOR, "osm-02", OPENED_AT),
    ]);
  });

  it("counts requests that arrive together once", async () => {
    const responses = await Promise.all(Array.from({ length: 5 }, () => openProfile()));

    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
    expect(await readAuditRows()).toHaveLength(1);
  });

  it("does not let a reveal of the same profile stand in for a Profile View", async () => {
    await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/osm-01/reveal", { method: "POST" }),
      envFor(FIRST_OPERATOR),
    );
    await openProfile();

    expect(await readAuditRows()).toMatchObject([
      { action_type: "PII_REVEAL" },
      { action_type: "PROFILE_VIEW" },
    ]);
  });

  it("withholds the profile when the view cannot be recorded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await d1.db
      .prepare(
        `CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON audit_logs
         BEGIN SELECT RAISE(ABORT, 'synthetic audit failure'); END`,
      )
      .run();

    const response = await openProfile();
    const body = await response.text();
    expect(response.status).toBe(500);
    for (const value of Object.values(PERSONAL_DATA)) {
      expect(body).not.toContain(value);
    }

    // The API client that the portal ships must see a failure, which the drawer shows as an error.
    const client = connectRealApiClient(app, envFor(FIRST_OPERATOR));
    await expect(client.getVolunteerDetail("osm-01")).rejects.toMatchObject({ status: 500 });
    expect(await readAuditRows()).toEqual([]);
  });

  it("records nothing for a volunteer that does not exist", async () => {
    expect((await openProfile("osm-missing")).status).toBe(404);
    expect(await readAuditRows()).toEqual([]);
  });
});
