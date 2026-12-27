import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VolunteerExportFilters, VolunteerListResponse } from "../../shared/contracts.ts";
import { createApp } from "../../worker/app.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { connectRealApiClient } from "./helpers/real-api-client.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const FIRST_OPERATOR = "officer.song@moph.go.th";
const SECOND_OPERATOR = "officer2.song@moph.go.th";
const SEARCHED_AT = Date.parse("2026-12-27T03:00:00.000Z");
const MINUTE = 60_000;

const CITIZEN_ID = "1540600000013";
const CITIZEN_ID_WITH_DASHES = "1-5406-00000-01-3";
const UNKNOWN_CITIZEN_ID = "3540600000044";
const LONG_FULL_NAME = "นางสาวกัลยาณีรัตนาภรณ์ ศิริวัฒนานุกูลเจริญพงษ์ไพศาล";

const VOLUNTEERS = [
  {
    osm_id: "osm-01",
    osm_code: "GA54060001",
    citizen_id: CITIZEN_ID,
    first_name: "สมชาย",
    last_name: "ใจดี",
    full_name: "นายสมชาย ใจดี",
    subdistrict_id: "540601",
    village_no: "01",
    village_code: "540601001",
    health_service_id: "GA0006419",
  },
  {
    osm_id: "osm-02",
    osm_code: "GA54060002",
    citizen_id: "1540600000021",
    first_name: "กัลยาณีรัตนาภรณ์",
    last_name: "ศิริวัฒนานุกูลเจริญพงษ์ไพศาล",
    full_name: LONG_FULL_NAME,
    subdistrict_id: "540602",
    village_no: "3",
    village_code: "540602003",
    health_service_id: "GA0006420",
  },
  {
    // The source sent free text in both area fields.
    osm_id: "osm-03",
    osm_code: "GA54060003",
    citizen_id: "3540600000052",
    first_name: "Anna_Maria",
    last_name: "50%",
    full_name: null,
    subdistrict_id: "540602",
    village_no: "ไม่แน่ใจ",
    village_code: null,
    health_service_id: "รอตรวจสอบ",
  },
];

