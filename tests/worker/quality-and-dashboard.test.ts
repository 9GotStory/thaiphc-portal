import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  UNASSIGNED_HEALTH_SERVICE_CODE,
  type DashboardSummaryResponse,
  type PlanSyncResponse,
  type QualityRuleCode,
  type SyncStepResponse,
} from "../../shared/contracts.ts";
import { createApp } from "../../worker/app.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import {
  evaluateVolunteerQuality,
  isValidThaiCitizenId,
} from "../../worker/quality/quality-rules.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const TEST_SYNC_ENC_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";

// Known-good Thai 13-digit citizen IDs verified independently by hand:
// 1100700000001 -> 1*13 + 1*12 + 0*11 + 0*10 + 7*9 = 13 + 12 + 63 = 88; 88 % 11 = 0; (11 - 0) % 10 = 1
// 1540600000011 -> 1*13 + 5*12 + 4*11 + 0*10 + 6*9 + 1*2 = 13+60+44+54+2 = 173; 173 % 11 = 8; (11 - 8) % 10 = 3 -> 1540600000013
// 1540600000021 -> 1*13 + 5*12 + 4*11 + 6*9 + 2*2 = 175; 175 % 11 = 10; (11 - 10) % 10 = 1 -> 1540600000021
// 1540600000039 -> 1*13 + 5*12 + 4*11 + 6*9 + 3*2 = 177; 177 % 11 = 1; (11 - 1) % 10 = 0 -> 1540600000030
// 3540600000044 -> 3*13 + 5*12 + 4*11 + 6*9 + 4*2 = 39+60+44+54+8 = 205; 205 % 11 = 7; (11 - 7) % 10 = 4 -> 3540600000044
const VALID_CITIZEN_ID_1 = "1100700000001";
const VALID_CITIZEN_ID_2 = "1540600000013";
const VALID_CITIZEN_ID_3 = "1540600000021";
const VALID_CITIZEN_ID_4 = "1540600000030";
const VALID_CITIZEN_ID_5 = "3540600000044";

interface VolunteerFixture {
  id: string;
  subdistrictCode: string;
  updatedAt: string;
  detail: Record<string, unknown>;
}

function makeCleanVolunteerDetail(
  id: string,
  citizenId: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    osm_code: `005406${id.slice(-4)}`,
    citizen_id: citizenId,
    prefix_id: "01",
    first_name: "สมชาย",
    last_name: "ใจดี",
    full_name: "นายสมชาย ใจดี",
    phone: "0891234567",
    email: null,
    profile_image: null,
    gender: "male",
    osm_year: "2560",
    osm_registered_date: "2017-01-15",
    birth_date: "1985-04-12",
    marital_status: "single",
    number_of_children: 0,
    occupation_id: "occ-01",
    education_id: "edu-01",
    blood_type: "O",
    health_service_id: "GA0006419",
    bank_id: "006",
    bank_account_number: "0123456789",
    volunteer_status: "already_volunteer",
    is_smartphone_owner: true,
    address_number: "12/3",
    alley: null,
    street: null,
    village_no: "01",
    village_name: null,
    village_code: "540601001",
    province_id: "54",
    district_id: "5406",
    subdistrict_id: "540601",
    postal_code: "54120",
    is_active: true,
    approval_status: "approved",
    osm_status: "",
    osm_showbbody: "1",
    updated_at: "2026-11-20T08:00:00.000Z",
    spouse: null,
    children: [],
    official_positions: [],
    special_skills: [],
    club_positions: [],
    trainings: [
      {
        record_id: "trn-1",
        course_id: "course-01",
        course_name_th: "หลักสูตร อสม. มาตรฐาน",
        trained_year: "2568",
      },
    ],
    elearning: { courses: [] },
    ...overrides,
  };
}

