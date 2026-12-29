import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RETIREMENT_REASON_CODES,
  type RetirementReasonCode,
  type VolunteerAuditListItem,
} from "../../shared/contracts.ts";
import type { PortalApiClient } from "../../src/api/portal-api-client.ts";
import { createApp } from "../../worker/app.ts";
import { connectRealApiClient } from "./helpers/real-api-client.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const LAST_MIGRATION_BEFORE_RETIREMENTS = "0006_tracking_note_versions.sql";
const ASSIGNMENTS_PATH = "/api/v1/dashboard/assignments";
const OPERATOR = "officer.song@moph.go.th";
const SECOND_OPERATOR = "officer2.song@moph.go.th";
const UPDATED_AT = "2026-12-01T03:00:00.000Z";
const RETIRED_AT = "2026-12-21T09:47:29.000Z";

interface FakeVolunteer {
  id: string;
  updatedAt: string;
}

/** What the fake ThaiPHC lists as active and as retired. A test changes it between syncs. */
interface FakeThaiPhc {
  active: FakeVolunteer[];
  retired: FakeVolunteer[];
  /** Whether requests for a single profile fail. */
  profilesFail: boolean;
  /** Replaces the answer to a request for the retired list. */
  retiredResponse: (() => Response | Promise<Response>) | null;
  requests: URL[];
}

const active = (id: string, updatedAt = UPDATED_AT): FakeVolunteer => ({ id, updatedAt });
const retired = (id: string, updatedAt = RETIRED_AT): FakeVolunteer => ({ id, updatedAt });

function toFetch(server: FakeThaiPhc): typeof fetch {
  const assignmentsPage = (volunteers: FakeVolunteer[], url: URL) => {
    const page = Number(url.searchParams.get("page"));
    const pageSize = Number(url.searchParams.get("pageSize"));
    return Response.json({
      items: volunteers.slice((page - 1) * pageSize, page * pageSize).map((volunteer) => ({
        id: volunteer.id,
        firstName: `ชื่อ-${volunteer.id}`,
        provinceCode: "54",
        districtCode: "5406",
        subdistrictCode: "540601",
        updatedAt: volunteer.updatedAt,
      })),
      pagination: { total: volunteers.length },
    });
  };

  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    server.requests.push(url);
    if (url.pathname === "/api/v1/auth/login/json") {
      return Response.json({ access_token: "a", refresh_token: "r", expires_in: 600 });
    }
    if ((init?.method ?? "GET") !== "GET") {
      return new Response("Read-only", { status: 405 });
    }
    if (url.pathname.startsWith("/api/v1/lookups/")) {
      return Response.json({ items: [] });
    }
    if (url.pathname === ASSIGNMENTS_PATH) {
      if (url.searchParams.get("osmStatus") !== "inactive") {
        return assignmentsPage(server.active, url);
      }
      return (await server.retiredResponse?.()) ?? assignmentsPage(server.retired, url);
    }
    if (server.profilesFail) {
      return new Response("Bad Gateway", { status: 502 });
    }
    const volunteer = server.active.find(({ id }) => url.pathname === `/api/v1/osm/${id}`);
    return volunteer
      ? Response.json({
          id: volunteer.id,
          full_name: `ชื่อ ${volunteer.id}`,
          province_id: "54",
          district_id: "5406",
          subdistrict_id: "540601",
          updated_at: volunteer.updatedAt,
        })
      : new Response("Not Found", { status: 404 });
  };
}