describe("Seam 1 — finding volunteers by search and area filters", () => {
  let d1: LocalD1Harness;
  let nowMs: number;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    d1 = await createLocalD1Harness();
    nowMs = SEARCHED_AT;
    app = createApp({ now: () => nowMs });
    await d1.db.batch(VOLUNTEERS.map(insertVolunteer));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await d1.dispose();
  });

  function insertVolunteer(volunteer: (typeof VOLUNTEERS)[number]) {
    const columns = Object.keys(volunteer);
    return d1.db
      .prepare(
        `INSERT INTO osm_profiles (${columns.join(", ")})
         VALUES (${columns.map(() => "?").join(", ")})`,
      )
      .bind(...Object.values(volunteer));
  }

  function envFor(operator: string): WorkerEnv {
    return {
      DB: d1.db,
      APP_ENV: "local",
      LOCAL_DEV_AUTH_ENABLED: "true",
      LOCAL_DEV_OPERATOR_EMAIL: operator,
    };
  }

  async function list(params: Record<string, string>, operator = FIRST_OPERATOR) {
    return app.fetch(
      portalRequest(`http://127.0.0.1/api/volunteers?${new URLSearchParams(params)}`),
      envFor(operator),
    );
  }

  async function exportFile(params: Record<string, string>) {
    return app.fetch(
      portalRequest(`http://127.0.0.1/api/export/volunteers?${new URLSearchParams(params)}`, {
        method: "POST",
      }),
      envFor(FIRST_OPERATOR),
    );
  }

  async function find(q: string, operator = FIRST_OPERATOR): Promise<string[]> {
    const response = await list({ q }, operator);
    expect(response.status).toBe(200);
    const body = (await response.json()) as VolunteerListResponse;
    expect(body.pagination.total).toBe(body.items.length);
    return body.items.map((item) => item.osmId).sort();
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

  function search(foundOsmId: string | null, atMs = SEARCHED_AT, operator = FIRST_OPERATOR) {
    return {
      actor_email: operator,
      action_type: "CITIZEN_ID_SEARCH",
      target_id: foundOsmId,
      metadata_json: JSON.stringify({ found: foundOsmId !== null }),
      created_at_utc: new Date(atMs).toISOString(),
    };
  }

  describe("citizen ID", () => {
    it.each([CITIZEN_ID, CITIZEN_ID_WITH_DASHES, ` ${CITIZEN_ID} `])(
      "finds the volunteer when all 13 digits are given: %j",
      async (q) => {
        expect(await find(q)).toEqual(["osm-01"]);
      },
    );

    it("finds nothing while a citizen ID is guessed one digit at a time", async () => {
      const guesses = Array.from({ length: 12 }, (_, index) => CITIZEN_ID.slice(0, index + 1))
        // Short guesses can be part of an อสม. code, which stays searchable.
        .filter((guess) => !VOLUNTEERS.some(({ osm_code }) => osm_code.includes(guess)));
      expect(guesses).toHaveLength(11);

      for (const guess of [
        ...guesses,
        CITIZEN_ID.slice(1),
        "1-5406-00000-01",
        "1-5406-xxxxx-xx-x",
        "1-5406-0xxxx-xx-x",
        "15406XXXXXXXX",
        `${CITIZEN_ID}0`,
        "154060000001_",
        "%0000013",
      ]) {
        expect(await find(guess), guess).toEqual([]);
      }
      expect(await readAuditRows()).toEqual([]);
    });
  });

  describe("name and อสม. code", () => {
    it.each([
      ["part of a name", "มชาย", ["osm-01"]],
      ["a first and last name", "สมชาย ใจดี", ["osm-01"]],
      ["part of an อสม. code", "4060002", ["osm-02"]],
      ["an อสม. code in lower case", "ga54060002", ["osm-02"]],
      ["a name in another letter case", "aNNA_mARIA", ["osm-03"]],
      ["a percent sign as itself", "%", ["osm-03"]],
      ["an underscore as itself", "_", ["osm-03"]],
      ["a backslash as itself", "\\", []],
      ["a long Thai full name", LONG_FULL_NAME, ["osm-02"]],
      ["a long Thai name without a prefix", LONG_FULL_NAME.slice("นางสาว".length), ["osm-02"]],
    ])("matches %s", async (_label, q, expected) => {
      expect(await find(q)).toEqual(expected);
      expect(await readAuditRows()).toEqual([]);
    });

    it("accepts 100 characters and refuses more with a clear 400, for the list and both exports", async () => {
      expect(await find(` ${"ก".repeat(100)} `)).toEqual([]);

      const q = "ก".repeat(101);
      for (const response of [
        await list({ q }),
        await exportFile({ mode: "safe", q }),
        await exportFile({ mode: "full", q }),
      ]) {
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({
          error: { code: "SEARCH_TEXT_TOO_LONG", message: expect.stringContaining("100") },
        });
      }
      expect(await readAuditRows()).toEqual([]);
    });
  });

  describe("record of a citizen ID search", () => {
    it("names the operator and the volunteer found, or that none was found, and never the digits", async () => {
      await find(CITIZEN_ID_WITH_DASHES);
      await find(CITIZEN_ID, SECOND_OPERATOR);
      await find(UNKNOWN_CITIZEN_ID);

      // Every stored column is compared, so the digits cannot hide in the row.
      expect(await readAuditRows()).toEqual([
        search("osm-01"),
        search("osm-01", SEARCHED_AT, SECOND_OPERATOR),
        search(null),
      ]);
    });

    it("counts requests for the same volunteer within 10 minutes once", async () => {
      await Promise.all([find(CITIZEN_ID), find(CITIZEN_ID), find(CITIZEN_ID)]);
      nowMs = SEARCHED_AT + 9.99 * MINUTE;
      await find(CITIZEN_ID);
      await exportFile({ mode: "safe", q: CITIZEN_ID });
      expect(await readAuditRows()).toMatchObject([
        search("osm-01"),
        { action_type: "EXPORT_SAFE" },
      ]);

      nowMs = SEARCHED_AT + 10 * MINUTE;
      await find(CITIZEN_ID);
      expect((await readAuditRows()).at(-1)).toEqual(search("osm-01", nowMs));
    });

    it("records every search that finds nobody, so that repeated guesses stay visible", async () => {
      await find(UNKNOWN_CITIZEN_ID);
      await find("3540600000045");

      expect(await readAuditRows()).toEqual([search(null), search(null)]);
    });

    it("records nobody found when another filter excludes the volunteer", async () => {
      const response = await list({ q: CITIZEN_ID, subdistrict: "540602" });

      expect(((await response.json()) as VolunteerListResponse).items).toEqual([]);
      expect(await readAuditRows()).toEqual([search(null)]);
    });

    it("records the volunteer found when the requested page does not show them", async () => {
      const response = await list({ q: CITIZEN_ID, page: "2" });

      expect((await response.json()) as VolunteerListResponse).toMatchObject({
        items: [],
        pagination: { total: 1 },
      });
      expect(await readAuditRows()).toEqual([search("osm-01")]);
    });

    it("records each volunteer when two share a citizen ID", async () => {
      await insertVolunteer({ ...VOLUNTEERS[0]!, osm_id: "osm-04" }).run();

      expect(await find(CITIZEN_ID)).toEqual(["osm-01", "osm-04"]);
      expect(await readAuditRows()).toEqual([search("osm-01"), search("osm-04")]);
    });

    it.each(["safe", "full"])("records a search made only through a %s export", async (mode) => {
      expect((await exportFile({ mode, q: CITIZEN_ID })).status).toBe(200);

      const rows = await readAuditRows();
      expect(rows).toMatchObject([
        search("osm-01"),
        { action_type: `EXPORT_${mode.toUpperCase()}` },
      ]);
      expect(JSON.stringify(rows)).not.toContain(CITIZEN_ID);
    });

    it("withholds the result when the search cannot be recorded", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      await d1.db
        .prepare(
          `CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON audit_logs
           BEGIN SELECT RAISE(ABORT, 'synthetic audit failure'); END`,
        )
        .run();

      for (const response of [
        await list({ q: CITIZEN_ID }),
        await exportFile({ mode: "safe", q: CITIZEN_ID }),
      ]) {
        expect(response.status).toBe(500);
        expect(await response.text()).not.toContain("osm-01");
      }
    });
  });

  describe("village and health service", () => {
    it.each([
      [{ village: "1" }, ["osm-01"]],
      [{ village: "001" }, ["osm-01"]],
      [{ village: "540602003" }, ["osm-02"]],
      [{ healthService: "GA0006420" }, ["osm-02"]],
    ])("accepts a well-formed value: %j", async (params, expected) => {
      const response = await list(params);

      expect(response.status).toBe(200);
      const body = (await response.json()) as VolunteerListResponse;
      expect(body.items.map((item) => item.osmId)).toEqual(expected);
    });

    it.each(["village", "healthService"])(
      "refuses a malformed %s with 400 and keeps it out of the audit log",
      async (filter) => {
        for (const value of [CITIZEN_ID, CITIZEN_ID_WITH_DASHES, "สมชาย ใจดี", "1 OR 1=1", "-"]) {
          for (const response of [
            await list({ [filter]: value }),
            await exportFile({ mode: "safe", [filter]: value }),
            await exportFile({ mode: "full", [filter]: value }),
          ]) {
            expect(response.status, value).toBe(400);
            const text = await response.text();
            expect(text).toContain(
              filter === "village" ? "INVALID_VILLAGE" : "INVALID_HEALTH_SERVICE",
            );
            expect(text).not.toContain(value === "-" ? CITIZEN_ID : value);
          }
        }
        expect(await readAuditRows()).toEqual([]);
      },
    );

    it("offers only choices that the filters accept", async () => {
      const { filterOptions } = (await (await list({})).json()) as VolunteerListResponse;

      expect(filterOptions.villages.map((option) => option.villageNo)).toEqual(["1", "3"]);
      expect(filterOptions.healthServices.map((option) => option.code)).toEqual([
        "GA0006419",
        "GA0006420",
      ]);
      const dashboard = await app.fetch(
        portalRequest("http://127.0.0.1/api/dashboard/summary"),
        envFor(FIRST_OPERATOR),
      );
      expect(await dashboard.json()).toMatchObject({
        filterOptions: { healthServices: filterOptions.healthServices },
      });
      for (const { villageNo } of filterOptions.villages) {
        expect((await list({ village: villageNo })).status).toBe(200);
      }
      for (const { code } of filterOptions.healthServices) {
        expect((await list({ healthService: code })).status).toBe(200);
      }
    });
  });

  it("exports the same volunteers as the list, through the API client the portal ships", async () => {
    const client = connectRealApiClient(app, envFor(FIRST_OPERATOR));
    const scopes: Array<[VolunteerExportFilters, string[]]> = [
      [{}, ["osm-01", "osm-02", "osm-03"]],
      [{ q: CITIZEN_ID_WITH_DASHES }, ["osm-01"]],
      [{ q: CITIZEN_ID.slice(0, 12) }, []],
      [{ q: LONG_FULL_NAME }, ["osm-02"]],
      [{ q: "ga5406" }, ["osm-01", "osm-02", "osm-03"]],
      [{ subdistrictCode: "540602", villageNo: "3", q: "ศิริ" }, ["osm-02"]],
      [{ healthServiceCode: "GA0006419" }, ["osm-01"]],
    ];

    for (const [filters, expected] of scopes) {
      const listed = (await client.getVolunteers(filters)).items.map((item) => item.osmId);
      expect([...listed].sort(), JSON.stringify(filters)).toEqual(expected);
      for (const mode of ["safe", "full"] as const) {
        const exported = await client.exportVolunteers(mode, filters);
        expect(exported.items.map((item) => item.osmId)).toEqual(listed);
      }
    }
  });
});
