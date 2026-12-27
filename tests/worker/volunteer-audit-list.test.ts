import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  UNASSIGNED_HEALTH_SERVICE_CODE,
  UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
  type PlanSyncResponse,
  type SyncStepResponse,
  type VolunteerListResponse,
} from "../../shared/contracts.ts";
import { createApp } from "../../worker/app.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const TEST_SYNC_ENC_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";

// Independently verified Thai 13-digit national IDs (mod-11 checksum valid):
const CITIZEN_ID_A = "1540600000013"; // masked -> 1-5406-xxxxx-xx-x
const CITIZEN_ID_B = "1540600000021"; // masked -> 1-5406-xxxxx-xx-x
const CITIZEN_ID_C = "3540600000044"; // masked -> 3-5406-xxxxx-xx-x
const CITIZEN_ID_MALFORMED = "154069999999"; // 12 digits (invalid)
const BANK_ACCOUNT_SECRET_A = "0987654321";
const BANK_ACCOUNT_SECRET_B = "9876543210";

interface VolunteerFixture {
  id: string;
  subdistrictCode: string;
  updatedAt: string;
  detail: Record<string, unknown>;
}

function makeVolunteerDetail(
  id: string,
  citizenId: string | null,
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
    bank_id: "478fa3bb-942d-4605-9cb6-db82d263ea05",
    bank_account_number: BANK_ACCOUNT_SECRET_A,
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
        ],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/villages") {
      return Response.json({
        items: [
          {
            code: "540601001",
            village_code: "54060101",
            name_th: "บ้านหนุนเหนือ",
            village_no: "1",
            subdistrict_code: "540601",
            district_code: "5406",
            province_code: "54",
          },
          {
            code: "540601002",
            village_code: "54060102",
            name_th: "บ้านหนุนใต้",
            village_no: "2",
            subdistrict_code: "540601",
            district_code: "5406",
            province_code: "54",
          },
          {
            code: "540602003",
            village_code: "54060203",
            name_th: "บ้านกลางใหม่",
            village_no: "3",
            subdistrict_code: "540602",
            district_code: "5406",
            province_code: "54",
          },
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
        ],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/prefixes") {
      return Response.json({
        items: [
          { code: "01", name_th: "นาย" },
          { code: "02", name_th: "นาง" },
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

async function runSync(app: ReturnType<typeof createApp>, env: WorkerEnv): Promise<void> {
  const planRes = await app.fetch(
    portalRequest("http://127.0.0.1/api/sync/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "INCREMENTAL" }),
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
}

describe("Seam 1 — GET /api/volunteers (Pagination, Masking, Labels & Filters)", () => {
  let harness: LocalD1Harness;

  beforeEach(async () => {
    harness = await createLocalD1Harness();
  });

  afterEach(async () => {
    await harness.dispose();
  });

  it("returns paginated volunteer audit rows with server-side masked citizen_id, resolved Thai labels, open defect summaries, and zero unmasked PII leakage", async () => {
    const fixtures: VolunteerFixture[] = [
      {
        id: "osm-0001",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerDetail("osm-0001", CITIZEN_ID_A, {
          osm_code: "0054060001",
          full_name: "นายสมชาย ใจดี",
          subdistrict_id: "540601",
          village_no: "01",
          village_code: "540601001",
          health_service_id: "GA0006419",
          bank_account_number: BANK_ACCOUNT_SECRET_A,
          osm_showbbody: "1",
        }),
      },
      {
        id: "osm-0002",
        subdistrictCode: "540602",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerDetail("osm-0002", CITIZEN_ID_B, {
          osm_code: "0054060002",
          prefix_id: "02",
          first_name: "มาลี",
          last_name: "ศรีสุข",
          full_name: "นางมาลี ศรีสุข",
          subdistrict_id: "540602",
          village_no: "03",
          village_code: "540602003",
          health_service_id: null,
          postal_code: "",
          phone: "0000000000",
          bank_account_number: BANK_ACCOUNT_SECRET_B,
          osm_showbbody: "2",
          trainings: [],
        }),
      },
      {
        id: "osm-0003",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerDetail("osm-0003", CITIZEN_ID_MALFORMED, {
          osm_code: "0054060003",
          first_name: "วิชัย",
          last_name: "รักษ์ดี",
          full_name: null, // tests composed prefix + first_name + last_name fallback
          subdistrict_id: "540601",
          village_no: "02",
          village_code: "540601002",
          health_service_id: "GA0006419",
          osm_showbbody: "0",
          bank_id: null,
          bank_account_number: null,
        }),
      },
      {
        id: "osm-0004",
        subdistrictCode: "540602",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerDetail("osm-0004", CITIZEN_ID_C, {
          osm_code: "0054060004",
          full_name: "นางสาวปราณี แก้วใส",
          subdistrict_id: "540602",
          village_no: "03",
          village_code: "540602003",
          health_service_id: "GA0006420",
          osm_showbbody: "1",
          trainings: [],
        }),
      },
    ];

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures),
      now: () => Date.parse("2026-11-26T10:00:00.000Z"),
    });
    const env = createWorkerEnv(harness.db);

    await runSync(app, env);

    const res = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers?page=1&pageSize=25"),
      env,
    );
    expect(res.status).toBe(200);

    const rawText = await res.text();
    // Strict default masking: raw citizen IDs (including malformed) and bank accounts MUST NEVER appear
    expect(rawText).not.toContain(CITIZEN_ID_A);
    expect(rawText).not.toContain(CITIZEN_ID_B);
    expect(rawText).not.toContain(CITIZEN_ID_C);
    expect(rawText).not.toContain(CITIZEN_ID_MALFORMED);
    expect(rawText).not.toContain(BANK_ACCOUNT_SECRET_A);
    expect(rawText).not.toContain(BANK_ACCOUNT_SECRET_B);
    expect(rawText).not.toContain("bankAccountNumber");
    expect(rawText).not.toContain("bank_account_number");

    const body = JSON.parse(rawText) as VolunteerListResponse;
    expect(body.pagination).toEqual({
      page: 1,
      pageSize: 25,
      total: 4,
      totalPages: 1,
      districtTotal: 4,
    });
    expect(body.items).toHaveLength(4);

    // Ordering: CRITICAL (most open critical first) -> WARNING -> CLEAN
    expect(body.items.map((item) => item.osmId)).toEqual([
      "osm-0002",
      "osm-0003",
      "osm-0004",
      "osm-0001",
    ]);

    // Check CRITICAL unassigned row (osm-0002)
    expect(body.items[0]).toMatchObject({
      osmId: "osm-0002",
      osmCode: "0054060002",
      fullName: "นางมาลี ศรีสุข",
      citizenIdMasked: "1-5406-xxxxx-xx-x",
      subdistrictCode: "540602",
      subdistrictNameTh: "บ้านกลาง",
      villageNo: "03",
      villageNameTh: "บ้านกลางใหม่",
      healthServiceCode: UNASSIGNED_HEALTH_SERVICE_CODE,
      healthServiceNameTh: UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
      isHealthServiceUnassigned: true,
      presenceStatus: "ACTIVE",
      allowanceStatus: "2",
      severity: "CRITICAL",
      openCriticalCount: 3,
      openWarningCount: 1,
      latestNote: null,
    });
    expect(body.items[0]?.openDefects.map((d) => d.ruleCode)).toEqual([
      "CRITICAL_HEALTH_SERVICE_ID",
      "CRITICAL_PHONE",
      "CRITICAL_POSTAL_CODE",
      "WARNING_TRAININGS_EMPTY",
    ]);

    // Check malformed citizen_id row (osm-0003) -> masked safely & composed Thai full name
    expect(body.items[1]).toMatchObject({
      osmId: "osm-0003",
      fullName: "นายวิชัย รักษ์ดี",
      citizenIdMasked: "x-xxxx-xxxxx-xx-x",
      subdistrictNameTh: "บ้านหนุน",
      villageNameTh: "บ้านหนุนใต้",
      healthServiceCode: "GA0006419",
      healthServiceNameTh: "รพ.สต.บ้านหนุน",
      isHealthServiceUnassigned: false,
      allowanceStatus: "0",
      severity: "CRITICAL",
      openCriticalCount: 1,
      openWarningCount: 0,
    });

    // Check WARNING-only row (osm-0004)
    expect(body.items[2]).toMatchObject({
      osmId: "osm-0004",
      citizenIdMasked: "3-5406-xxxxx-xx-x",
      healthServiceNameTh: "รพ.สต.บ้านกลาง",
      severity: "WARNING",
      openCriticalCount: 0,
      openWarningCount: 1,
    });

    // Check CLEAN row (osm-0001)
    expect(body.items[3]).toMatchObject({
      osmId: "osm-0001",
      citizenIdMasked: "1-5406-xxxxx-xx-x",
      subdistrictNameTh: "บ้านหนุน",
      villageNameTh: "บ้านหนุนเหนือ",
      healthServiceNameTh: "รพ.สต.บ้านหนุน",
      severity: "CLEAN",
      openCriticalCount: 0,
      openWarningCount: 0,
      openDefects: [],
    });
  });

  it("enforces pagination boundaries across 25 / 50 / 100 page sizes and rejects invalid pagination params", async () => {
    const fixtures: VolunteerFixture[] = Array.from({ length: 28 }, (_, index) => {
      const seq = String(index + 1).padStart(4, "0");
      return {
        id: `osm-pg-${seq}`,
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerDetail(`osm-pg-${seq}`, CITIZEN_ID_A, {
          osm_code: `005406${seq}`,
          full_name: `นายทดสอบ ลำดับ${seq}`,
        }),
      };
    });

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures),
      now: () => Date.parse("2026-11-26T10:00:00.000Z"),
    });
    const env = createWorkerEnv(harness.db);

    await runSync(app, env);

    // Page 1 of 2 (pageSize=25) -> 25 items
    const p1Res = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers?page=1&pageSize=25"),
      env,
    );
    expect(p1Res.status).toBe(200);
    const p1 = (await p1Res.json()) as VolunteerListResponse;
    expect(p1.items).toHaveLength(25);
    expect(p1.pagination).toEqual({
      page: 1,
      pageSize: 25,
      total: 28,
      totalPages: 2,
      districtTotal: 28,
    });

    // Page 2 of 2 (pageSize=25) -> remaining 3 items, disjoint from page 1
    const p2Res = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers?page=2&pageSize=25"),
      env,
    );
    expect(p2Res.status).toBe(200);
    const p2 = (await p2Res.json()) as VolunteerListResponse;
    expect(p2.items).toHaveLength(3);
    const p1Ids = new Set(p1.items.map((i) => i.osmId));
    expect(p2.items.every((i) => !p1Ids.has(i.osmId))).toBe(true);

    // Page beyond totalPages -> empty items with consistent totals
    const p3Res = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers?page=3&pageSize=25"),
      env,
    );
    expect(p3Res.status).toBe(200);
    const p3 = (await p3Res.json()) as VolunteerListResponse;
    expect(p3.items).toEqual([]);
    expect(p3.pagination.total).toBe(28);
    expect(p3.pagination.totalPages).toBe(2);

    // pageSize=50 & pageSize=100 return all 28 on page 1
    const p50Res = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers?page=1&pageSize=50"),
      env,
    );
    expect(p50Res.status).toBe(200);
    const p50 = (await p50Res.json()) as VolunteerListResponse;
    expect(p50.items).toHaveLength(28);
    expect(p50.pagination.totalPages).toBe(1);

    const p100Res = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers?page=1&pageSize=100"),
      env,
    );
    expect(p100Res.status).toBe(200);
    const p100 = (await p100Res.json()) as VolunteerListResponse;
    expect(p100.items).toHaveLength(28);

    // Invalid pageSize or page -> 400
    const badSizeRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers?pageSize=30"),
      env,
    );
    expect(badSizeRes.status).toBe(400);

    const badPageRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers?page=0"),
      env,
    );
    expect(badPageRes.status).toBe(400);
  });

  it("supports every combinable filter (subdistrict, village, healthService, severity, ruleCode, presenceStatus, allowanceStatus, hasNote, and q) without leaking raw PII", async () => {
    let fixtures: VolunteerFixture[] = [
      // 1. 540601 / village 01 / GA0006419 / CLEAN / allowance=1 / ACTIVE / has 2 notes -> latest note returned
      {
        id: "osm-flt-001",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerDetail("osm-flt-001", CITIZEN_ID_A, {
          osm_code: "0054061001",
          first_name: "สมชาย",
          last_name: "ใจดี",
          full_name: "นายสมชาย ใจดี",
          subdistrict_id: "540601",
          village_no: "01",
          village_code: "540601001",
          health_service_id: "GA0006419",
          osm_showbbody: "1",
        }),
      },
      // 2. 540601 / village 02 / UNASSIGNED / CRITICAL (health_service_id + postal_code) / allowance=2 / ACTIVE / has 1 note
      {
        id: "osm-flt-002",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerDetail("osm-flt-002", CITIZEN_ID_B, {
          osm_code: "0054061002",
          first_name: "มาลี",
          last_name: "บ้านหนุน",
          full_name: "นางมาลี บ้านหนุน",
          subdistrict_id: "540601",
          village_no: "2",
          village_code: "540601002",
          health_service_id: null,
          postal_code: "",
          osm_showbbody: "2",
        }),
      },
      // 3. 540602 / village 03 / GA0006420 / WARNING-only (trainings empty) / allowance=0 / ACTIVE / no note
      {
        id: "osm-flt-003",
        subdistrictCode: "540602",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerDetail("osm-flt-003", CITIZEN_ID_C, {
          osm_code: "0054062003",
          first_name: "ปราณี",
          last_name: "แก้วใส",
          full_name: "นางสาวปราณี แก้วใส",
          subdistrict_id: "540602",
          village_no: "03",
          village_code: "540602003",
          health_service_id: "GA0006420",
          osm_showbbody: "0",
          bank_id: null,
          bank_account_number: null,
          trainings: [],
        }),
      },
      // 4. 540602 / village 03 / GA0006420 / CRITICAL (phone) / allowance=null (normalized to "0") / will become MISSING_IN_SOURCE
      {
        id: "osm-flt-004",
        subdistrictCode: "540602",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerDetail("osm-flt-004", "1100700000001", {
          osm_code: "0054062004",
          first_name: "สุชาติ",
          last_name: "หายไป",
          full_name: "นายสุชาติ หายไป",
          subdistrict_id: "540602",
          village_no: "03",
          village_code: "540602003",
          health_service_id: "GA0006420",
          phone: "",
          osm_showbbody: null,
          bank_id: null,
          bank_account_number: null,
        }),
      },
    ];

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures),
      now: () => Date.parse("2026-11-26T10:00:00.000Z"),
    });
    const env = createWorkerEnv(harness.db);

    // Sync 1: all 4 synced
    await runSync(app, env);
    // Sync 2: remove osm-flt-004 so it becomes MISSING_IN_SOURCE
    fixtures = fixtures.slice(0, 3);
    await runSync(app, env);

    // Insert tracking notes (2 notes on osm-flt-001 to verify latest-note selection, 1 on osm-flt-002)
    await harness.db.batch([
      harness.db
        .prepare(
          `INSERT INTO tracking_notes (osm_id, follow_up_status, note_text, author_email, created_at_utc, updated_at_utc)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          "osm-flt-001",
          "NOTIFIED_FACILITY",
          "แจ้ง รพ.สต. ครั้งแรก",
          "officer1@moph.go.th",
          "2026-11-25T08:00:00.000Z",
          "2026-11-25T08:00:00.000Z",
        ),
      harness.db
        .prepare(
          `INSERT INTO tracking_notes (osm_id, follow_up_status, note_text, author_email, created_at_utc, updated_at_utc)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          "osm-flt-001",
          "AWAITING_SYNC_VERIFY",
          "รพ.สต. แจ้งว่าแก้ไขแล้ว รอซิงก์ยืนยัน",
          "officer2@moph.go.th",
          "2026-11-26T09:00:00.000Z",
          "2026-11-26T09:30:00.000Z",
        ),
      harness.db
        .prepare(
          `INSERT INTO tracking_notes (osm_id, follow_up_status, note_text, author_email, created_at_utc, updated_at_utc)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          "osm-flt-002",
          "FACILITY_FIXING",
          "กำลังตรวจสอบหน่วยบริการ",
          "officer1@moph.go.th",
          "2026-11-26T08:00:00.000Z",
          "2026-11-26T08:00:00.000Z",
        ),
    ]);

    const fetchIds = async (
      qs: string,
    ): Promise<{ ids: string[]; body: VolunteerListResponse }> => {
      const res = await app.fetch(portalRequest(`http://127.0.0.1/api/volunteers?${qs}`), env);
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).not.toContain(CITIZEN_ID_A);
      expect(text).not.toContain(CITIZEN_ID_B);
      expect(text).not.toContain(CITIZEN_ID_C);
      expect(text).not.toContain("1100700000001");
      expect(text).not.toContain(BANK_ACCOUNT_SECRET_A);
      const body = JSON.parse(text) as VolunteerListResponse;
      return { ids: body.items.map((i) => i.osmId), body };
    };

    // Subdistrict + zero-padding-insensitive village filter ("02" matches stored "2", and "1" matches stored "01")
    expect((await fetchIds("subdistrict=540601&village=02")).ids).toEqual(["osm-flt-002"]);
    expect((await fetchIds("subdistrict=540601&village=1")).ids).toEqual(["osm-flt-001"]);

    // Health service filter (including UNASSIGNED)
    expect((await fetchIds(`healthService=${UNASSIGNED_HEALTH_SERVICE_CODE}`)).ids).toEqual([
      "osm-flt-002",
    ]);
    expect((await fetchIds("healthService=GA0006420")).ids).toEqual(["osm-flt-004", "osm-flt-003"]);

    // Severity filter (CRITICAL / WARNING / CLEAN)
    expect((await fetchIds("severity=CRITICAL")).ids).toEqual(["osm-flt-002", "osm-flt-004"]);
    expect((await fetchIds("severity=WARNING")).ids).toEqual(["osm-flt-003"]);
    expect((await fetchIds("severity=CLEAN")).ids).toEqual(["osm-flt-001"]);

    // Specific ruleCode filter
    expect((await fetchIds("ruleCode=CRITICAL_POSTAL_CODE")).ids).toEqual(["osm-flt-002"]);
    expect((await fetchIds("ruleCode=WARNING_TRAININGS_EMPTY")).ids).toEqual(["osm-flt-003"]);

    // Presence status filter
    expect((await fetchIds("presenceStatus=MISSING_IN_SOURCE")).ids).toEqual(["osm-flt-004"]);
    expect((await fetchIds("presenceStatus=ACTIVE")).ids).toEqual([
      "osm-flt-002",
      "osm-flt-003",
      "osm-flt-001",
    ]);

    // Allowance status filter ("1", "2", "0" includes null/0)
    expect((await fetchIds("allowanceStatus=1")).ids).toEqual(["osm-flt-001"]);
    expect((await fetchIds("allowanceStatus=2")).ids).toEqual(["osm-flt-002"]);
    expect((await fetchIds("allowanceStatus=0")).ids).toEqual(["osm-flt-004", "osm-flt-003"]);

    // hasNote filter + verify latest note preview is returned for osm-flt-001
    const withNotes = await fetchIds("hasNote=true");
    expect(withNotes.ids).toEqual(["osm-flt-002", "osm-flt-001"]);
    const flt001 = withNotes.body.items.find((i) => i.osmId === "osm-flt-001");
    expect(flt001?.latestNote).toMatchObject({
      followUpStatus: "AWAITING_SYNC_VERIFY",
      noteText: "รพ.สต. แจ้งว่าแก้ไขแล้ว รอซิงก์ยืนยัน",
      authorEmail: "officer2@moph.go.th",
    });
    expect((await fetchIds("hasNote=false")).ids).toEqual(["osm-flt-004", "osm-flt-003"]);

    // Free-text q search: Thai name, osm_code, raw citizen_id, hyphenated citizen_id, masked citizen_id prefix
    expect((await fetchIds(`q=${encodeURIComponent("ปราณี")}`)).ids).toEqual(["osm-flt-003"]);
    expect((await fetchIds("q=0054061002")).ids).toEqual(["osm-flt-002"]);
    expect((await fetchIds(`q=${CITIZEN_ID_C}`)).ids).toEqual(["osm-flt-003"]);
    expect((await fetchIds("q=3-5406-00000-04-4")).ids).toEqual(["osm-flt-003"]);
    expect((await fetchIds("q=3-5406-xxxxx-xx-x")).ids).toEqual(["osm-flt-003"]);
    // SQL LIKE wildcard characters in q must be treated as literals, not match-all
    expect((await fetchIds(`q=${encodeURIComponent("%")}`)).ids).toEqual([]);

    // Combined multi-filter query across 5 dimensions simultaneously
    const combined = await fetchIds(
      "subdistrict=540601&village=2&healthService=UNASSIGNED&severity=CRITICAL&ruleCode=CRITICAL_POSTAL_CODE&presenceStatus=ACTIVE&allowanceStatus=2&hasNote=true&q=" +
        encodeURIComponent("มาลี"),
    );
    expect(combined.ids).toEqual(["osm-flt-002"]);
    expect(combined.body.pagination.total).toBe(1);
    expect(combined.body.pagination.districtTotal).toBe(4);

    // Filter options include subdistrict-keyed villages and health services (with UNASSIGNED first)
    expect(combined.body.filterOptions.healthServices[0]?.code).toBe(
      UNASSIGNED_HEALTH_SERVICE_CODE,
    );
    expect(
      combined.body.filterOptions.villages.filter((v) => v.subdistrictCode === "540601"),
    ).toHaveLength(2);

    // Invalid filter values fail cleanly with 400
    for (const invalidQs of [
      "subdistrict=999999",
      "severity=INVALID",
      "ruleCode=UNKNOWN_RULE",
      "presenceStatus=DELETED",
      "allowanceStatus=9",
      "hasNote=maybe",
    ]) {
      const badRes = await app.fetch(
        portalRequest(`http://127.0.0.1/api/volunteers?${invalidQs}`),
        env,
      );
      expect(badRes.status).toBe(400);
    }
  });
});