describe("Seam 1 — Retired volunteers (พ้นสภาพ)", () => {
  let d1: LocalD1Harness;
  let thaiPhc: FakeThaiPhc;
  let clock: number;

  beforeEach(() => {
    thaiPhc = { active: [], retired: [], profilesFail: false, retiredResponse: null, requests: [] };
    clock = Date.parse("2026-12-29T03:00:00.000Z");
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await d1.dispose();
  });

  function signIn(operator = OPERATOR): PortalApiClient {
    const app = createApp({ thaiPhcFetch: toFetch(thaiPhc), now: () => (clock += 1000) });
    return connectRealApiClient(app, {
      DB: d1.db,
      APP_ENV: "local",
      LOCAL_DEV_AUTH_ENABLED: "true",
      LOCAL_DEV_OPERATOR_EMAIL: operator,
      THAIPHC_USERNAME: "user",
      THAIPHC_PASSWORD: "password",
      THAIPHC_CLIENT_ID: "client",
      SYNC_SESSION_ENC_KEY: Buffer.alloc(32, 1).toString("base64"),
    });
  }

  async function sync() {
    const portal = signIn();
    let { run, done } = await portal.planSync();
    while (!done) {
      ({ run, done } = await portal.stepSync(run.runId));
    }
    return run;
  }

  async function retiredListRequests(): Promise<URL[]> {
    return thaiPhc.requests.filter((url) => url.searchParams.get("osmStatus") === "inactive");
  }

  async function listIds(presenceStatus?: VolunteerAuditListItem["presenceStatus"]) {
    const { items } = await signIn().getVolunteers({ presenceStatus });
    return items.map(({ osmId }) => osmId).sort();
  }

  async function readRetirements() {
    const { results } = await d1.db
      .prepare("SELECT osm_id, source_updated_at, ended_at_utc FROM volunteer_retirements")
      .all();
    return results;
  }

  /** osm-1 stays active, osm-2 retires, and osm-3 leaves for no known reason. */
  async function syncOneRetirement() {
    d1 = await createLocalD1Harness();
    thaiPhc.active = [active("osm-1"), active("osm-2"), active("osm-3")];
    await sync();
    thaiPhc.active = [active("osm-1")];
    thaiPhc.retired = [retired("osm-2"), retired("osm-unknown")];
    thaiPhc.requests = [];
    return sync();
  }

  describe("Manual Sync", () => {
    it("marks who retired, and keeps Missing in Source for the unexplained absences", async () => {
      const run = await syncOneRetirement();

      expect(run).toMatchObject({ status: "COMPLETED", retiredCount: 1, missingInSourceCount: 1 });
      expect(await listIds()).toEqual(["osm-1", "osm-3"]);
      expect(await listIds("ACTIVE")).toEqual(["osm-1"]);
      expect(await listIds("MISSING_IN_SOURCE")).toEqual(["osm-3"]);
      expect(await listIds("RETIRED")).toEqual(["osm-2"]);

      const [request, ...others] = await retiredListRequests();
      expect(others).toEqual([]);
      expect(Object.fromEntries(request!.searchParams)).toMatchObject({
        provinceCode: "54",
        districtCode: "5406",
        approval_status: "approved",
        osmStatus: "inactive",
        osm_status: "inactive",
      });
    });

    it("stores nothing about retired people whom the portal does not know", async () => {
      await syncOneRetirement();

      expect(await readRetirements()).toEqual([
        { osm_id: "osm-2", source_updated_at: RETIRED_AT, ended_at_utc: null },
      ]);
      const { results: tables } = await d1.db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\'",
        )
        .all<{ name: string }>();
      for (const { name } of tables) {
        const { results } = await d1.db.prepare(`SELECT * FROM "${name}"`).all();
        expect(JSON.stringify(results), name).not.toContain("osm-unknown");
      }
    });

    it("does not read the retired list when nobody is absent", async () => {
      d1 = await createLocalD1Harness();
      thaiPhc.active = [active("osm-1")];
      thaiPhc.retired = [retired("osm-2")];

      expect(await sync()).toMatchObject({ retiredCount: 0, missingInSourceCount: 0 });
      expect(await retiredListRequests()).toEqual([]);
    });

    it("reads every page of the retired list", async () => {
      d1 = await createLocalD1Harness();
      thaiPhc.active = [active("osm-1"), active("osm-2")];
      await sync();
      thaiPhc.active = [active("osm-1")];
      thaiPhc.retired = [
        ...Array.from({ length: 1164 }, (_, index) => retired(`earlier-${index}`)),
        retired("osm-2"),
      ];

      expect(await sync()).toMatchObject({ retiredCount: 1, missingInSourceCount: 0 });
      expect(await retiredListRequests()).toHaveLength(2);
    });

    it("records the counts in the audit log", async () => {
      const run = await syncOneRetirement();
      const { results } = await d1.db
        .prepare(
          `SELECT action_type, json_extract(metadata_json, '$.retiredCount') AS retired,
                  json_extract(metadata_json, '$.missingInSourceCount') AS missing
           FROM audit_logs WHERE target_id = ? ORDER BY id`,
        )
        .bind(run.runId)
        .all();
      expect(results).toEqual([
        { action_type: "SYNC_START", retired: 1, missing: 1 },
        { action_type: "SYNC_COMPLETE", retired: 1, missing: 1 },
      ]);
    });

    it.each<[string, () => Response, string]>([
      [
        "fails",
        () => new Response("Bad Gateway", { status: 502 }),
        "ASSIGNMENTS_FETCH_FAILED_HTTP_502",
      ],
      [
        "is incomplete",
        () => Response.json({ items: [], pagination: { total: 2 } }),
        "INCOMPLETE_ASSIGNMENTS_INDEX",
      ],
      [
        "leaves the Geographic Scope",
        () =>
          Response.json({
            items: [{ id: "osm-3", provinceCode: "54", districtCode: "5401" }],
            pagination: { total: 1 },
          }),
        "SCOPE_VIOLATION",
      ],
    ])("changes no retirement when the retired list %s", async (_case, respond, code) => {
      await syncOneRetirement();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      thaiPhc.retiredResponse = respond;
      thaiPhc.active = [];

      const run = await sync();

      expect(run).toMatchObject({ status: "COMPLETED", retiredCount: 1, missingInSourceCount: 2 });
      expect(await listIds("RETIRED")).toEqual(["osm-2"]);
      expect(warn.mock.calls).toEqual([[{ event: "RETIRED_LIST_UNAVAILABLE", code }]]);

      thaiPhc.retiredResponse = null;
      thaiPhc.retired.push(retired("osm-1"));
      expect(await sync()).toMatchObject({ retiredCount: 2, missingInSourceCount: 1 });
    });

    it("follows ThaiPHC's last change to a retired volunteer", async () => {
      await syncOneRetirement();
      const changedAt = "2026-12-28T01:00:00.000Z";
      thaiPhc.retired = [retired("osm-2", changedAt)];
      await sync();

      expect(await readRetirements()).toEqual([
        { osm_id: "osm-2", source_updated_at: changedAt, ended_at_utc: null },
      ]);
    });

    it("keeps a volunteer retired, with the reason, until ThaiPHC lists them as active", async () => {
      await syncOneRetirement();
      await signIn().recordRetirementReason("osm-2", { reasonCode: "resigned" });
      thaiPhc.retired = [];

      expect(await sync()).toMatchObject({ retiredCount: 1, missingInSourceCount: 1 });
      expect(await signIn().getVolunteerDetail("osm-2")).toMatchObject({
        presenceStatus: "RETIRED",
        retirement: { reason: { code: "resigned" } },
      });
    });

    it("ends the retirement of a returned volunteer even if the profile cannot be fetched", async () => {
      await syncOneRetirement();
      await signIn().recordRetirementReason("osm-2", { reasonCode: "resigned" });
      thaiPhc.active.push(active("osm-2"));
      thaiPhc.retired = [];
      thaiPhc.profilesFail = true;

      expect(await sync()).toMatchObject({ failedCount: 1, retiredCount: 0 });
      expect(await listIds()).toEqual(["osm-1", "osm-2", "osm-3"]);

      thaiPhc.active = [active("osm-1")];
      thaiPhc.retired = [retired("osm-2")];
      await sync();
      expect(await signIn().getVolunteerDetail("osm-2")).toMatchObject({
        presenceStatus: "RETIRED",
        retirement: { reason: null },
      });
    });

    it("finishes when an overlapping run has recorded the same retirement", async () => {
      d1 = await createLocalD1Harness();
      thaiPhc.active = [active("osm-1"), active("osm-2")];
      await sync();
      thaiPhc.active = [active("osm-1")];
      thaiPhc.retiredResponse = async () => {
        await d1.db
          .prepare(
            `INSERT INTO volunteer_retirements (osm_id, detected_run_id, detected_at_utc)
             VALUES ('osm-2', 'sync_other', '2026-12-29T03:00:00.000Z')`,
          )
          .run();
        return Response.json({
          items: [{ id: "osm-2", provinceCode: "54", districtCode: "5406" }],
          pagination: { total: 1 },
        });
      };

      expect(await sync()).toMatchObject({ status: "COMPLETED", retiredCount: 1 });
      expect(await readRetirements()).toHaveLength(1);
    });

    it("brings back a volunteer who is active again, and starts a later retirement afresh", async () => {
      await syncOneRetirement();
      await signIn().recordRetirementReason("osm-2", { reasonCode: "resigned" });

      thaiPhc.active = [active("osm-1"), active("osm-2")];
      thaiPhc.retired = [];
      await sync();
      expect(await listIds("ACTIVE")).toEqual(["osm-1", "osm-2"]);
      expect(await signIn().getVolunteerDetail("osm-2")).toMatchObject({
        presenceStatus: "ACTIVE",
        retirement: null,
      });

      thaiPhc.active = [active("osm-1")];
      thaiPhc.retired = [retired("osm-2")];
      await sync();
      expect(await signIn().getVolunteerDetail("osm-2")).toMatchObject({
        presenceStatus: "RETIRED",
        retirement: { sourceUpdatedAt: RETIRED_AT, reason: null },
      });
      expect(await readRetirements()).toEqual([
        expect.objectContaining({ osm_id: "osm-2", ended_at_utc: expect.any(String) }),
        expect.objectContaining({ osm_id: "osm-2", ended_at_utc: null }),
      ]);
    });
  });

  it("leaves retired volunteers out of the Dashboard and out of the total of the list", async () => {
    await syncOneRetirement();
    const { kpis, subdistricts } = await signIn().getDashboardSummary();

    expect(kpis).toMatchObject({ activeTotal: 1, missingInSourceCount: 1 });
    expect(subdistricts.find((row) => row.subdistrictCode === "540601")).toMatchObject({
      activeTotal: 1,
      missingInSourceCount: 1,
    });
    expect((await signIn().getVolunteers()).pagination).toMatchObject({
      total: 2,
      districtTotal: 2,
    });
  });

  describe("Retirement reason", () => {
    it("is optional, can be changed, and keeps every earlier value", async () => {
      await syncOneRetirement();
      expect((await signIn().getVolunteerDetail("osm-2")).retirement).toEqual({
        sourceUpdatedAt: RETIRED_AT,
        reason: null,
      });

      await signIn().recordRetirementReason("osm-2", { reasonCode: "resigned" });
      const { reason } = await signIn(SECOND_OPERATOR).recordRetirementReason("osm-2", {
        reasonCode: "sick_or_disabled",
      });

      expect(reason).toMatchObject({ code: "sick_or_disabled", recordedByEmail: SECOND_OPERATOR });
      expect((await signIn().getVolunteerDetail("osm-2")).retirement?.reason).toEqual(reason);
      const { results } = await d1.db
        .prepare("SELECT reason_code, recorded_by_email FROM retirement_reasons ORDER BY id")
        .all();
      expect(results).toEqual([
        { reason_code: "resigned", recorded_by_email: OPERATOR },
        { reason_code: "sick_or_disabled", recorded_by_email: SECOND_OPERATOR },
      ]);
    });

    it("is audited without the reason itself", async () => {
      await syncOneRetirement();
      await signIn().recordRetirementReason("osm-2", { reasonCode: "died" });
      await signIn(SECOND_OPERATOR).recordRetirementReason("osm-2", { reasonCode: "resigned" });

      const { results } = await d1.db
        .prepare(
          `SELECT actor_email, target_id, metadata_json FROM audit_logs
           WHERE action_type = 'RETIREMENT_REASON_RECORD' ORDER BY id`,
        )
        .all();
      expect(results).toEqual([
        {
          actor_email: OPERATOR,
          target_id: "osm-2",
          metadata_json: '{"operation":"CREATE","retirementId":1}',
        },
        {
          actor_email: SECOND_OPERATOR,
          target_id: "osm-2",
          metadata_json: '{"operation":"UPDATE","retirementId":1}',
        },
      ]);
    });

    it("accepts the seven reasons of ThaiPHC", async () => {
      await syncOneRetirement();
      expect(RETIREMENT_REASON_CODES).toHaveLength(7);
      for (const reasonCode of RETIREMENT_REASON_CODES) {
        const { reason } = await signIn().recordRetirementReason("osm-2", { reasonCode });
        expect(reason.code).toBe(reasonCode);
      }
    });

    it.each([undefined, null, "", "other", "toString", 1])(
      "refuses the reason %j",
      async (value) => {
        await syncOneRetirement();
        await expect(
          signIn().recordRetirementReason("osm-2", { reasonCode: value as RetirementReasonCode }),
        ).rejects.toMatchObject({ status: 400, code: "INVALID_RETIREMENT_REASON" });
      },
    );

    it.each([
      ["osm-1", 409, "VOLUNTEER_NOT_RETIRED"],
      ["osm-3", 409, "VOLUNTEER_NOT_RETIRED"],
      ["osm-unknown", 404, "VOLUNTEER_NOT_FOUND"],
    ])("refuses a reason for %s, who is not retired", async (osmId, status, code) => {
      await syncOneRetirement();
      await expect(
        signIn().recordRetirementReason(osmId, { reasonCode: "died" }),
      ).rejects.toMatchObject({ status, code });
    });

    it("cannot be changed or deleted in the database", async () => {
      await syncOneRetirement();
      await signIn().recordRetirementReason("osm-2", { reasonCode: "died" });
      for (const statement of [
        "UPDATE retirement_reasons SET reason_code = 'resigned'",
        "DELETE FROM retirement_reasons",
        `INSERT OR REPLACE INTO retirement_reasons
         SELECT id, retirement_id, 'resigned', recorded_by_email, recorded_at_utc
         FROM retirement_reasons`,
      ]) {
        await expect(d1.db.prepare(statement).run()).rejects.toThrow("append-only");
      }
    });
  });

  describe("Exports", () => {
    it("leave out retired volunteers unless the filter asks for them", async () => {
      await syncOneRetirement();
      for (const mode of ["safe", "full"] as const) {
        const everyone = await signIn().exportVolunteers(mode);
        expect(everyone.items.map(({ osmId }) => osmId).sort()).toEqual(["osm-1", "osm-3"]);

        const { items } = await signIn().exportVolunteers(mode, { presenceStatus: "RETIRED" });
        expect(items).toMatchObject([{ osmId: "osm-2", presenceStatus: "RETIRED" }]);
      }
    });

    it("hold the current reason in Full Audit Export only", async () => {
      await syncOneRetirement();
      await signIn().recordRetirementReason("osm-2", { reasonCode: "died" });
      await signIn().recordRetirementReason("osm-2", { reasonCode: "sick_or_disabled" });
      const filters = { presenceStatus: "RETIRED" } as const;

      expect((await signIn().exportVolunteers("full", filters)).items).toMatchObject([
        { retirementReasonCode: "sick_or_disabled" },
      ]);
      const elsewhere = JSON.stringify([
        await signIn().exportVolunteers("safe", filters),
        await signIn().getVolunteers(filters),
      ]);
      expect(elsewhere).not.toMatch(/sick_or_disabled|retirementReason/);
    });
  });

  it("migration 0007 keeps the existing data, and the earlier Worker version keeps working", async () => {
    d1 = await createLocalD1Harness({ stopAfter: LAST_MIGRATION_BEFORE_RETIREMENTS });
    await d1.db
      .prepare(
        `INSERT INTO osm_profiles (osm_id, subdistrict_id, presence_status)
         VALUES ('osm-2', '540601', 'MISSING_IN_SOURCE')`,
      )
      .run();
    await d1.applyRemainingMigrations();
    expect(await listIds("MISSING_IN_SOURCE")).toEqual(["osm-2"]);

    thaiPhc.active = [active("osm-1")];
    thaiPhc.retired = [retired("osm-2")];
    expect(await sync()).toMatchObject({ retiredCount: 1, missingInSourceCount: 0 });

    // What the earlier version writes when the volunteer is back. It does not know retirements.
    await d1.db
      .prepare("UPDATE osm_profiles SET presence_status = 'ACTIVE' WHERE osm_id = 'osm-2'")
      .run();
    expect(await readRetirements()).toEqual([
      expect.objectContaining({ ended_at_utc: expect.any(String) }),
    ]);
  });
});