function createFakeThaiPhcFetch(getFixtures: () => VolunteerFixture[]): typeof fetch {
  return async (input, init) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    const parsed = new URL(url);

    if (parsed.pathname === "/api/v1/auth/login/json" && method === "POST") {
      return Response.json({
        access_token: "fake-access-token",
        refresh_token: "fake-refresh-token",
        expires_in: 600,
      });
    }

    if (parsed.pathname === "/api/v1/lookups/subdistricts") {
      return Response.json({
        items: [
          { code: "540601", name_th: "บ้านหนุน", district_code: "5406", province_code: "54" },
          { code: "540602", name_th: "บ้านกลาง", district_code: "5406", province_code: "54" },
          { code: "540603", name_th: "ห้วยหม้าย", district_code: "5406", province_code: "54" },
          { code: "540604", name_th: "ทุ่งน้าว", district_code: "5406", province_code: "54" },
          { code: "540605", name_th: "หัวเมือง", district_code: "5406", province_code: "54" },
          { code: "540606", name_th: "สะเอียบ", district_code: "5406", province_code: "54" },
          { code: "540607", name_th: "แดนชุมพล", district_code: "5406", province_code: "54" },
          { code: "540608", name_th: "เตาปูน", district_code: "5406", province_code: "54" },
        ],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/health-services") {
      return Response.json({
        items: [
          {
            health_service_code: "GA0006419",
            health_service_name_th: "รพ.สต.บ้านหนุน",
            subdistrict_code: "540601",
            subdistrict_name_th: "บ้านหนุน",
            district_code: "5406",
            province_code: "54",
          },
          {
            health_service_code: "GA0006420",
            health_service_name_th: "รพ.สต.บ้านกลาง",
            subdistrict_code: "540602",
            subdistrict_name_th: "บ้านกลาง",
            district_code: "5406",
            province_code: "54",
          },
          {
            health_service_code: "GA0006421",
            health_service_name_th: "รพ.สต.ห้วยหม้าย",
            subdistrict_code: "540603",
            subdistrict_name_th: "ห้วยหม้าย",
            district_code: "5406",
            province_code: "54",
          },
        ],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/banks") {
      return Response.json({
        items: [
          {
            id: "478fa3bb-942d-4605-9cb6-db82d263ea05",
            code: "006",
            name_th: "ธนาคารกรุงไทย",
            name_en: "Krung Thai Bank",
            label: "ธนาคารกรุงไทย / Krung Thai Bank",
          },
        ],
      });
    }

    if (parsed.pathname.startsWith("/api/v1/lookups/")) {
      return Response.json({ items: [] });
    }

    if (parsed.pathname === "/api/v1/dashboard/assignments") {
      const fixtures = getFixtures();
      return Response.json({
        items: fixtures.map((f) => ({
          id: f.id,
          province_code: "54",
          district_code: "5406",
          subdistrict_code: f.subdistrictCode,
          updatedAt: f.updatedAt,
        })),
        pagination: { total: fixtures.length },
      });
    }

    if (parsed.pathname.startsWith("/api/v1/osm/")) {
      const osmId = decodeURIComponent(parsed.pathname.slice("/api/v1/osm/".length));
      const found = getFixtures().find((f) => f.id === osmId);
      if (!found) {
        return new Response("Not Found", { status: 404 });
      }
      return Response.json({ data: found.detail });
    }

    return new Response("Unhandled fake path", { status: 404 });
  };
}

function createWorkerEnv(db: LocalD1Harness["db"]): WorkerEnv {
  return {
    DB: db,
    APP_ENV: "local",
    LOCAL_DEV_AUTH_ENABLED: "true",
    LOCAL_DEV_OPERATOR_EMAIL: "auditor.song@moph.go.th",
    THAIPHC_USERNAME: "song-sync-user",
    THAIPHC_PASSWORD: "song-sync-password",
    THAIPHC_CLIENT_ID: "song-client-id",
    SYNC_SESSION_ENC_KEY: TEST_SYNC_ENC_KEY,
  };
}

async function runFullSync(
  app: ReturnType<typeof createApp>,
  env: WorkerEnv,
  mode: "INCREMENTAL" | "FULL_REFRESH" = "INCREMENTAL",
): Promise<PlanSyncResponse> {
  const planRes = await app.fetch(
    portalRequest("http://127.0.0.1/api/sync/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    }),
    env,
  );
  expect(planRes.status).toBe(200);
  const planned = (await planRes.json()) as PlanSyncResponse;

  let done = planned.done;
  while (!done) {
    const stepRes = await app.fetch(
      portalRequest(`http://127.0.0.1/api/sync/${planned.run.runId}/step`, {
        method: "POST",
      }),
      env,
    );
    expect(stepRes.status).toBe(200);
    const stepBody = (await stepRes.json()) as SyncStepResponse;
    done = stepBody.done;
  }

  return planned;
}

async function getDefectRows(db: LocalD1Harness["db"], osmId: string) {
  const res = await db
    .prepare(
      `SELECT osm_id, rule_code, severity, section, field_name, defect_reason,
              status, first_detected_at_utc, last_detected_at_utc, resolved_at_utc
       FROM quality_defects
       WHERE osm_id = ?
       ORDER BY rule_code ASC`,
    )
    .bind(osmId)
    .all<{
      osm_id: string;
      rule_code: QualityRuleCode;
      severity: "CRITICAL" | "WARNING";
      section: string;
      field_name: string;
      defect_reason: string;
      status: "OPEN" | "RESOLVED";
      first_detected_at_utc: string;
      last_detected_at_utc: string;
      resolved_at_utc: string | null;
    }>();
  return res.results;
}

describe("Seam 1 — Quality Rule Engine, Auto-Resolve Defects & GET /api/dashboard/summary", () => {
  let harness: LocalD1Harness;

  beforeEach(async () => {
    harness = await createLocalD1Harness();
  });

  afterEach(async () => {
    await harness.dispose();
  });

  it("evaluates all Critical and Warning rules during Manual Sync, enforces Thai citizen_id checksum & placeholders, and excludes optional fields", async () => {
    const fixedNowMs = Date.parse("2026-11-26T10:00:00.000Z");

    const fixtures: VolunteerFixture[] = [
      // 1. Completely CLEAN volunteer with all 5 optional fields null/empty/placeholder AND is_smartphone_owner=false (valid non-null) + 9-digit phone starting with 0
      {
        id: "osm-clean-001",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeCleanVolunteerDetail("osm-clean-001", VALID_CITIZEN_ID_1, {
          phone: "054531234",
          is_smartphone_owner: false,
          osm_showbbody: "0", // not eligible for allowance -> missing bank is allowed
          bank_id: null,
          bank_account_number: null,
          village_name: null,
          email: "",
          alley: "-",
          street: "none",
          profile_image: null,
        }),
      },
      // 2. Volunteer violating ALL required Tab 1.1 fields via missing, whitespace, placeholder, and malformed values + allowance-eligible ("1") missing bank
      {
        id: "osm-all-critical-002",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeCleanVolunteerDetail("osm-all-critical-002", "1100700000009", {
          // wrong check digit (expected 1, got 9)
          prefix_id: "   ",
          first_name: "-",
          last_name: "--",
          phone: "0000000000", // all-zero dummy phone
          gender: "unknown",
          birth_date: "2027-01-15", // future date relative to 2026-11-26
          marital_status: "none",
          volunteer_status: "n/a",
          occupation_id: "null",
          education_id: "",
          blood_type: "unknown",
          is_smartphone_owner: null,
          address_number: "000",
          village_no: "00",
          subdistrict_id: "   ",
          postal_code: "5412", // only 4 digits
          health_service_id: "-",
          osm_showbbody: "1",
          bank_id: "",
          bank_account_number: "0000000000",
        }),
      },
      // 3. Allowance-eligible ("2") with malformed citizen_id (12 digits), invalid calendar birth_date (1990-02-30), invalid phone prefix (1891234567), and all 3 Warning rules
      {
        id: "osm-warnings-and-edge-003",
        subdistrictCode: "540602",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeCleanVolunteerDetail("osm-warnings-and-edge-003", "110070000000", {
          subdistrict_id: "540602",
          health_service_id: "GA0006420",
          phone: "1891234567", // does not start with 0
          birth_date: "1990-02-30", // impossible calendar date
          postal_code: "00000", // all-zero postal code
          osm_showbbody: "2",
          bank_id: "006",
          bank_account_number: "   ",
          marital_status: "married",
          spouse: null,
          number_of_children: 2,
          children: [
            {
              order_of_children: 1,
              first_name: "บุตรคนที่หนึ่ง",
              last_name: "ใจดี",
            },
          ],
          trainings: [],
        }),
      },
      // 4. WARNING-only volunteer (all Critical rules pass, including valid citizen_id checksum, married with spouse, but number_of_children=1 with empty children and empty trainings)
      {
        id: "osm-warning-only-004",
        subdistrictCode: "540602",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeCleanVolunteerDetail("osm-warning-only-004", VALID_CITIZEN_ID_2, {
          subdistrict_id: "540602",
          health_service_id: "GA0006420",
          marital_status: "married",
          spouse: { first_name: "สมหญิง", last_name: "ใจดี" },
          number_of_children: 1,
          children: [],
          trainings: [],
        }),
      },
    ];

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures),
      now: () => fixedNowMs,
    });
    const env = createWorkerEnv(harness.db);

    await runFullSync(app, env);

    // 1. Clean volunteer has ZERO defects (optional fields excluded, smartphone=false accepted, non-allowance bank exempt)
    const cleanDefects = await getDefectRows(harness.db, "osm-clean-001");
    expect(cleanDefects).toEqual([]);

    // 2. Volunteer 2 has all 20 critical rules (18 Tab 1.1 + 2 allowance bank; province_id & district_id are enforced 54/5406 at ingestion)
    const allCriticalDefects = await getDefectRows(harness.db, "osm-all-critical-002");
    const criticalCodes = allCriticalDefects.map((d) => d.rule_code);
    expect(criticalCodes).toEqual([
      "CRITICAL_ADDRESS_NUMBER",
      "CRITICAL_BANK_ACCOUNT_NUMBER",
      "CRITICAL_BANK_ID",
      "CRITICAL_BIRTH_DATE",
      "CRITICAL_BLOOD_TYPE",
      "CRITICAL_CITIZEN_ID",
      "CRITICAL_EDUCATION_ID",
      "CRITICAL_FIRST_NAME",
      "CRITICAL_GENDER",
      "CRITICAL_HEALTH_SERVICE_ID",
      "CRITICAL_IS_SMARTPHONE_OWNER",
      "CRITICAL_LAST_NAME",
      "CRITICAL_MARITAL_STATUS",
      "CRITICAL_OCCUPATION_ID",
      "CRITICAL_PHONE",
      "CRITICAL_POSTAL_CODE",
      "CRITICAL_PREFIX_ID",
      "CRITICAL_SUBDISTRICT_ID",
      "CRITICAL_VILLAGE_NO",
      "CRITICAL_VOLUNTEER_STATUS",
    ]);
    expect(allCriticalDefects.every((d) => d.severity === "CRITICAL" && d.status === "OPEN")).toBe(
      true,
    );

    // 3. Volunteer 3 catches edge-case citizen_id, phone, invalid calendar date, all-zero postal code, allowance="2" bank_account_number, plus all 3 Warning rules
    const edgeDefects = await getDefectRows(harness.db, "osm-warnings-and-edge-003");
    expect(edgeDefects.map((d) => d.rule_code)).toEqual([
      "CRITICAL_BANK_ACCOUNT_NUMBER",
      "CRITICAL_BIRTH_DATE",
      "CRITICAL_CITIZEN_ID",
      "CRITICAL_PHONE",
      "CRITICAL_POSTAL_CODE",
      "WARNING_CHILDREN_MISMATCH",
      "WARNING_SPOUSE_MISSING",
      "WARNING_TRAININGS_EMPTY",
    ]);

    // 4. Volunteer 4 has ONLY Warning defects
    const warningOnlyDefects = await getDefectRows(harness.db, "osm-warning-only-004");
    expect(warningOnlyDefects.map((d) => d.rule_code)).toEqual([
      "WARNING_CHILDREN_MISMATCH",
      "WARNING_TRAININGS_EMPTY",
    ]);
    expect(warningOnlyDefects.every((d) => d.severity === "WARNING" && d.status === "OPEN")).toBe(
      true,
    );
  });

  it("auto-resolves cleared defects with resolved_at_utc, preserves first_detected_at_utc, and reopens regressed defects cleanly across syncs", async () => {
    let currentNowMs = Date.parse("2026-11-26T08:00:00.000Z");
    let fixtures: VolunteerFixture[] = [
      {
        id: "osm-lifecycle-001",
        subdistrictCode: "540601",
        updatedAt: "2026-11-26T07:55:00.000Z",
        detail: makeCleanVolunteerDetail("osm-lifecycle-001", VALID_CITIZEN_ID_3, {
          phone: "-",
          postal_code: "",
          trainings: [],
        }),
      },
    ];

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures),
      now: () => currentNowMs,
    });
    const env = createWorkerEnv(harness.db);

    // Run 1 (T1): phone, postal_code, trainings are OPEN
    await runFullSync(app, env);
    const t1Iso = new Date(currentNowMs).toISOString();
    const afterRun1 = await getDefectRows(harness.db, "osm-lifecycle-001");
    expect(afterRun1.map((d) => `${d.rule_code}:${d.status}`)).toEqual([
      "CRITICAL_PHONE:OPEN",
      "CRITICAL_POSTAL_CODE:OPEN",
      "WARNING_TRAININGS_EMPTY:OPEN",
    ]);
    expect(
      afterRun1.every((d) => d.first_detected_at_utc === t1Iso && d.resolved_at_utc === null),
    ).toBe(true);

    // Run 2 (T2): phone & trainings fixed upstream; postal_code still missing
    currentNowMs = Date.parse("2026-11-26T09:00:00.000Z");
    const t2Iso = new Date(currentNowMs).toISOString();
    fixtures = [
      {
        id: "osm-lifecycle-001",
        subdistrictCode: "540601",
        updatedAt: "2026-11-26T08:55:00.000Z",
        detail: makeCleanVolunteerDetail("osm-lifecycle-001", VALID_CITIZEN_ID_3, {
          phone: "0891112233",
          postal_code: "",
        }),
      },
    ];
    await runFullSync(app, env);

    const afterRun2 = await getDefectRows(harness.db, "osm-lifecycle-001");
    const byCode2 = new Map(afterRun2.map((d) => [d.rule_code, d]));
    expect(byCode2.get("CRITICAL_PHONE")).toMatchObject({
      status: "RESOLVED",
      first_detected_at_utc: t1Iso,
      resolved_at_utc: t2Iso,
    });
    expect(byCode2.get("WARNING_TRAININGS_EMPTY")).toMatchObject({
      status: "RESOLVED",
      first_detected_at_utc: t1Iso,
      resolved_at_utc: t2Iso,
    });
    expect(byCode2.get("CRITICAL_POSTAL_CODE")).toMatchObject({
      status: "OPEN",
      first_detected_at_utc: t1Iso,
      last_detected_at_utc: t2Iso,
      resolved_at_utc: null,
    });

    // Run 3 (T3): phone regresses to invalid dummy value; postal_code fixed; trainings remains resolved
    currentNowMs = Date.parse("2026-11-26T10:00:00.000Z");
    const t3Iso = new Date(currentNowMs).toISOString();
    fixtures = [
      {
        id: "osm-lifecycle-001",
        subdistrictCode: "540601",
        updatedAt: "2026-11-26T09:55:00.000Z",
        detail: makeCleanVolunteerDetail("osm-lifecycle-001", VALID_CITIZEN_ID_3, {
          phone: "0999999999", // repeated dummy digits -> regressed
          postal_code: "54120",
        }),
      },
    ];
    await runFullSync(app, env);

    const afterRun3 = await getDefectRows(harness.db, "osm-lifecycle-001");
    const byCode3 = new Map(afterRun3.map((d) => [d.rule_code, d]));
    expect(byCode3.get("CRITICAL_PHONE")).toMatchObject({
      status: "OPEN",
      first_detected_at_utc: t1Iso, // original first detection preserved
      last_detected_at_utc: t3Iso,
      resolved_at_utc: null,
    });
    expect(byCode3.get("CRITICAL_POSTAL_CODE")).toMatchObject({
      status: "RESOLVED",
      first_detected_at_utc: t1Iso,
      resolved_at_utc: t3Iso,
    });
    expect(byCode3.get("WARNING_TRAININGS_EMPTY")).toMatchObject({
      status: "RESOLVED",
      first_detected_at_utc: t1Iso,
      resolved_at_utc: t2Iso, // already-resolved timestamp preserved
    });

    // Run 4 (T4): ALL remaining defects fixed -> exercises defects.length === 0 auto-resolve branch
    currentNowMs = Date.parse("2026-11-26T11:00:00.000Z");
    const t4Iso = new Date(currentNowMs).toISOString();
    fixtures = [
      {
        id: "osm-lifecycle-001",
        subdistrictCode: "540601",
        updatedAt: "2026-11-26T10:55:00.000Z",
        detail: makeCleanVolunteerDetail("osm-lifecycle-001", VALID_CITIZEN_ID_3, {
          phone: "0891112233",
          postal_code: "54120",
        }),
      },
    ];
    await runFullSync(app, env);

    const afterRun4 = await getDefectRows(harness.db, "osm-lifecycle-001");
    expect(afterRun4.every((d) => d.status === "RESOLVED")).toBe(true);
    const byCode4 = new Map(afterRun4.map((d) => [d.rule_code, d]));
    expect(byCode4.get("CRITICAL_PHONE")).toMatchObject({
      status: "RESOLVED",
      first_detected_at_utc: t1Iso,
      resolved_at_utc: t4Iso,
    });
    expect(byCode4.get("CRITICAL_POSTAL_CODE")?.resolved_at_utc).toBe(t3Iso);
    expect(byCode4.get("WARNING_TRAININGS_EMPTY")?.resolved_at_utc).toBe(t2Iso);
  });

  it("returns empty first-run summary before initial backfill and accurate KPIs, Top Missing Fields, 8 subdistricts, pinned Unassigned health-service, and filtered summaries after sync", async () => {
    let currentNowMs = Date.parse("2026-11-26T09:00:00.000Z");
    let fixtures: VolunteerFixture[] = [
      // 1. 540601 / GA0006419 -> CLEAN
      {
        id: "osm-dash-001",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeCleanVolunteerDetail("osm-dash-001", VALID_CITIZEN_ID_1, {
          subdistrict_id: "540601",
          health_service_id: "GA0006419",
        }),
      },
      // 2. 540601 / Unassigned -> CRITICAL (missing health_service_id & postal_code) + WARNING (empty trainings) -> counted as CRITICAL
      {
        id: "osm-dash-002",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeCleanVolunteerDetail("osm-dash-002", VALID_CITIZEN_ID_2, {
          subdistrict_id: "540601",
          health_service_id: null,
          postal_code: "",
          trainings: [],
        }),
      },
      // 3. 540602 / GA0006420 -> CRITICAL (missing postal_code & phone)
      {
        id: "osm-dash-003",
        subdistrictCode: "540602",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeCleanVolunteerDetail("osm-dash-003", VALID_CITIZEN_ID_3, {
          subdistrict_id: "540602",
          health_service_id: "GA0006420",
          postal_code: "-",
          phone: "",
        }),
      },
      // 4. 540602 / GA0006420 -> WARNING-only (empty trainings)
      {
        id: "osm-dash-004",
        subdistrictCode: "540602",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeCleanVolunteerDetail("osm-dash-004", VALID_CITIZEN_ID_4, {
          subdistrict_id: "540602",
          health_service_id: "GA0006420",
          trainings: [],
        }),
      },
      // 5. 540601 / GA0006419 -> Will disappear on Run 2 to become MISSING_IN_SOURCE
      {
        id: "osm-dash-005",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeCleanVolunteerDetail("osm-dash-005", VALID_CITIZEN_ID_5, {
          subdistrict_id: "540601",
          health_service_id: "GA0006419",
          postal_code: "",
        }),
      },
    ];

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures),
      now: () => currentNowMs,
    });
    const env = createWorkerEnv(harness.db);

    // Before any sync: empty first-run summary
    const emptyRes = await app.fetch(portalRequest("http://127.0.0.1/api/dashboard/summary"), env);
    expect(emptyRes.status).toBe(200);
    const emptyBody = (await emptyRes.json()) as DashboardSummaryResponse;
    expect(emptyBody.hasData).toBe(false);
    expect(emptyBody.totalDistrictProfiles).toBe(0);
    expect(emptyBody.kpis.activeTotal).toBe(0);
    expect(emptyBody.subdistricts).toHaveLength(8);
    expect(emptyBody.topMissingFields).toEqual([]);
    expect(emptyBody.healthServices).toEqual([]);
    expect(emptyBody.lastSync).toBeNull();

    // Run 1 syncs all 5
    await runFullSync(app, env);

    // Run 2 removes osm-dash-005 so it becomes MISSING_IN_SOURCE
    currentNowMs = Date.parse("2026-11-26T10:00:00.000Z");
    fixtures = fixtures.slice(0, 4);
    await runFullSync(app, env);

    // Full district summary
    const summaryRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/dashboard/summary"),
      env,
    );
    expect(summaryRes.status).toBe(200);
    const summary = (await summaryRes.json()) as DashboardSummaryResponse;

    expect(summary.hasData).toBe(true);
    expect(summary.totalDistrictProfiles).toBe(5);
    expect(summary.lastSync?.status).toBe("COMPLETED");
    expect(summary.kpis).toEqual({
      activeTotal: 4,
      cleanCount: 1,
      cleanPercent: 25,
      criticalCount: 2,
      criticalPercent: 50,
      warningOnlyCount: 1,
      warningOnlyPercent: 25,
      missingInSourceCount: 1,
    });

    // Top missing fields (ACTIVE volunteers only -> osm-dash-005's postal_code defect is excluded from ACTIVE rankings!)
    // postal_code: 2 (dash-002, dash-003), trainings: 2 (dash-002, dash-004), health_service_id: 1, phone: 1
    // Tie-breaker: CRITICAL before WARNING
    expect(
      summary.topMissingFields.map((f) => [f.ruleCode, f.affectedCount, f.affectedPercent]),
    ).toEqual([
      ["CRITICAL_POSTAL_CODE", 2, 50],
      ["WARNING_TRAININGS_EMPTY", 2, 50],
      ["CRITICAL_HEALTH_SERVICE_ID", 1, 25],
      ["CRITICAL_PHONE", 1, 25],
    ]);

    // Always 8 subdistricts in canonical Song order
    expect(summary.subdistricts).toHaveLength(8);
    expect(summary.subdistricts[0]).toEqual({
      subdistrictCode: "540601",
      subdistrictNameTh: "บ้านหนุน",
      activeTotal: 2,
      cleanCount: 1,
      cleanPercent: 50,
      criticalCount: 1,
      warningOnlyCount: 0,
      missingInSourceCount: 1,
    });
    expect(summary.subdistricts[1]).toEqual({
      subdistrictCode: "540602",
      subdistrictNameTh: "บ้านกลาง",
      activeTotal: 2,
      cleanCount: 0,
      cleanPercent: 0,
      criticalCount: 1,
      warningOnlyCount: 1,
      missingInSourceCount: 0,
    });

    // Health services: Unassigned MUST be pinned first, followed by assigned facilities including 0-volunteer district lookups
    expect(summary.healthServices[0]).toMatchObject({
      healthServiceCode: UNASSIGNED_HEALTH_SERVICE_CODE,
      isUnassigned: true,
      activeTotal: 1,
      criticalCount: 1,
    });
    expect(summary.healthServices.map((h) => h.healthServiceCode)).toEqual([
      UNASSIGNED_HEALTH_SERVICE_CODE,
      "GA0006420",
      "GA0006419",
      "GA0006421",
    ]);
    expect(summary.healthServices[3]).toMatchObject({
      healthServiceCode: "GA0006421",
      healthServiceNameTh: "รพ.สต.ห้วยหม้าย",
      activeTotal: 0,
      cleanPercent: 0,
    });

    // Filter by subdistrict=540602
    const subRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/dashboard/summary?subdistrict=540602"),
      env,
    );
    expect(subRes.status).toBe(200);
    const subSummary = (await subRes.json()) as DashboardSummaryResponse;
    expect(subSummary.filters).toEqual({ subdistrictCode: "540602", healthServiceCode: null });
    expect(subSummary.kpis).toEqual({
      activeTotal: 2,
      cleanCount: 0,
      cleanPercent: 0,
      criticalCount: 1,
      criticalPercent: 50,
      warningOnlyCount: 1,
      warningOnlyPercent: 50,
      missingInSourceCount: 0,
    });
    expect(subSummary.healthServices.map((h) => h.healthServiceCode)).toEqual(["GA0006420"]);

    // Filter by healthService=UNASSIGNED
    const unassignedRes = await app.fetch(
      portalRequest(
        `http://127.0.0.1/api/dashboard/summary?healthService=${UNASSIGNED_HEALTH_SERVICE_CODE}`,
      ),
      env,
    );
    expect(unassignedRes.status).toBe(200);
    const unassignedSummary = (await unassignedRes.json()) as DashboardSummaryResponse;
    expect(unassignedSummary.kpis.activeTotal).toBe(1);
    expect(unassignedSummary.kpis.criticalCount).toBe(1);
    expect(unassignedSummary.healthServices.map((h) => h.healthServiceCode)).toEqual([
      UNASSIGNED_HEALTH_SERVICE_CODE,
    ]);

    // Invalid subdistrict returns 400
    const badRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/dashboard/summary?subdistrict=999999"),
      env,
    );
    expect(badRes.status).toBe(400);
    const badBody = (await badRes.json()) as { error: { code: string } };
    expect(badBody.error.code).toBe("INVALID_SUBDISTRICT_CODE");
  });

  it("verifies Thai citizen_id mod-11 checksum edge cases (remainder 0 -> 1, remainder 1 -> 0) and pure Quality Rule checks for province_id & district_id", () => {
    // mod 11 = 0 -> (11 - 0) % 10 = 1
    expect(isValidThaiCitizenId("1100700000001")).toBe(true);
    expect(isValidThaiCitizenId("1100700000000")).toBe(false);
    // mod 11 = 1 -> (11 - 1) % 10 = 0
    expect(isValidThaiCitizenId("1540600000030")).toBe(true);
    expect(isValidThaiCitizenId("1540600000039")).toBe(false);
    // All-zero, repeated digits, wrong lengths, non-digits
    expect(isValidThaiCitizenId("0000000000000")).toBe(false);
    expect(isValidThaiCitizenId("1111111111111")).toBe(false);
    expect(isValidThaiCitizenId("110070000000")).toBe(false);
    expect(isValidThaiCitizenId("11007000000012")).toBe(false);
    expect(isValidThaiCitizenId("110070000000X")).toBe(false);

    const defects = evaluateVolunteerQuality(
      {
        citizenId: VALID_CITIZEN_ID_1,
        prefixId: "01",
        firstName: "สมชาย",
        lastName: "ใจดี",
        phone: "0800000000", // common Thai dummy mobile
        gender: "male",
        birthDate: "1985-04-12 garbage", // trailing garbage must be rejected
        maritalStatus: "single",
        numberOfChildren: 0,
        volunteerStatus: "already_volunteer",
        occupationId: "occ-01",
        educationId: "edu-01",
        bloodType: "O",
        isSmartphoneOwner: 1,
        addressNumber: "12/3",
        villageNo: "01",
        provinceId: "",
        districtId: "-",
        subdistrictId: "540601",
        postalCode: "54120",
        healthServiceId: "GA0006419",
        osmShowbbody: "0",
        bankId: null,
        bankAccountNumber: null,
        spouse: null,
        children: [],
        trainings: [
          {
            recordId: "t1",
            courseId: "c1",
            courseNameTh: "มาตรฐาน",
            legacyCode: null,
            trainedYear: "2567",
            topic: null,
            channel: null,
            elearningCourseKey: null,
          },
        ],
      },
      Date.parse("2026-11-26T10:00:00.000Z"),
    );

    expect(defects.map((d) => d.ruleCode)).toEqual([
      "CRITICAL_PHONE",
      "CRITICAL_BIRTH_DATE",
      "CRITICAL_PROVINCE_ID",
      "CRITICAL_DISTRICT_ID",
    ]);
  });

  it("keys lookup_banks by UUID (purging stale 3-digit codes), reads elearning course key, and flags blood_type='other' and non-already_volunteer status as WARNING", async () => {
    const fixedNowMs = Date.parse("2026-11-26T12:00:00.000Z");
    const bankUuid = "478fa3bb-942d-4605-9cb6-db82d263ea05";

    // Seed a legacy stale 3-digit bank code row as previously synced in staging
    await harness.db
      .prepare(
        `INSERT INTO lookup_banks (code, name_th, name_en, label, raw_json, synced_at_utc)
         VALUES ('006', 'ธนาคารกรุงไทย', 'Krung Thai Bank', 'เก่า', '{}', '2026-11-20T00:00:00.000Z')`,
      )
      .run();

    const fixtures: VolunteerFixture[] = [
      {
        id: "osm-live-data-001",
        subdistrictCode: "540601",
        updatedAt: "2026-11-26T11:55:00.000Z",
        detail: makeCleanVolunteerDetail("osm-live-data-001", VALID_CITIZEN_ID_1, {
          bank_id: bankUuid,
          blood_type: "other",
          volunteer_status: "wants_to_be_volunteer",
          elearning_trainings: {
            courses: [
              {
                key: "std-2550",
                label: "หลักสูตรมาตรฐาน อสม. ปี 2550",
              },
            ],
          },
          elearning: undefined,
        }),
      },
      {
        id: "osm-live-data-002",
        subdistrictCode: "540601",
        updatedAt: "2026-11-26T11:55:00.000Z",
        detail: makeCleanVolunteerDetail("osm-live-data-002", VALID_CITIZEN_ID_2, {
          bank_id: bankUuid,
          blood_type: "O",
          volunteer_status: "not_interested",
        }),
      },
    ];

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures),
      now: () => fixedNowMs,
    });
    const env = createWorkerEnv(harness.db);

    await runFullSync(app, env);

    // 1. lookup_banks now uses UUID key and purges legacy 3-digit "006" row, joining 100% with osm_profiles.bank_id
    const bankRows = await harness.db
      .prepare("SELECT code, name_th FROM lookup_banks ORDER BY code ASC")
      .all<{ code: string; name_th: string }>();
    expect(bankRows.results).toEqual([{ code: bankUuid, name_th: "ธนาคารกรุงไทย" }]);

    const unmatchedBankRow = await harness.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM osm_profiles p
         WHERE p.bank_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM lookup_banks l WHERE l.code = p.bank_id)`,
      )
      .first<{ cnt: number }>();
    expect(unmatchedBankRow?.cnt).toBe(0);

    // 2. elearning course captures real "key" ahead of fallback "course-1"
    const elearningRow = await harness.db
      .prepare("SELECT course_key, label FROM osm_elearning_courses WHERE osm_id = ?")
      .bind("osm-live-data-001")
      .first<{ course_key: string; label: string }>();
    expect(elearningRow).toEqual({
      course_key: "std-2550",
      label: "หลักสูตรมาตรฐาน อสม. ปี 2550",
    });

    // 3. blood_type='other' and volunteer_status!='already_volunteer' emit WARNING defects
    const defects1 = await getDefectRows(harness.db, "osm-live-data-001");
    expect(defects1.map((d) => `${d.rule_code}:${d.severity}:${d.defect_reason}`)).toEqual([
      "WARNING_BLOOD_TYPE_OTHER:WARNING:BLOOD_TYPE_OTHER",
      "WARNING_VOLUNTEER_STATUS_MISMATCH:WARNING:NON_ACTIVE_VOLUNTEER_STATUS",
    ]);

    const defects2 = await getDefectRows(harness.db, "osm-live-data-002");
    expect(defects2.map((d) => `${d.rule_code}:${d.severity}:${d.defect_reason}`)).toEqual([
      "WARNING_VOLUNTEER_STATUS_MISMATCH:WARNING:NON_ACTIVE_VOLUNTEER_STATUS",
    ]);
  });
});
