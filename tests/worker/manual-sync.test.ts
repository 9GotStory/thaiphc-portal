import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../worker/app.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { connectRealApiClient } from "./helpers/real-api-client.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

interface FakeVolunteerFixture {
  id: string;
  osmCode: string;
  citizenId: string;
  firstName: string;
  lastName: string;
  subdistrictCode: string;
  villageNo: string;
  updatedAt: string;
  provinceCode?: string;
  districtCode?: string;
  detailOverrides?: Record<string, unknown>;
}

const LOOKUP_PATHS = [
  "/api/v1/lookups/subdistricts",
  "/api/v1/lookups/villages",
  "/api/v1/lookups/health-services",
  "/api/v1/lookups/prefixes",
  "/api/v1/lookups/occupations",
  "/api/v1/lookups/education-levels",
  "/api/v1/lookups/banks",
  "/api/v1/lookups/osm-official-positions",
  "/api/v1/lookups/osm-special-skills",
  "/api/v1/lookups/osm-club-positions",
  "/api/v1/lookups/osm-training-courses",
] as const;

const TEST_SYNC_ENC_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
const OTHER_SYNC_ENC_KEY = Buffer.alloc(32, 7).toString("base64");
const SIGN_IN_PATH = "/api/v1/auth/login/json";
const REFRESH_PATH = "/api/v1/auth/token/refresh";
const ASSIGNMENTS_PATH = "/api/v1/dashboard/assignments";

function makeVolunteerFixtures(count: number): FakeVolunteerFixture[] {
  return Array.from({ length: count }, (_, index) => {
    const seq = String(index + 1).padStart(3, "0");
    return {
      id: `osm-5406-${seq}`,
      osmCode: `0054060000${seq}`,
      citizenId: `0540600000${seq}`,
      firstName: `อาสา${seq}`,
      lastName: `อำเภอสอง`,
      subdistrictCode: index % 2 === 0 ? "540601" : "540602",
      villageNo: `0${(index % 9) + 1}`,
      updatedAt: "2026-10-12T13:07:33.000Z",
    };
  });
}

function buildDetailPayload(fixture: FakeVolunteerFixture): Record<string, unknown> {
  const isFirst = fixture.id === "osm-5406-001";
  const base: Record<string, unknown> = {
    id: fixture.id,
    osm_code: fixture.osmCode,
    citizen_id: fixture.citizenId,
    prefix_id: "01",
    first_name: fixture.firstName,
    last_name: fixture.lastName,
    full_name: `นาย${fixture.firstName} ${fixture.lastName}`,
    phone: "0891234567",
    email: null,
    profile_image: null,
    gender: "male",
    osm_year: "2560",
    osm_registered_date: "2017-01-15",
    // Observed alias: camelCase birthDate
    birthDate: "1980-05-20",
    marital_status: isFirst ? "married" : "single",
    number_of_children: isFirst ? 1 : 0,
    occupation_id: "occ-01",
    education_id: "edu-01",
    blood_type: "O",
    health_service_id: "GA0006419",
    bank_id: "006",
    bank_account_number: "0123456789",
    volunteer_status: "already_volunteer",
    is_smartphone_owner: true,
    address_number: "001/2",
    // Observed aliases: soi and road
    soi: "ซอย 01",
    road: "ถนนยันตรกิจโกศล",
    village_no: fixture.villageNo,
    village_name: "บ้านหนุน",
    village_code: "540601001",
    province_id: fixture.provinceCode ?? "54",
    district_id: fixture.districtCode ?? "5406",
    subdistrict_id: fixture.subdistrictCode,
    postal_code: "05412",
    is_active: true,
    approval_status: "approved",
    osm_status: "",
    // Observed alias: showbody
    showbody: "1",
    new_registration_allowance_status: "eligible",
    created_at: "2025-11-10T05:36:01.000Z",
    updated_at: fixture.updatedAt,
    approval_date: "2025-11-12T00:00:00.000Z",
    created_by: { id: "u-1", name: "เจ้าหน้าที่" },
    updated_by: { id: "u-1", name: "เจ้าหน้าที่" },
    approved_by: { id: "u-2", name: "ผู้อนุมัติ" },
    spouse: isFirst
      ? {
          citizen_id: "0123456789012",
          prefix_id: "02",
          first_name: "สมหญิง",
          last_name: "อำเภอสอง",
          phone: "0812345678",
          gender: "female",
          birth_date: "1982-08-10",
          occupation_id: "occ-01",
          education_id: "edu-01",
          blood_type: "A",
          is_same_address: true,
          address_number: "001/2",
          alley: "ซอย 01",
          street: "ถนนยันตรกิจโกศล",
          village_no: "01",
          village_name: "บ้านหนุน",
          province_id: "54",
          district_id: "5406",
          subdistrict_id: "540601",
          postal_code: "05412",
        }
      : null,
    // Observed alias: children: null when empty
    children: isFirst
      ? [
          {
            order_of_children: 1,
            citizen_id: "0987654321012",
            prefix_id: "03",
            first_name: "เด็กชายหนึ่ง",
            last_name: "อำเภอสอง",
            phone: "0823456789",
            gender: "male",
            birth_date: "2010-03-01",
            occupation_id: "occ-02",
            education_id: "edu-02",
            blood_type: "O",
            is_same_address: true,
            address_number: "001/2",
            alley: "ซอย 01",
            street: "ถนนยันตรกิจโกศล",
            village_no: "01",
            village_name: "บ้านหนุน",
            province_id: "54",
            district_id: "5406",
            subdistrict_id: "540601",
            postal_code: "05412",
          },
        ]
      : null,
    official_positions: isFirst
      ? [
          {
            position_id: "pos-01",
            custom_title: null,
            record_id: "rec-pos-1",
            name_th: "ประธาน อสม. หมู่บ้าน",
            legacy_code: "001",
          },
        ]
      : [],
    special_skills: isFirst ? [{ skill_id: "skill-01", custom_skill: "ดูแลผู้สูงอายุ" }] : [],
    club_positions: isFirst
      ? [
          {
            club_position_id: "club-01",
            appointed_level: "district",
            term_start_year: "2566",
            term_end_year: "2570",
            appointed_date: "2023-06-01",
            image_path: "/img/club-1.jpg",
            certificate_path: "/cert/club-1.pdf",
          },
        ]
      : [],
    trainings: isFirst
      ? [
          {
            record_id: "trn-rec-1",
            course_id: "course-01",
            course_name_th: "หลักสูตร อสม. มาตรฐาน",
            legacy_code: "010",
            trained_year: "2567",
            topic: "การคัดกรองโรคเรื้อรัง",
            channel: "onsite",
            elearning_course_key: null,
          },
        ]
      : [],
    elearning: isFirst
      ? {
          total_completed: 1,
          courses: [
            {
              course_key: "el-ncd-01",
              label: "การดูแลผู้ป่วย NCD",
              note: "ผ่านเกณฑ์",
              selectable_until: "2027-12-31",
              curriculum_id: "curr-01",
              completed: true,
              completed_at: "2026-02-01T10:00:00Z",
              completed_lessons: 5,
              total_lessons: 5,
            },
          ],
        }
      : { courses: [] },
    ...(isFirst ? { upstream_drift_beta_flag: "v2" } : {}),
  };

  return { ...base, ...fixture.detailOverrides };
}

function createFakeThaiPhcServer(volunteers: FakeVolunteerFixture[]) {
  const calls: Array<{ method: string; url: string; authorization: string | null }> = [];
  const volunteerMap = new Map(volunteers.map((v) => [v.id, v]));

  const fetchImpl: typeof fetch = async (input, init) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    calls.push({ method, url, authorization: headers.get("Authorization") });

    const parsed = new URL(url);

    if (parsed.pathname === "/api/v1/auth/login/json" && method === "POST") {
      return Response.json({
        access_token: "fake-access-token-initial",
        refresh_token: "fake-refresh-token-initial",
        expires_in: 600,
      });
    }

    if (parsed.pathname === "/api/v1/lookups/subdistricts") {
      return Response.json({
        items: [
          {
            code: "540601",
            id: "540601",
            name_th: "บ้านหนุน",
            name_en: "Ban Nun",
            postal_code: "54120",
            label: "บ้านหนุน / Ban Nun",
            district_code: "5406",
            district_name_th: "สอง",
            district_name_en: "Song",
            province_code: "54",
            province_name_th: "แพร่",
            province_name_en: "Phrae",
          },
          {
            code: "540602",
            id: "540602",
            name_th: "บ้านกลาง",
            name_en: "Ban Klang",
            postal_code: "54120",
            label: "บ้านกลาง / Ban Klang",
            district_code: "5406",
            district_name_th: "สอง",
            district_name_en: "Song",
            province_code: "54",
            province_name_th: "แพร่",
            province_name_en: "Phrae",
          },
        ],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/villages") {
      return Response.json({
        items: [
          {
            code: "540601001",
            village_code_8digit: "54060101",
            id: "540601001",
            name_th: "หนุนเหนือ",
            name_en: null,
            village_no: 1,
            metro_status: null,
            label: "หนุนเหนือ",
            subdistrict_code: "540601",
            subdistrict_name_th: "บ้านหนุน",
            subdistrict_name_en: "Ban Nun",
            district_code: "5406",
            district_name_th: "สอง",
            district_name_en: "Song",
            province_code: "54",
            province_name_th: "แพร่",
            province_name_en: "Phrae",
            health_service_code: "GA0006419",
            health_service_name_th: "รพ.สต.บ้านหนุน",
            health_service_name_en: null,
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
            health_service_name_en: null,
            legacy_5digit_code: "06419",
            legacy_9digit_code: "000641900",
            village_no: "01",
            subdistrict: { subdistrict_code: "540601", subdistrict_name_th: "บ้านหนุน" },
            district: { district_code: "5406" },
            province: { province_code: "54" },
            health_service_type: { id: "type-1", name_th: "รพ.สต." },
            service_areas: [{ subdistrict_code: "540601", village_nos: ["01"], is_primary: true }],
          },
        ],
      });
    }

    if (LOOKUP_PATHS.includes(parsed.pathname as (typeof LOOKUP_PATHS)[number])) {
      const slug = parsed.pathname.split("/").pop() ?? "lookup";
      return Response.json({
        items: [
          {
            id: `${slug}-01`,
            code: `${slug}-01`,
            name_th: `รายการ ${slug} 01`,
            name_en: `${slug} 01`,
            label: `รายการ ${slug} 01`,
          },
        ],
      });
    }

    if (parsed.pathname === "/api/v1/dashboard/assignments") {
      const page = Number(parsed.searchParams.get("page") ?? "1");
      const pageSize = Number(parsed.searchParams.get("pageSize") ?? "1000");
      const start = (page - 1) * pageSize;
      const slice = volunteers.slice(start, start + pageSize);
      return Response.json({
        items: slice.map((v) => ({
          id: v.id,
          osmCode: v.osmCode,
          citizenId: v.citizenId,
          firstName: v.firstName,
          lastName: v.lastName,
          provinceCode: v.provinceCode ?? "54",
          districtCode: v.districtCode ?? "5406",
          subdistrictCode: v.subdistrictCode,
          villageNo: v.villageNo,
          updatedAt: v.updatedAt,
        })),
        pagination: {
          page,
          limit: pageSize,
          total: volunteers.length,
          pages: Math.max(1, Math.ceil(volunteers.length / pageSize)),
        },
      });
    }

    if (parsed.pathname.startsWith("/api/v1/osm/")) {
      const osmId = decodeURIComponent(parsed.pathname.slice("/api/v1/osm/".length));
      const fixture = volunteerMap.get(osmId);
      if (!fixture) {
        return new Response("Not Found", { status: 404 });
      }
      return Response.json(buildDetailPayload(fixture));
    }

    return new Response(`Unexpected URL: ${url}`, { status: 404 });
  };

  return { fetchImpl, calls };
}

describe("Seam 1 — Two-Phase Chunked Manual Sync (Incremental Sync, 11 Lookups & Sync Queue)", () => {
  let d1: LocalD1Harness;

  beforeEach(async () => {
    d1 = await createLocalD1Harness();
  });

  afterEach(async () => {
    await d1.dispose();
  });

  const acceptOperatorJwt = async () => ({
    email: "operator.song@moph.go.th",
    subject: "sub-op-1",
  });

  function makeEnv(overrides?: Partial<WorkerEnv>): WorkerEnv {
    return {
      DB: d1.db,
      APP_ENV: "production",
      CF_ACCESS_TEAM_DOMAIN: "https://song-district.cloudflareaccess.com",
      CF_ACCESS_AUD: "prod-aud-5406",
      THAIPHC_USERNAME: "secret-thaiphc-user",
      THAIPHC_PASSWORD: "secret-thaiphc-password",
      THAIPHC_CLIENT_ID: "secret-thaiphc-client",
      SYNC_SESSION_ENC_KEY: TEST_SYNC_ENC_KEY,
      ...overrides,
    };
  }

  it("executes a full 2-phase Incremental Sync across >20 volunteers, persists all 11 lookups and 6-section profiles with leading zeros, encrypts/purges sync_sessions, logs audit_logs, and skips unchanged volunteers on the next incremental run", async () => {
    const volunteers = makeVolunteerFixtures(23);
    const fakeServer = createFakeThaiPhcServer(volunteers);
    const app = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: fakeServer.fetchImpl,
    });

    // Phase 1: Plan
    const planResponse = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: {
          "Cf-Access-Jwt-Assertion": "valid-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode: "INCREMENTAL" }),
      }),
      makeEnv(),
    );

    expect(planResponse.status).toBe(200);
    const planBody = (await planResponse.json()) as {
      run: {
        runId: string;
        syncMode: string;
        status: string;
        totalQueued: number;
        processedCount: number;
        succeededCount: number;
        failedCount: number;
        missingInSourceCount: number;
        remainingPending: number;
      };
      lookupsRefreshed: number;
      done: boolean;
    };

    expect(planBody.run.syncMode).toBe("INCREMENTAL");
    expect(planBody.run.status).toBe("RUNNING");
    expect(planBody.run.totalQueued).toBe(23);
    expect(planBody.run.remainingPending).toBe(23);
    expect(planBody.lookupsRefreshed).toBe(11);
    expect(planBody.done).toBe(false);

    // Verify sync_sessions holds encrypted payload (never plaintext token)
    const sessionRow = await d1.db
      .prepare("SELECT encrypted_payload, iv_b64 FROM sync_sessions WHERE run_id = ?")
      .bind(planBody.run.runId)
      .first<{ encrypted_payload: string; iv_b64: string }>();
    expect(sessionRow).not.toBeNull();
    expect(sessionRow?.encrypted_payload).not.toContain("fake-access-token-initial");
    expect(sessionRow?.encrypted_payload).not.toContain("fake-refresh-token-initial");

    // Verify all 11 Profile Lookup tables were populated
    const lookupTables = [
      "lookup_subdistricts",
      "lookup_villages",
      "lookup_health_services",
      "lookup_prefixes",
      "lookup_occupations",
      "lookup_education_levels",
      "lookup_banks",
      "lookup_official_positions",
      "lookup_special_skills",
      "lookup_club_positions",
      "lookup_training_courses",
    ];
    for (const table of lookupTables) {
      const countRow = await d1.db
        .prepare(`SELECT COUNT(*) AS cnt FROM ${table}`)
        .first<{ cnt: number }>();
      expect(countRow?.cnt, `expected ${table} to have rows`).toBeGreaterThan(0);
    }

    // Phase 2: Step 1 (processes 20 of 23)
    const step1Res = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${planBody.run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(step1Res.status).toBe(200);
    const step1 = (await step1Res.json()) as {
      batchProcessed: number;
      batchSucceeded: number;
      batchFailed: number;
      remainingPending: number;
      done: boolean;
      run: { status: string; processedCount: number; succeededCount: number };
    };
    expect(step1.batchProcessed).toBe(20);
    expect(step1.batchSucceeded).toBe(20);
    expect(step1.batchFailed).toBe(0);
    expect(step1.remainingPending).toBe(3);
    expect(step1.done).toBe(false);
    expect(step1.run.status).toBe("RUNNING");

    // Phase 2: Step 2 (processes remaining 3 and completes run)
    const step2Res = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${planBody.run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(step2Res.status).toBe(200);
    const step2 = (await step2Res.json()) as {
      batchProcessed: number;
      batchSucceeded: number;
      remainingPending: number;
      done: boolean;
      run: {
        status: string;
        processedCount: number;
        succeededCount: number;
        unexpectedFields: string[];
      };
    };
    expect(step2.batchProcessed).toBe(3);
    expect(step2.batchSucceeded).toBe(3);
    expect(step2.remainingPending).toBe(0);
    expect(step2.done).toBe(true);
    expect(step2.run.status).toBe("COMPLETED");
    expect(step2.run.processedCount).toBe(23);
    expect(step2.run.succeededCount).toBe(23);
    expect(step2.run.unexpectedFields).toContain("upstream_drift_beta_flag");

    // Verify sync_sessions was purged on completion
    const purgedSession = await d1.db
      .prepare("SELECT run_id FROM sync_sessions WHERE run_id = ?")
      .bind(planBody.run.runId)
      .first();
    expect(purgedSession).toBeNull();

    // Verify leading-zero text preservation & alias normalization on osm-5406-001
    const profile1 = await d1.db
      .prepare(
        `SELECT osm_code, citizen_id, phone, postal_code, bank_account_number, village_no,
                birth_date, alley, street, osm_showbbody, unexpected_fields_json
         FROM osm_profiles WHERE osm_id = ?`,
      )
      .bind("osm-5406-001")
      .first<Record<string, string>>();
    expect(profile1).toEqual({
      osm_code: "0054060000001",
      citizen_id: "0540600000001",
      phone: "0891234567",
      postal_code: "05412",
      bank_account_number: "0123456789",
      village_no: "01",
      birth_date: "1980-05-20",
      alley: "ซอย 01",
      street: "ถนนยันตรกิจโกศล",
      osm_showbbody: "1",
      unexpected_fields_json: JSON.stringify(["upstream_drift_beta_flag"]),
    });

    // Verify all 7 child relational tables populated for osm-5406-001
    for (const childTable of [
      "osm_spouses",
      "osm_children",
      "osm_official_positions",
      "osm_special_skills",
      "osm_club_positions",
      "osm_trainings",
      "osm_elearning_courses",
    ]) {
      const row = await d1.db
        .prepare(`SELECT COUNT(*) AS cnt FROM ${childTable} WHERE osm_id = ?`)
        .bind("osm-5406-001")
        .first<{ cnt: number }>();
      expect(row?.cnt, `expected ${childTable} to have row for osm-5406-001`).toBe(1);
    }

    // Verify children: null normalized cleanly to 0 rows for osm-5406-002
    const children2 = await d1.db
      .prepare("SELECT COUNT(*) AS cnt FROM osm_children WHERE osm_id = ?")
      .bind("osm-5406-002")
      .first<{ cnt: number }>();
    expect(children2?.cnt).toBe(0);

    // Verify SYNC_START and SYNC_COMPLETE recorded in audit_logs with zero PII or credentials
    const auditRows = await d1.db
      .prepare(
        "SELECT actor_email, action_type, target_id, metadata_json FROM audit_logs ORDER BY id ASC",
      )
      .all<{
        actor_email: string;
        action_type: string;
        target_id: string;
        metadata_json: string;
      }>();
    expect(auditRows.results.map((r) => r.action_type)).toEqual(["SYNC_START", "SYNC_COMPLETE"]);
    const allAuditText = JSON.stringify(auditRows.results);
    expect(allAuditText).not.toContain("secret-thaiphc-password");
    expect(allAuditText).not.toContain("0540600000001");
    expect(allAuditText).not.toContain("fake-access-token");

    // Verify GET /api/sync/runs returns the completed run
    const runsRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/runs", {
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(runsRes.status).toBe(200);
    const runsBody = (await runsRes.json()) as { runs: Array<{ runId: string; status: string }> };
    expect(runsBody.runs).toHaveLength(1);
    expect(runsBody.runs[0]?.runId).toBe(planBody.run.runId);
    expect(runsBody.runs[0]?.status).toBe("COMPLETED");

    // Second Incremental Sync: change updatedAt on 1 volunteer and add 1 new volunteer
    const updatedVolunteers = volunteers.map((v) =>
      v.id === "osm-5406-005" ? { ...v, updatedAt: "2026-11-26T09:00:00.000Z" } : v,
    );
    updatedVolunteers.push({
      id: "osm-5406-024",
      osmCode: "0054060000024",
      citizenId: "0540600000024",
      firstName: "อาสาใหม่",
      lastName: "อำเภอสอง",
      subdistrictCode: "540601",
      villageNo: "02",
      updatedAt: "2026-11-26T09:00:00.000Z",
    });

    const app2 = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: createFakeThaiPhcServer(updatedVolunteers).fetchImpl,
    });
    const plan2Res = await app2.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: {
          "Cf-Access-Jwt-Assertion": "valid-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode: "INCREMENTAL" }),
      }),
      makeEnv(),
    );
    expect(plan2Res.status).toBe(200);
    const plan2Body = (await plan2Res.json()) as {
      run: { totalQueued: number; unchangedCount: number };
    };
    expect(plan2Body.run.totalQueued).toBe(2);
    expect(plan2Body.run.unchangedCount).toBe(22);
  });

  it("enforces Single Active Sync Lock (409 SYNC_ALREADY_RUNNING) while fresh and allows takeover when heartbeat is stale (>= 15 min)", async () => {
    let currentTimeMs = Date.parse("2026-11-26T10:00:00.000Z");
    const volunteers = makeVolunteerFixtures(3);
    const fakeServer = createFakeThaiPhcServer(volunteers);

    let currentOperatorEmail = "operator.a@moph.go.th";
    const app = createApp({
      verifyAccessJwt: async () => ({ email: currentOperatorEmail, subject: "sub-op" }),
      thaiPhcFetch: fakeServer.fetchImpl,
      now: () => currentTimeMs,
    });

    // Operator A starts a run
    const planA = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(planA.status).toBe(200);
    const planABody = (await planA.json()) as { run: { runId: string } };

    // 5 minutes later: GET /api/sync/active shows non-stale active run, Operator B gets 409
    currentTimeMs += 5 * 60 * 1000;
    currentOperatorEmail = "operator.b@moph.go.th";

    const activeFreshRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/active", {
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(activeFreshRes.status).toBe(200);
    const activeFresh = (await activeFreshRes.json()) as {
      activeRun: { runId: string; startedByEmail: string } | null;
      isStale: boolean;
    };
    expect(activeFresh.activeRun?.runId).toBe(planABody.run.runId);
    expect(activeFresh.activeRun?.startedByEmail).toBe("operator.a@moph.go.th");
    expect(activeFresh.isStale).toBe(false);

    const conflictRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(conflictRes.status).toBe(409);
    const conflictBody = (await conflictRes.json()) as {
      error: { code: string };
      activeRun?: { runId: string; startedByEmail: string };
    };
    expect(conflictBody.error.code).toBe("SYNC_ALREADY_RUNNING");
    expect(conflictBody.activeRun?.runId).toBe(planABody.run.runId);

    // 16 minutes after start (>= 15 min TTL): lock is stale and Operator B can start a new run
    currentTimeMs += 11 * 60 * 1000;
    const activeStaleRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/active", {
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    const activeStale = (await activeStaleRes.json()) as { isStale: boolean };
    expect(activeStale.isStale).toBe(true);

    const takeoverRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(takeoverRes.status).toBe(200);

    const oldRunRow = await d1.db
      .prepare("SELECT status, error_summary FROM sync_runs WHERE run_id = ?")
      .bind(planABody.run.runId)
      .first<{ status: string; error_summary: string | null }>();
    expect(oldRunRow?.status).toBe("FAILED");
    expect(oldRunRow?.error_summary).toBe("STALE_LOCK_EXPIRED");

    const oldSessionRow = await d1.db
      .prepare("SELECT run_id FROM sync_sessions WHERE run_id = ?")
      .bind(planABody.run.runId)
      .first();
    expect(oldSessionRow).toBeNull();
  });

  it("refreshes the upstream access token proactively near its 10-minute TTL and falls back to login on 401", async () => {
    let currentTimeMs = Date.parse("2026-11-26T10:00:00.000Z");
    const volunteers = makeVolunteerFixtures(2);
    const baseServer = createFakeThaiPhcServer(volunteers);
    let loginCount = 0;
    let refreshCount = 0;
    let failRefreshWith401 = false;
    let activeToken = "tok-initial";

    const authAwareFetch: typeof fetch = async (input, init) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const parsed = new URL(url);
      const headers = new Headers(init?.headers);

      if (parsed.pathname === "/api/v1/auth/login/json") {
        loginCount += 1;
        activeToken = `tok-login-${loginCount}`;
        return Response.json({
          access_token: activeToken,
          refresh_token: `ref-login-${loginCount}`,
          expires_in: 600,
        });
      }

      if (parsed.pathname === "/api/v1/auth/token/refresh") {
        refreshCount += 1;
        if (failRefreshWith401) {
          return new Response(JSON.stringify({ detail: "Refresh expired" }), { status: 401 });
        }
        activeToken = `tok-refreshed-${refreshCount}`;
        return Response.json({
          access_token: activeToken,
          refresh_token: `ref-rotated-${refreshCount}`,
          expires_in: 600,
        });
      }

      if (parsed.pathname.startsWith("/api/v1/osm/")) {
        if (headers.get("Authorization") !== `Bearer ${activeToken}`) {
          return new Response(JSON.stringify({ detail: "Token expired" }), { status: 401 });
        }
      }

      return baseServer.fetchImpl(input, init);
    };

    const app = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: authAwareFetch,
      now: () => currentTimeMs,
    });

    // Run 1: proactive refresh when 55s remain (< 90s buffer)
    const plan1 = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(plan1.status).toBe(200);
    const { run: run1 } = (await plan1.json()) as { run: { runId: string } };
    expect(loginCount).toBe(1);

    currentTimeMs += 545 * 1000;
    const step1 = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run1.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(step1.status).toBe(200);
    const step1Body = (await step1.json()) as {
      tokenRefreshed: boolean;
      batchSucceeded: number;
      done: boolean;
    };
    expect(step1Body.tokenRefreshed).toBe(true);
    expect(step1Body.batchSucceeded).toBe(2);
    expect(step1Body.done).toBe(true);
    expect(refreshCount).toBe(1);
    expect(loginCount).toBe(1);

    // Run 2: refresh endpoint returns 401 -> falls back to login/json cleanly
    failRefreshWith401 = true;
    volunteers[0]!.updatedAt = "2026-11-26T11:00:00.000Z";
    const plan2 = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(plan2.status).toBe(200);
    const { run: run2 } = (await plan2.json()) as { run: { runId: string } };
    expect(loginCount).toBe(2);

    // Simulate upstream revoking the token before TTL expires -> reactive 401 triggers refresh -> 401 -> login fallback
    activeToken = "tok-revoked-by-upstream";
    const step2 = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run2.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(step2.status).toBe(200);
    const step2Body = (await step2.json()) as {
      tokenRefreshed: boolean;
      batchSucceeded: number;
      done: boolean;
    };
    expect(step2Body.tokenRefreshed).toBe(true);
    expect(step2Body.batchSucceeded).toBe(1);
    expect(step2Body.done).toBe(true);
    expect(refreshCount).toBe(2);
    expect(loginCount).toBe(3);
  });

  it("preserves disappeared volunteers as Missing in Source without deleting child records and refuses incomplete assignments indexes", async () => {
    const initialVolunteers = makeVolunteerFixtures(3);
    const appInitial = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: createFakeThaiPhcServer(initialVolunteers).fetchImpl,
    });

    const p1 = await appInitial.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    const { run: r1 } = (await p1.json()) as { run: { runId: string } };
    await appInitial.fetch(
      portalRequest(`https://portal.example/api/sync/${r1.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );

    // First: simulate incomplete assignments index (returned 2 items when pagination.total claims 3)
    const incompleteServer = createFakeThaiPhcServer(initialVolunteers.slice(1));
    const incompleteFetch: typeof fetch = async (input, init) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (new URL(url).pathname === "/api/v1/dashboard/assignments") {
        const res = await incompleteServer.fetchImpl(input, init);
        const json = (await res.json()) as { items: unknown[]; pagination: { total: number } };
        json.pagination.total = 3; // mismatch: only 2 items returned
        return Response.json(json);
      }
      return incompleteServer.fetchImpl(input, init);
    };

    const appIncomplete = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: incompleteFetch,
    });
    const incompleteRes = await appIncomplete.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(incompleteRes.status).toBe(502);
    const incompleteBody = (await incompleteRes.json()) as { error: { code: string } };
    expect(incompleteBody.error.code).toBe("INCOMPLETE_ASSIGNMENTS_INDEX");

    // Verify osm-5406-001 is STILL ACTIVE (not falsely flagged missing)
    const stillActive = await d1.db
      .prepare("SELECT presence_status FROM osm_profiles WHERE osm_id = ?")
      .bind("osm-5406-001")
      .first<{ presence_status: string }>();
    expect(stillActive?.presence_status).toBe("ACTIVE");

    // Second: legitimate disappearance of osm-5406-001 (total = 2, items = 2)
    const remainingVolunteers = initialVolunteers.slice(1);
    const appMissing = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: createFakeThaiPhcServer(remainingVolunteers).fetchImpl,
    });
    const missingPlanRes = await appMissing.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(missingPlanRes.status).toBe(200);
    const missingPlan = (await missingPlanRes.json()) as {
      done: boolean;
      run: { status: string; totalQueued: number; missingInSourceCount: number };
    };
    expect(missingPlan.done).toBe(true);
    expect(missingPlan.run.status).toBe("COMPLETED");
    expect(missingPlan.run.totalQueued).toBe(0);
    expect(missingPlan.run.missingInSourceCount).toBe(1);

    // Verify osm-5406-001 is flagged MISSING_IN_SOURCE and its spouse/children remain preserved
    const preservedProfile = await d1.db
      .prepare("SELECT presence_status, first_name FROM osm_profiles WHERE osm_id = ?")
      .bind("osm-5406-001")
      .first<{ presence_status: string; first_name: string }>();
    expect(preservedProfile).toEqual({
      presence_status: "MISSING_IN_SOURCE",
      first_name: "อาสา001",
    });

    const preservedSpouse = await d1.db
      .prepare("SELECT first_name FROM osm_spouses WHERE osm_id = ?")
      .bind("osm-5406-001")
      .first<{ first_name: string }>();
    expect(preservedSpouse?.first_name).toBe("สมหญิง");
  });

  it("rejects out-of-scope profiles outside Geographic Scope (54 / 5406) without persisting them", async () => {
    const volunteers = makeVolunteerFixtures(2);
    volunteers[1]!.detailOverrides = {
      province_id: "54",
      district_id: "5401", // Out of Song district (5406)
    };

    const app = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: createFakeThaiPhcServer(volunteers).fetchImpl,
    });

    const planRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    const { run } = (await planRes.json()) as { run: { runId: string } };

    const stepRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(stepRes.status).toBe(200);
    const step = (await stepRes.json()) as {
      batchSucceeded: number;
      batchFailed: number;
      done: boolean;
      run: { status: string; succeededCount: number; failedCount: number };
    };
    expect(step.batchSucceeded).toBe(1);
    expect(step.batchFailed).toBe(1);
    expect(step.done).toBe(true);
    expect(step.run.status).toBe("COMPLETED");

    // In-scope volunteer persisted; out-of-scope volunteer NOT persisted
    const inScopeRow = await d1.db
      .prepare("SELECT osm_id FROM osm_profiles WHERE osm_id = ?")
      .bind("osm-5406-001")
      .first();
    expect(inScopeRow).not.toBeNull();

    const outOfScopeRow = await d1.db
      .prepare("SELECT osm_id FROM osm_profiles WHERE osm_id = ?")
      .bind("osm-5406-002")
      .first();
    expect(outOfScopeRow).toBeNull();

    const failedQueueRow = await d1.db
      .prepare(
        "SELECT status, attempts, last_error_code FROM sync_queue WHERE run_id = ? AND osm_id = ?",
      )
      .bind(run.runId, "osm-5406-002")
      .first<{ status: string; attempts: number; last_error_code: string }>();
    expect(failedQueueRow).toEqual({
      status: "FAILED",
      attempts: 1,
      last_error_code: "SCOPE_MISMATCH",
    });
  });

  it("rolls back all volunteer, child, and queue updates atomically when env.DB.batch() fails mid-transaction", async () => {
    const volunteers = makeVolunteerFixtures(2);
    const app = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: createFakeThaiPhcServer(volunteers).fetchImpl,
    });

    const planRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    const { run } = (await planRes.json()) as { run: { runId: string } };

    // Install a real SQLite trigger that aborts the final sync_runs update inside env.DB.batch()
    await d1.db
      .prepare(
        `CREATE TRIGGER trg_abort_sync_runs_update
         BEFORE UPDATE ON sync_runs
         WHEN NEW.processed_count > 0
         BEGIN
           SELECT RAISE(ABORT, 'SIMULATED_ATOMIC_ROLLBACK');
         END`,
      )
      .run();

    const stepRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(stepRes.status).toBe(500);
    const rollbackErr = (await stepRes.json()) as { error: { code: string } };
    expect(rollbackErr.error.code).toBe("SYNC_BATCH_COMMIT_FAILED");

    // Zero partial rows should have committed across profiles, child tables, or sync_queue
    const profileCount = await d1.db
      .prepare("SELECT COUNT(*) AS cnt FROM osm_profiles")
      .first<{ cnt: number }>();
    const spouseCount = await d1.db
      .prepare("SELECT COUNT(*) AS cnt FROM osm_spouses")
      .first<{ cnt: number }>();
    const pendingQueueCount = await d1.db
      .prepare("SELECT COUNT(*) AS cnt FROM sync_queue WHERE run_id = ? AND status = 'PENDING'")
      .bind(run.runId)
      .first<{ cnt: number }>();

    expect(profileCount?.cnt).toBe(0);
    expect(spouseCount?.cnt).toBe(0);
    expect(pendingQueueCount?.cnt).toBe(2);
  });

  it("enforces ON DELETE CASCADE from osm_profiles to all 7 child relational tables", async () => {
    const volunteers = makeVolunteerFixtures(1);
    const app = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: createFakeThaiPhcServer(volunteers).fetchImpl,
    });

    const planRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    const { run } = (await planRes.json()) as { run: { runId: string } };
    await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );

    await d1.db.prepare("DELETE FROM osm_profiles WHERE osm_id = ?").bind("osm-5406-001").run();

    for (const childTable of [
      "osm_spouses",
      "osm_children",
      "osm_official_positions",
      "osm_special_skills",
      "osm_club_positions",
      "osm_trainings",
      "osm_elearning_courses",
    ]) {
      const row = await d1.db
        .prepare(`SELECT COUNT(*) AS cnt FROM ${childTable}`)
        .first<{ cnt: number }>();
      expect(row?.cnt, `expected ${childTable} to cascade-delete`).toBe(0);
    }
  });

  it("rejects profile responses whose payload id mismatches the requested queued osm_id", async () => {
    const volunteers = makeVolunteerFixtures(1);
    volunteers[0]!.detailOverrides = {
      id: "osm-5406-999",
    };

    const app = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: createFakeThaiPhcServer(volunteers).fetchImpl,
    });

    const planRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    const { run } = (await planRes.json()) as { run: { runId: string } };

    const stepRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(stepRes.status).toBe(200);
    const step = (await stepRes.json()) as { batchFailed: number; batchSucceeded: number };
    expect(step.batchSucceeded).toBe(0);
    expect(step.batchFailed).toBe(1);

    const wrongProfile = await d1.db
      .prepare("SELECT osm_id FROM osm_profiles WHERE osm_id = ?")
      .bind("osm-5406-999")
      .first();
    expect(wrongProfile).toBeNull();

    const failedQueue = await d1.db
      .prepare("SELECT status, last_error_code FROM sync_queue WHERE run_id = ? AND osm_id = ?")
      .bind(run.runId, "osm-5406-001")
      .first<{ status: string; last_error_code: string }>();
    expect(failedQueue).toEqual({ status: "FAILED", last_error_code: "OSM_ID_MISMATCH" });
  });

  it("prevents simultaneous POST /api/sync/plan race conditions via DB-level unique running lock", async () => {
    const volunteers = makeVolunteerFixtures(2);
    const app = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: createFakeThaiPhcServer(volunteers).fetchImpl,
    });

    const [res1, res2] = await Promise.all([
      app.fetch(
        portalRequest("https://portal.example/api/sync/plan", {
          method: "POST",
          headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
        }),
        makeEnv(),
      ),
      app.fetch(
        portalRequest("https://portal.example/api/sync/plan", {
          method: "POST",
          headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
        }),
        makeEnv(),
      ),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const conflictRes = res1.status === 409 ? res1 : res2;
    const conflictBody = (await conflictRes.json()) as { error: { code: string } };
    expect(conflictBody.error.code).toBe("SYNC_ALREADY_RUNNING");
  });

  it("recognizes all 22 live-observed ThaiPHC top-level fields (flat actor metadata, inline *_name_th labels, and elearning_trainings) with zero unexpected_fields drift", async () => {
    const volunteers = makeVolunteerFixtures(1);
    volunteers[0]!.detailOverrides = {
      // Remove synthetic drift key and nested elearning/actor objects from default fixture
      upstream_drift_beta_flag: undefined,
      elearning: undefined,
      created_by: "user-c1",
      created_by_name: "จนท. สร้าง",
      created_by_position_name: "นักวิชาการสาธารณสุข",
      created_by_scope_label: "สสอ.สอง",
      created_by_scope_level: "district",
      updated_by: "user-u1",
      updated_by_name: "จนท. แก้ไข",
      updated_by_position_name: "เจ้าพนักงานสาธารณสุข",
      updated_by_scope_label: "รพ.สต.บ้านหนุน",
      updated_by_scope_level: "subdistrict",
      approved_by: undefined,
      approval_by: "user-a1",
      approval_by_name: "ผอ. อนุมัติ",
      approval_by_position_name: "สาธารณสุขอำเภอ",
      approval_by_scope_label: "สสอ.สอง",
      approval_by_scope_level: "district",
      prefix_name_th: "นาย",
      occupation_name_th: "เกษตรกร",
      education_name_th: "มัธยมศึกษาตอนปลาย",
      bank_name_th: "ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร",
      health_service_name_th: "รพ.สต.บ้านหนุน",
      province_name_th: "แพร่",
      district_name_th: "สอง",
      subdistrict_name_th: "บ้านหนุน",
      elearning_trainings: {
        total_completed: 2,
        courses: [
          {
            course_key: "el-live-01",
            label: "หลักสูตร อสม. ออนไลน์",
            completed: true,
            completed_lessons: 4,
            total_lessons: 4,
          },
        ],
      },
    };

    // Strip keys set to undefined to mirror JSON serialization
    const baseFetch = createFakeThaiPhcServer(volunteers).fetchImpl;
    const app = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: baseFetch,
    });

    const planRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    const { run } = (await planRes.json()) as { run: { runId: string } };

    const stepRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(stepRes.status).toBe(200);
    const step = (await stepRes.json()) as { run: { unexpectedFields: string[] } };
    expect(step.run.unexpectedFields).toEqual([]);

    const profileRow = await d1.db
      .prepare(
        `SELECT created_by_json, updated_by_json, approved_by_json, elearning_meta_json, unexpected_fields_json
         FROM osm_profiles WHERE osm_id = ?`,
      )
      .bind("osm-5406-001")
      .first<{
        created_by_json: string;
        updated_by_json: string;
        approved_by_json: string;
        elearning_meta_json: string;
        unexpected_fields_json: string;
      }>();

    expect(JSON.parse(profileRow?.unexpected_fields_json ?? "null")).toEqual([]);
    expect(JSON.parse(profileRow?.created_by_json ?? "{}")).toEqual({
      id: "user-c1",
      name: "จนท. สร้าง",
      position_name: "นักวิชาการสาธารณสุข",
      scope_label: "สสอ.สอง",
      scope_level: "district",
    });
    expect(JSON.parse(profileRow?.updated_by_json ?? "{}")).toEqual({
      id: "user-u1",
      name: "จนท. แก้ไข",
      position_name: "เจ้าพนักงานสาธารณสุข",
      scope_label: "รพ.สต.บ้านหนุน",
      scope_level: "subdistrict",
    });
    expect(JSON.parse(profileRow?.approved_by_json ?? "{}")).toEqual({
      id: "user-a1",
      name: "ผอ. อนุมัติ",
      position_name: "สาธารณสุขอำเภอ",
      scope_label: "สสอ.สอง",
      scope_level: "district",
    });
    expect(JSON.parse(profileRow?.elearning_meta_json ?? "{}")).toEqual({ total_completed: 2 });

    const courseRow = await d1.db
      .prepare("SELECT course_key, label, completed FROM osm_elearning_courses WHERE osm_id = ?")
      .bind("osm-5406-001")
      .first<{ course_key: string; label: string; completed: number }>();
    expect(courseRow).toEqual({
      course_key: "el-live-01",
      label: "หลักสูตร อสม. ออนไลน์",
      completed: 1,
    });
  });

  it("supports SUBDISTRICT_REFRESH (validating 540601-540608 and enqueueing only that subdistrict) and FULL_REFRESH (enqueueing all active 54 / 5406 volunteers)", async () => {
    const volunteers = makeVolunteerFixtures(6);
    // Assign distinct subdistricts: 001, 003, 005 -> 540601; 002, 004, 006 -> 540602
    const fakeServer = createFakeThaiPhcServer(volunteers);
    const app = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: fakeServer.fetchImpl,
    });

    // Initial Incremental Sync populates all 6 volunteers in D1
    const initPlan = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: {
          "Cf-Access-Jwt-Assertion": "valid-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode: "INCREMENTAL" }),
      }),
      makeEnv(),
    );
    expect(initPlan.status).toBe(200);
    const initPlanBody = (await initPlan.json()) as { run: { runId: string } };
    const initStep = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${initPlanBody.run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(initStep.status).toBe(200);

    // Reject SUBDISTRICT_REFRESH when targetSubdistrictCode is missing or outside 540601-540608
    for (const invalidCode of [undefined, "", "540600", "540609", "540101"]) {
      const badRes = await app.fetch(
        portalRequest("https://portal.example/api/sync/plan", {
          method: "POST",
          headers: {
            "Cf-Access-Jwt-Assertion": "valid-jwt",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            mode: "SUBDISTRICT_REFRESH",
            ...(invalidCode !== undefined ? { targetSubdistrictCode: invalidCode } : {}),
          }),
        }),
        makeEnv(),
      );
      expect(badRes.status, `expected 400 for code ${String(invalidCode)}`).toBe(400);
      const badBody = (await badRes.json()) as { error: { code: string } };
      expect(badBody.error.code).toBe("INVALID_SUBDISTRICT_CODE");
    }

    // Mutate detail phone for a 540601 volunteer WITHOUT changing updatedAt
    volunteers[0]!.detailOverrides = { phone: "0899999999" };

    // SUBDISTRICT_REFRESH for 540601 enqueues ONLY the 3 active volunteers in 540601
    const subPlanRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: {
          "Cf-Access-Jwt-Assertion": "valid-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          mode: "SUBDISTRICT_REFRESH",
          targetSubdistrictCode: "540601",
        }),
      }),
      makeEnv(),
    );
    expect(subPlanRes.status).toBe(200);
    const subPlanBody = (await subPlanRes.json()) as {
      run: {
        runId: string;
        syncMode: string;
        targetSubdistrictCode: string | null;
        totalInSource: number;
        totalQueued: number;
        unchangedCount: number;
      };
      done: boolean;
    };
    expect(subPlanBody.run.syncMode).toBe("SUBDISTRICT_REFRESH");
    expect(subPlanBody.run.targetSubdistrictCode).toBe("540601");
    expect(subPlanBody.run.totalInSource).toBe(6);
    expect(subPlanBody.run.totalQueued).toBe(3);
    expect(subPlanBody.run.unchangedCount).toBe(3);
    expect(subPlanBody.done).toBe(false);

    const subQueuedRows = await d1.db
      .prepare("SELECT osm_id FROM sync_queue WHERE run_id = ? ORDER BY osm_id ASC")
      .bind(subPlanBody.run.runId)
      .all<{ osm_id: string }>();
    expect(subQueuedRows.results.map((r) => r.osm_id)).toEqual([
      "osm-5406-001",
      "osm-5406-003",
      "osm-5406-005",
    ]);

    const subStepRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${subPlanBody.run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(subStepRes.status).toBe(200);
    const updatedPhoneRow = await d1.db
      .prepare("SELECT phone FROM osm_profiles WHERE osm_id = ?")
      .bind("osm-5406-001")
      .first<{ phone: string }>();
    expect(updatedPhoneRow?.phone).toBe("0899999999");

    // FULL_REFRESH enqueues ALL 6 active approved volunteers in 54 / 5406 even when updatedAt is unchanged
    volunteers[1]!.detailOverrides = { phone: "0888888888" };
    const fullPlanRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: {
          "Cf-Access-Jwt-Assertion": "valid-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode: "FULL_REFRESH" }),
      }),
      makeEnv(),
    );
    expect(fullPlanRes.status).toBe(200);
    const fullPlanBody = (await fullPlanRes.json()) as {
      run: {
        runId: string;
        syncMode: string;
        targetSubdistrictCode: string | null;
        totalInSource: number;
        totalQueued: number;
        unchangedCount: number;
      };
      done: boolean;
    };
    expect(fullPlanBody.run.syncMode).toBe("FULL_REFRESH");
    expect(fullPlanBody.run.targetSubdistrictCode).toBeNull();
    expect(fullPlanBody.run.totalInSource).toBe(6);
    expect(fullPlanBody.run.totalQueued).toBe(6);
    expect(fullPlanBody.run.unchangedCount).toBe(0);
    expect(fullPlanBody.done).toBe(false);

    const fullStepRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${fullPlanBody.run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(fullStepRes.status).toBe(200);
    const fullStepBody = (await fullStepRes.json()) as { done: boolean; batchSucceeded: number };
    expect(fullStepBody.done).toBe(true);
    expect(fullStepBody.batchSucceeded).toBe(6);

    const refreshedOtherRow = await d1.db
      .prepare("SELECT phone FROM osm_profiles WHERE osm_id = ?")
      .bind("osm-5406-002")
      .first<{ phone: string }>();
    expect(refreshedOtherRow?.phone).toBe("0888888888");
  });

  it("pauses a running sync cleanly while preserving PENDING sync_queue items, and lets any District Operator detect and resume both PAUSED and stale-lock (> 15 min) runs", async () => {
    let currentTimeMs = Date.parse("2026-11-26T10:00:00.000Z");
    let currentOperatorEmail = "operator.a@moph.go.th";
    const volunteers = makeVolunteerFixtures(23);
    const fakeServer = createFakeThaiPhcServer(volunteers);
    const app = createApp({
      verifyAccessJwt: async () => ({ email: currentOperatorEmail, subject: "sub-op" }),
      thaiPhcFetch: fakeServer.fetchImpl,
      now: () => currentTimeMs,
    });

    // 1. Operator A plans a 23-volunteer FULL_REFRESH and runs chunk 1 (20 processed, 3 pending)
    const planRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: {
          "Cf-Access-Jwt-Assertion": "valid-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode: "FULL_REFRESH" }),
      }),
      makeEnv(),
    );
    expect(planRes.status).toBe(200);
    const { run: planned } = (await planRes.json()) as { run: { runId: string } };

    const step1Res = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${planned.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(step1Res.status).toBe(200);

    // 2. Operator A pauses the run cleanly
    currentTimeMs += 30 * 1000;
    const pauseRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${planned.runId}/pause`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(pauseRes.status).toBe(200);
    const pausedBody = (await pauseRes.json()) as {
      run: { status: string; remainingPending: number; processedCount: number };
    };
    expect(pausedBody.run.status).toBe("PAUSED");
    expect(pausedBody.run.processedCount).toBe(20);
    expect(pausedBody.run.remainingPending).toBe(3);

    // Pause is idempotent when already PAUSED
    const pauseAgainRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${planned.runId}/pause`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(pauseAgainRes.status).toBe(200);

    // All 3 remaining PENDING items remain preserved in sync_queue
    const pendingCount = await d1.db
      .prepare("SELECT COUNT(*) AS cnt FROM sync_queue WHERE run_id = ? AND status = 'PENDING'")
      .bind(planned.runId)
      .first<{ cnt: number }>();
    expect(pendingCount?.cnt).toBe(3);

    // 3. Operator B detects the PAUSED run via GET /api/sync/active and resumes it seamlessly
    currentOperatorEmail = "operator.b@moph.go.th";
    const activeRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/active", {
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(activeRes.status).toBe(200);
    const activeBody = (await activeRes.json()) as {
      activeRun: { runId: string; status: string; remainingPending: number } | null;
      isStale: boolean;
    };
    expect(activeBody.activeRun?.runId).toBe(planned.runId);
    expect(activeBody.activeRun?.status).toBe("PAUSED");
    expect(activeBody.activeRun?.remainingPending).toBe(3);
    expect(activeBody.isStale).toBe(false);

    const resumeStepRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${planned.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ resume: true }),
      }),
      makeEnv(),
    );
    expect(resumeStepRes.status).toBe(200);
    const resumeStep = (await resumeStepRes.json()) as {
      done: boolean;
      batchProcessed: number;
      run: { status: string; succeededCount: number; remainingPending: number };
    };
    expect(resumeStep.done).toBe(true);
    expect(resumeStep.batchProcessed).toBe(3);
    expect(resumeStep.run.status).toBe("COMPLETED");
    expect(resumeStep.run.succeededCount).toBe(23);
    expect(resumeStep.run.remainingPending).toBe(0);

    // Pausing an already COMPLETED run returns 409 SYNC_RUN_NOT_PAUSABLE
    const pauseCompletedRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${planned.runId}/pause`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(pauseCompletedRes.status).toBe(409);
    const pauseCompletedErr = (await pauseCompletedRes.json()) as { error: { code: string } };
    expect(pauseCompletedErr.error.code).toBe("SYNC_RUN_NOT_PAUSABLE");

    // 4. Stale-lock takeover resume (> 15 min without heartbeat): Operator B resumes unfinished RUNNING run
    currentOperatorEmail = "operator.a@moph.go.th";
    const planStaleRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: {
          "Cf-Access-Jwt-Assertion": "valid-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode: "FULL_REFRESH" }),
      }),
      makeEnv(),
    );
    const { run: staleCandidate } = (await planStaleRes.json()) as { run: { runId: string } };
    await app.fetch(
      portalRequest(`https://portal.example/api/sync/${staleCandidate.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );

    // Advance 16 minutes (> 15 min stale lock) and simulate missing sync_sessions row too
    currentTimeMs += 16 * 60 * 1000;
    await d1.db
      .prepare("DELETE FROM sync_sessions WHERE run_id = ?")
      .bind(staleCandidate.runId)
      .run();

    currentOperatorEmail = "operator.b@moph.go.th";
    const staleActiveRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/active", {
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    const staleActive = (await staleActiveRes.json()) as {
      activeRun: { runId: string; status: string; remainingPending: number } | null;
      isStale: boolean;
    };
    expect(staleActive.activeRun?.runId).toBe(staleCandidate.runId);
    expect(staleActive.activeRun?.status).toBe("RUNNING");
    expect(staleActive.activeRun?.remainingPending).toBe(3);
    expect(staleActive.isStale).toBe(true);

    // Operator B resumes the stale run directly via /step without losing the 20 already synced
    const takeoverStepRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${staleCandidate.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(takeoverStepRes.status).toBe(200);
    const takeoverStep = (await takeoverStepRes.json()) as {
      done: boolean;
      batchSucceeded: number;
      run: { status: string; succeededCount: number };
    };
    expect(takeoverStep.done).toBe(true);
    expect(takeoverStep.batchSucceeded).toBe(3);
    expect(takeoverStep.run.status).toBe("COMPLETED");
    expect(takeoverStep.run.succeededCount).toBe(23);
  }, 15_000);

  it("isolates per-volunteer failures (HTTP 502, timeout, scope mismatch), exposes safe failure inspection, and retries only FAILED items via POST /api/sync/:runId/retry-failed", async () => {
    const volunteers = makeVolunteerFixtures(5);
    let fail502 = true;
    let failTimeout = true;
    let failScope = true;

    const baseServer = createFakeThaiPhcServer(volunteers);
    const flakyFetch: typeof fetch = async (input, init) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const parsed = new URL(url);

      if (parsed.pathname === "/api/v1/osm/osm-5406-002" && fail502) {
        return new Response("Bad Gateway secret-raw-stack-trace", { status: 502 });
      }
      if (parsed.pathname === "/api/v1/osm/osm-5406-003" && failTimeout) {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      }
      if (parsed.pathname === "/api/v1/osm/osm-5406-004" && failScope) {
        return Response.json({
          ...buildDetailPayload(volunteers[3]!),
          province_id: "54",
          district_id: "5401",
        });
      }
      return baseServer.fetchImpl(input, init);
    };

    const app = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: flakyFetch,
    });

    const planRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: {
          "Cf-Access-Jwt-Assertion": "valid-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode: "INCREMENTAL" }),
      }),
      makeEnv(),
    );
    expect(planRes.status).toBe(200);
    const { run } = (await planRes.json()) as { run: { runId: string } };

    // Step 1: 2 succeed (001, 005), 3 fail (002 HTTP_502, 003 TIMEOUT, 004 SCOPE_MISMATCH) without aborting chunk
    const step1Res = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(step1Res.status).toBe(200);
    const step1 = (await step1Res.json()) as {
      batchProcessed: number;
      batchSucceeded: number;
      batchFailed: number;
      done: boolean;
      run: { status: string; succeededCount: number; failedCount: number };
    };
    expect(step1.batchProcessed).toBe(5);
    expect(step1.batchSucceeded).toBe(2);
    expect(step1.batchFailed).toBe(3);
    expect(step1.done).toBe(true);
    expect(step1.run.status).toBe("COMPLETED");

    // Verify 001 and 005 were persisted while failed ones were not
    const persistedIds = await d1.db
      .prepare("SELECT osm_id FROM osm_profiles ORDER BY osm_id ASC")
      .all<{ osm_id: string }>();
    expect(persistedIds.results.map((r) => r.osm_id)).toEqual(["osm-5406-001", "osm-5406-005"]);

    // Inspect failures via GET /api/sync/:runId/failures
    const failuresRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/failures`, {
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(failuresRes.status).toBe(200);
    const failuresBody = (await failuresRes.json()) as {
      runId: string;
      failures: Array<{
        osmId: string;
        attempts: number;
        lastErrorCode: string;
      }>;
    };
    expect(failuresBody.runId).toBe(run.runId);
    const sortedFailures = [...failuresBody.failures].sort((a, b) =>
      a.osmId.localeCompare(b.osmId),
    );
    expect(
      sortedFailures.map((f) => ({
        osmId: f.osmId,
        attempts: f.attempts,
        lastErrorCode: f.lastErrorCode,
      })),
    ).toEqual([
      { osmId: "osm-5406-002", attempts: 1, lastErrorCode: "HTTP_502" },
      { osmId: "osm-5406-003", attempts: 1, lastErrorCode: "TIMEOUT" },
      { osmId: "osm-5406-004", attempts: 1, lastErrorCode: "SCOPE_MISMATCH" },
    ]);
    expect(JSON.stringify(failuresBody)).not.toContain("secret-raw-stack-trace");

    // Fix 002 and 003 upstream; keep 004 failing to verify partial retry resolution + attempt increment
    fail502 = false;
    failTimeout = false;

    const retry1Res = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/retry-failed`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(retry1Res.status).toBe(200);
    const retry1Body = (await retry1Res.json()) as {
      requeuedCount: number;
      run: {
        status: string;
        processedCount: number;
        succeededCount: number;
        failedCount: number;
        remainingPending: number;
      };
    };
    expect(retry1Body.requeuedCount).toBe(3);
    expect(retry1Body.run.status).toBe("RUNNING");
    expect(retry1Body.run.succeededCount).toBe(2);
    expect(retry1Body.run.failedCount).toBe(0);
    expect(retry1Body.run.remainingPending).toBe(3);

    // Execute retry step (re-authenticates lazily even though sync_sessions was purged after completion)
    const retryStep1Res = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(retryStep1Res.status).toBe(200);
    const retryStep1 = (await retryStep1Res.json()) as {
      batchProcessed: number;
      batchSucceeded: number;
      batchFailed: number;
      done: boolean;
      run: { status: string; succeededCount: number; failedCount: number };
    };
    expect(retryStep1.batchProcessed).toBe(3);
    expect(retryStep1.batchSucceeded).toBe(2);
    expect(retryStep1.batchFailed).toBe(1);
    expect(retryStep1.done).toBe(true);
    expect(retryStep1.run.status).toBe("COMPLETED");
    expect(retryStep1.run.succeededCount).toBe(4);
    expect(retryStep1.run.failedCount).toBe(1);

    // Only 004 remains in failures with attempts = 2
    const failuresAfterRetry1Res = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/failures`, {
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    const failuresAfterRetry1 = (await failuresAfterRetry1Res.json()) as {
      failures: Array<{ osmId: string; attempts: number; lastErrorCode: string }>;
    };
    expect(failuresAfterRetry1.failures).toHaveLength(1);
    expect(failuresAfterRetry1.failures[0]).toMatchObject({
      osmId: "osm-5406-004",
      attempts: 2,
      lastErrorCode: "SCOPE_MISMATCH",
    });

    // Fix 004 and retry-failed once more -> all 5/5 resolved
    failScope = false;
    const retry2Res = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/retry-failed`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(retry2Res.status).toBe(200);
    const retry2Body = (await retry2Res.json()) as { requeuedCount: number };
    expect(retry2Body.requeuedCount).toBe(1);

    const retryStep2Res = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(retryStep2Res.status).toBe(200);
    const retryStep2 = (await retryStep2Res.json()) as {
      done: boolean;
      run: { status: string; succeededCount: number; failedCount: number };
    };
    expect(retryStep2.done).toBe(true);
    expect(retryStep2.run.status).toBe("COMPLETED");
    expect(retryStep2.run.succeededCount).toBe(5);
    expect(retryStep2.run.failedCount).toBe(0);

    // Failures list is now empty, and retrying again returns 400 NO_FAILED_ITEMS
    const emptyFailuresRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/failures`, {
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    const emptyFailures = (await emptyFailuresRes.json()) as { failures: unknown[] };
    expect(emptyFailures.failures).toEqual([]);

    const noFailedRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/retry-failed`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    expect(noFailedRes.status).toBe(400);
    const noFailedBody = (await noFailedRes.json()) as { error: { code: string } };
    expect(noFailedBody.error.code).toBe("NO_FAILED_ITEMS");

    // Verify retry-failed runs and their completions are audited in audit_logs
    const retryAudits = await d1.db
      .prepare(
        "SELECT action_type, metadata_json FROM audit_logs WHERE target_id = ? ORDER BY id ASC",
      )
      .bind(run.runId)
      .all<{ action_type: string; metadata_json: string }>();
    const retryStarts = retryAudits.results.filter((r) => r.action_type === "SYNC_START");
    const retryCompletes = retryAudits.results.filter((r) => r.action_type === "SYNC_COMPLETE");
    expect(retryStarts.length).toBe(3); // initial + 2 retries
    expect(retryCompletes.length).toBe(3); // initial + 2 retries
    expect(JSON.parse(retryStarts[1]!.metadata_json)).toMatchObject({
      retryFailed: true,
      requeuedCount: 3,
    });
    expect(JSON.parse(retryCompletes[2]!.metadata_json)).toMatchObject({
      succeededCount: 5,
      failedCount: 0,
    });
  });

  it("prevents concurrent resume/retry lock races via CAS and reverts to PAUSED on transient resume auth outage without 15-minute lockout", async () => {
    let currentTimeMs = Date.parse("2026-11-26T12:00:00.000Z");
    const volunteers = makeVolunteerFixtures(23);
    let failLogin = false;
    const baseServer = createFakeThaiPhcServer(volunteers);
    const authFlakyFetch: typeof fetch = async (input, init) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (new URL(url).pathname === "/api/v1/auth/login/json" && failLogin) {
        return new Response("Auth Service Unavailable", { status: 502 });
      }
      return baseServer.fetchImpl(input, init);
    };

    const app = createApp({
      verifyAccessJwt: acceptOperatorJwt,
      thaiPhcFetch: authFlakyFetch,
      now: () => currentTimeMs,
    });

    const planRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/plan", {
        method: "POST",
        headers: {
          "Cf-Access-Jwt-Assertion": "valid-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode: "FULL_REFRESH" }),
      }),
      makeEnv(),
    );
    const { run } = (await planRes.json()) as { run: { runId: string } };

    // Step 1 (20 processed, 3 pending) then pause
    await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/pause`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );

    // Simulate missing session + transient upstream auth 502 on resume
    await d1.db.prepare("DELETE FROM sync_sessions WHERE run_id = ?").bind(run.runId).run();
    failLogin = true;

    const failedResumeRes = await app.fetch(
      portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ resume: true }),
      }),
      makeEnv(),
    );
    expect(failedResumeRes.status).toBe(502);

    // Run MUST revert cleanly to PAUSED so operator can resume immediately when auth recovers
    const activeAfterAuthFailRes = await app.fetch(
      portalRequest("https://portal.example/api/sync/active", {
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeEnv(),
    );
    const activeAfterAuthFail = (await activeAfterAuthFailRes.json()) as {
      activeRun: { status: string } | null;
    };
    expect(activeAfterAuthFail.activeRun?.status).toBe("PAUSED");

    // Auth recovers: two operators click Resume simultaneously -> CAS allows only one (200) and rejects the racer (409)
    failLogin = false;
    currentTimeMs += 5000;
    const [r1, r2] = await Promise.all([
      app.fetch(
        portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
          method: "POST",
          headers: { "Cf-Access-Jwt-Assertion": "valid-jwt", "Content-Type": "application/json" },
          body: JSON.stringify({ resume: true }),
        }),
        makeEnv(),
      ),
      app.fetch(
        portalRequest(`https://portal.example/api/sync/${run.runId}/step`, {
          method: "POST",
          headers: { "Cf-Access-Jwt-Assertion": "valid-jwt", "Content-Type": "application/json" },
          body: JSON.stringify({ resume: true }),
        }),
        makeEnv(),
      ),
    ]);
    expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([200, 409]);
  });

  const OPERATOR_A = "operator.a@moph.go.th";
  const OPERATOR_B = "operator.b@moph.go.th";
  const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

  /** A portal whose signed-in operator, clock, encryption key and ThaiPHC failures the test controls. */
  function createSyncPortal(volunteerCount = 23) {
    const server = createFakeThaiPhcServer(makeVolunteerFixtures(volunteerCount));
    const state = {
      operatorEmail: OPERATOR_A,
      nowMs: Date.parse("2026-11-26T10:00:00.000Z"),
      sessionKey: TEST_SYNC_ENC_KEY as string | undefined,
      failingPath: null as string | null,
      /** Replaces the answer of ThaiPHC for the paths that the test chooses. */
      answerInstead: (() => null) as (path: string) => Response | null,
      /** Runs before ThaiPHC answers, to act while the portal waits for it. */
      beforeAnswer: (async () => {}) as (path: string) => Promise<void>,
    };
    const app = createApp({
      verifyAccessJwt: async () => ({ email: state.operatorEmail, subject: "sub-op" }),
      thaiPhcFetch: async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input);
        await state.beforeAnswer(url.pathname);
        if (url.pathname === state.failingPath) {
          return new Response("secret-upstream-body", { status: 502 });
        }
        return state.answerInstead(url.pathname) ?? server.fetchImpl(input, init);
      },
      now: () => state.nowMs,
    });

    const post = async (path: string, body?: unknown) =>
      app.fetch(
        portalRequest(`https://portal.example/api/sync/${path}`, {
          method: "POST",
          headers: { "Cf-Access-Jwt-Assertion": "valid-jwt", "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
        makeEnv({ SYNC_SESSION_ENC_KEY: state.sessionKey }),
      );

    const plan = async () => {
      const response = await post("plan", { mode: "FULL_REFRESH" });
      expect(response.status).toBe(200);
      return ((await response.json()) as { run: { runId: string } }).run.runId;
    };

    const countSignIns = () =>
      server.calls.filter((call) => call.url.endsWith(SIGN_IN_PATH)).length;

    return { app, state, post, plan, countSignIns, calls: server.calls };
  }

  async function readAuditRows(actionTypes: string[]) {
    const rows = await d1.db
      .prepare(
        "SELECT actor_email, action_type, target_id, metadata_json, created_at_utc FROM audit_logs ORDER BY id ASC",
      )
      .all<{
        actor_email: string;
        action_type: string;
        target_id: string;
        metadata_json: string;
        created_at_utc: string;
      }>();
    return rows.results
      .filter((row) => actionTypes.includes(row.action_type))
      .map(({ metadata_json, ...row }) => ({
        ...row,
        metadata: JSON.parse(metadata_json) as Record<string, unknown>,
      }));
  }

  async function readFailures(runId: string) {
    const rows = await d1.db
      .prepare("SELECT osm_id, last_error_code FROM sync_queue WHERE run_id = ? AND status = ?")
      .bind(runId, "FAILED")
      .all<{ osm_id: string; last_error_code: string }>();
    return rows.results;
  }

  async function readRunStatus(runId: string) {
    const run = await d1.db
      .prepare("SELECT status FROM sync_runs WHERE run_id = ?")
      .bind(runId)
      .first<{ status: string }>();
    return run?.status;
  }

  interface StoredSession {
    run_id: string;
    encrypted_payload: string;
    iv_b64: string;
  }

  async function readSessions() {
    const rows = await d1.db
      .prepare("SELECT run_id, encrypted_payload, iv_b64 FROM sync_sessions")
      .all<StoredSession>();
    return rows.results;
  }

  const SYNC_EVENTS = [
    "SYNC_START",
    "SYNC_PAUSE",
    "SYNC_AUTO_PAUSE",
    "SYNC_TAKEOVER",
    "SYNC_FAIL",
    "SYNC_COMPLETE",
  ];

  type SyncPortal = ReturnType<typeof createSyncPortal>;

  /** Acts once, while the portal waits for ThaiPHC to answer the given path. */
  function actDuring({ state }: SyncPortal, path: string, act: (runId: string) => Promise<void>) {
    state.beforeAnswer = async (requestedPath) => {
      if (requestedPath !== path) {
        return;
      }
      state.beforeAnswer = async () => {};
      const run = await d1.db
        .prepare("SELECT run_id FROM sync_runs WHERE status = 'RUNNING'")
        .first<{ run_id: string }>();
      await act(run!.run_id);
    };
  }

  async function readEvents(runId: string) {
    const rows = await readAuditRows(SYNC_EVENTS);
    return rows
      .filter((row) => row.target_id === runId)
      .map((row) => [row.action_type, row.actor_email]);
  }

  describe("audit log entries for pauses, failures and takeovers", () => {
    it("records who paused a run, once, even when the request is repeated or sent twice at once", async () => {
      const { state, post, plan } = createSyncPortal();
      const runId = await plan();
      expect((await post(`${runId}/step`)).status).toBe(200);

      state.operatorEmail = OPERATOR_B;
      const responses = await Promise.all([post(`${runId}/pause`), post(`${runId}/pause`)]);
      responses.push(await post(`${runId}/pause`));
      expect(responses.map((response) => response.status)).toEqual([200, 200, 200]);

      expect(await readAuditRows(["SYNC_PAUSE"])).toEqual([
        {
          actor_email: OPERATOR_B,
          action_type: "SYNC_PAUSE",
          target_id: runId,
          created_at_utc: "2026-11-26T10:00:00.000Z",
          metadata: {
            syncMode: "FULL_REFRESH",
            targetSubdistrictCode: null,
            startedByEmail: OPERATOR_A,
            totalQueued: 23,
            processedCount: 20,
            succeededCount: 20,
            failedCount: 0,
          },
        },
      ]);

      // A run that can no longer be paused adds nothing
      expect((await post(`${runId}/step`, { resume: true })).status).toBe(200);
      expect((await post(`${runId}/pause`)).status).toBe(409);
      expect(await readAuditRows(["SYNC_PAUSE"])).toHaveLength(1);
    });

    it("records a run that fails while it is being planned, with its error code and no upstream content", async () => {
      const { state, post } = createSyncPortal();
      const failures = [
        ["/api/v1/auth/login/json", "UPSTREAM_LOGIN_HTTP_502"],
        ["/api/v1/lookups/banks", "LOOKUP_FETCH_FAILED_BANKS"],
        ["/api/v1/dashboard/assignments", "ASSIGNMENTS_FETCH_FAILED_HTTP_502"],
      ] as const;
      for (const [path] of failures) {
        state.failingPath = path;
        expect((await post("plan")).status).toBe(502);
      }

      const rows = await readAuditRows(["SYNC_FAIL"]);
      expect(rows.map((row) => row.metadata.errorCode)).toEqual(failures.map(([, code]) => code));
      expect(rows.map((row) => row.actor_email)).toEqual([OPERATOR_A, OPERATOR_A, OPERATOR_A]);
      const failedRuns = await d1.db
        .prepare("SELECT run_id FROM sync_runs WHERE status = 'FAILED' ORDER BY rowid ASC")
        .all<{ run_id: string }>();
      expect(rows.map((row) => row.target_id)).toEqual(failedRuns.results.map((run) => run.run_id));
      expect(JSON.stringify(rows)).not.toMatch(/secret-|fake-(access|refresh)-token/);
    });

    it("records a stalled run as failed, and who took over, when another operator starts a new one", async () => {
      const { state, post, plan } = createSyncPortal();
      const stalledRunId = await plan();

      state.nowMs += FIFTEEN_MINUTES_MS;
      state.operatorEmail = OPERATOR_B;
      const responses = await Promise.all([post("plan"), post("plan")]);
      expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);

      const rows = await readAuditRows(["SYNC_TAKEOVER", "SYNC_FAIL"]);
      expect(rows).toMatchObject([
        {
          actor_email: OPERATOR_B,
          action_type: "SYNC_TAKEOVER",
          target_id: stalledRunId,
          metadata: { startedByEmail: OPERATOR_A, outcome: "EXPIRED" },
        },
        {
          actor_email: OPERATOR_A,
          action_type: "SYNC_FAIL",
          target_id: stalledRunId,
          metadata: { startedByEmail: OPERATOR_A, errorCode: "STALE_LOCK_EXPIRED" },
        },
      ]);
    });

    it("records who took over when a stalled run is continued", async () => {
      const { state, post, plan } = createSyncPortal();
      const runId = await plan();

      state.nowMs += FIFTEEN_MINUTES_MS;
      state.operatorEmail = OPERATOR_B;
      const responses = await Promise.all([post(`${runId}/step`), post(`${runId}/step`)]);
      expect(responses.map((response) => response.status)).toContain(200);
      // The next chunk belongs to the same takeover
      expect((await post(`${runId}/step`)).status).toBe(200);

      const rows = await readAuditRows(["SYNC_TAKEOVER", "SYNC_FAIL"]);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actor_email: OPERATOR_B,
        action_type: "SYNC_TAKEOVER",
        target_id: runId,
        metadata: { startedByEmail: OPERATOR_A, outcome: "CONTINUED" },
      });
    });

    it("records who took over when the failed items of a stalled run are retried", async () => {
      const { state, post, plan } = createSyncPortal();
      const runId = await plan();
      state.failingPath = "/api/v1/osm/osm-5406-001";
      expect((await post(`${runId}/step`)).status).toBe(200);

      state.failingPath = null;
      state.nowMs += FIFTEEN_MINUTES_MS;
      state.operatorEmail = OPERATOR_B;
      expect((await post(`${runId}/retry-failed`)).status).toBe(200);
      expect((await post(`${runId}/retry-failed`)).status).toBe(409);

      const rows = await readAuditRows(["SYNC_TAKEOVER", "SYNC_FAIL"]);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actor_email: OPERATOR_B,
        target_id: runId,
        metadata: { startedByEmail: OPERATOR_A, outcome: "RETRIED" },
      });
    });

    it("records a pause that the portal makes itself when ThaiPHC sign-in fails, apart from operator pauses", async () => {
      const { state, post, plan } = createSyncPortal();
      const runId = await plan();
      expect((await post(`${runId}/step`)).status).toBe(200);

      // The access token has expired, and neither refreshing it nor signing in again works
      state.nowMs += 10 * 60 * 1000;
      state.operatorEmail = OPERATOR_B;
      state.failingPath = "/api/v1/auth/login/json";
      expect((await post(`${runId}/step`)).status).toBe(502);

      const pauses = await readAuditRows(["SYNC_PAUSE", "SYNC_AUTO_PAUSE"]);
      expect(pauses).toHaveLength(1);
      expect(pauses[0]).toMatchObject({
        actor_email: OPERATOR_B,
        action_type: "SYNC_AUTO_PAUSE",
        target_id: runId,
        metadata: { startedByEmail: OPERATOR_A, errorCode: "UPSTREAM_TOKEN_REFRESH_FAILED" },
      });

      // Resuming without a stored session fails at sign-in, which is a new pause
      await d1.db.prepare("DELETE FROM sync_sessions WHERE run_id = ?").bind(runId).run();
      expect((await post(`${runId}/step`, { resume: true })).status).toBe(502);
      const errorCodes = (await readAuditRows(["SYNC_AUTO_PAUSE"])).map(
        (row) => row.metadata.errorCode,
      );
      expect(errorCodes).toEqual(["UPSTREAM_TOKEN_REFRESH_FAILED", "UPSTREAM_LOGIN_HTTP_502"]);
      expect(JSON.stringify(await readAuditRows(["SYNC_AUTO_PAUSE"]))).not.toMatch(
        /secret-|fake-(access|refresh)-token/,
      );
    });

    it("records a planning failure even if the run was stepped before its queue was ready", async () => {
      const { state, post } = createSyncPortal();
      state.failingPath = "/api/v1/dashboard/assignments";
      state.beforeAnswer = async (path) => {
        if (path !== state.failingPath) {
          return;
        }
        const run = await d1.db.prepare("SELECT run_id FROM sync_runs").first<{ run_id: string }>();
        expect((await post(`${run!.run_id}/step`)).status).toBe(409);
      };

      expect((await post("plan")).status).toBe(502);

      expect(await readAuditRows(["SYNC_FAIL"])).toMatchObject([
        { actor_email: OPERATOR_A, metadata: { errorCode: "ASSIGNMENTS_FETCH_FAILED_HTTP_502" } },
      ]);
      const run = await d1.db.prepare("SELECT status FROM sync_runs").first<{ status: string }>();
      expect(run?.status).toBe("FAILED");
    });

    it("records one completion when the last step is sent twice at once", async () => {
      const { post, plan } = createSyncPortal(3);
      const runId = await plan();

      const responses = await Promise.all([post(`${runId}/step`), post(`${runId}/step`)]);
      expect(responses.map((response) => response.status)).toEqual([200, 200]);

      expect(await readAuditRows(["SYNC_COMPLETE"])).toHaveLength(1);
    });
  });

  describe("stored ThaiPHC sessions and their encryption key", () => {
    async function overwriteSession(runId: string, encryptedPayload: string, ivB64: string) {
      const result = await d1.db
        .prepare("UPDATE sync_sessions SET encrypted_payload = ?, iv_b64 = ? WHERE run_id = ?")
        .bind(encryptedPayload, ivB64, runId)
        .run();
      expect(result.meta.changes).toBe(1);
    }

    /** Encrypts as the portal did before sessions were tied to their run. */
    async function encryptWithoutRun() {
      const key = await crypto.subtle.importKey(
        "raw",
        Buffer.from(TEST_SYNC_ENC_KEY, "base64"),
        "AES-GCM",
        false,
        ["encrypt"],
      );
      const iv = Buffer.alloc(12, 1);
      const tokens = { accessToken: "old-access-token", refreshToken: "old-refresh-token" };
      const encrypted = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        Buffer.from(JSON.stringify(tokens)),
      );
      return {
        payload: Buffer.from(encrypted).toString("base64"),
        iv: iv.toString("base64"),
      };
    }

    it("removes the stored session when an operator pauses, and signs in again on resume", async () => {
      const { post, plan, countSignIns } = createSyncPortal();
      const runId = await plan();
      expect((await post(`${runId}/step`)).status).toBe(200);
      expect(await readSessions()).toHaveLength(1);
      expect(countSignIns()).toBe(1);

      expect((await post(`${runId}/pause`)).status).toBe(200);
      expect(await readSessions()).toEqual([]);

      const resumed = await post(`${runId}/step`, { resume: true });
      expect(resumed.status).toBe(200);
      expect(await resumed.json()).toMatchObject({ done: true, run: { succeededCount: 23 } });
      expect(countSignIns()).toBe(2);
    });

    it("removes the stored session when the portal pauses the run itself", async () => {
      const { state, post, plan } = createSyncPortal();
      const runId = await plan();

      state.nowMs += 10 * 60 * 1000;
      state.failingPath = SIGN_IN_PATH;
      expect((await post(`${runId}/step`)).status).toBe(502);

      expect(await readRunStatus(runId)).toBe("PAUSED");
      expect(await readSessions()).toEqual([]);
    });

    it("stores no session when an operator pauses while the portal is signing in or refreshing", async () => {
      const portal = createSyncPortal(60);
      const { state, post, plan } = portal;
      const runId = await plan();
      const pauseDuring = (path: string) =>
        actDuring(portal, path, async () => {
          expect((await post(`${runId}/pause`)).status).toBe(200);
        });

      // The access token has expired, so the step refreshes it first
      state.nowMs += 10 * 60 * 1000;
      pauseDuring(REFRESH_PATH);
      expect((await post(`${runId}/step`)).status).toBe(200);
      expect(await readRunStatus(runId)).toBe("PAUSED");
      expect(await readSessions()).toEqual([]);

      // Resuming has no session, so the step signs in first
      pauseDuring(SIGN_IN_PATH);
      expect((await post(`${runId}/step`, { resume: true })).status).toBe(200);
      expect(await readRunStatus(runId)).toBe("PAUSED");
      expect(await readSessions()).toEqual([]);
    });

    it("continues running and paused runs after the encryption key changes", async () => {
      const { state, post, plan, countSignIns } = createSyncPortal(60);
      const runId = await plan();
      expect((await post(`${runId}/step`)).status).toBe(200);

      state.sessionKey = OTHER_SYNC_ENC_KEY;
      expect((await post(`${runId}/step`)).status).toBe(200);
      expect(countSignIns()).toBe(2);

      expect((await post(`${runId}/pause`)).status).toBe(200);
      state.sessionKey = TEST_SYNC_ENC_KEY;
      const resumed = await post(`${runId}/step`, { resume: true });
      expect(resumed.status).toBe(200);
      expect(await resumed.json()).toMatchObject({ done: true, run: { succeededCount: 60 } });
    });

    it("signs in again when a session was stored before sessions were tied to their run, or is damaged", async () => {
      const { state, post, plan, countSignIns, calls } = createSyncPortal(80);
      const runId = await plan();
      const before = await encryptWithoutRun();

      await overwriteSession(runId, before.payload, before.iv);
      expect((await post(`${runId}/step`)).status).toBe(200);
      expect(countSignIns()).toBe(2);

      // A run that an earlier version paused still has its session
      await overwriteSession(runId, before.payload, before.iv);
      await d1.db.prepare("UPDATE sync_runs SET status = 'PAUSED'").run();
      expect((await post(`${runId}/step`, { resume: true })).status).toBe(200);
      expect(countSignIns()).toBe(3);
      expect(calls.map((call) => call.authorization)).not.toContain("Bearer old-access-token");

      await overwriteSession(runId, "not base64!", "");
      expect((await post(`${runId}/step`)).status).toBe(200);
      expect(countSignIns()).toBe(4);

      // If signing in fails too, the run is paused instead of holding the lock
      await overwriteSession(runId, before.payload, before.iv);
      state.failingPath = SIGN_IN_PATH;
      expect((await post(`${runId}/step`)).status).toBe(502);
      expect(await readRunStatus(runId)).toBe("PAUSED");
      expect(await readSessions()).toEqual([]);
    });

    it("does not use a session stored for another run", async () => {
      const { post, plan, countSignIns } = createSyncPortal();
      const firstRunId = await plan();
      const [firstSession] = await readSessions();
      expect((await post(`${firstRunId}/pause`)).status).toBe(200);

      const secondRunId = await plan();
      expect(countSignIns()).toBe(2);
      await overwriteSession(secondRunId, firstSession!.encrypted_payload, firstSession!.iv_b64);

      expect((await post(`${secondRunId}/step`)).status).toBe(200);
      expect(countSignIns()).toBe(3);
    });

    it("clears a session that an earlier version left on a paused run when the next sync starts", async () => {
      const { post, plan } = createSyncPortal();
      const pausedRunId = await plan();
      const [session] = await readSessions();
      expect((await post(`${pausedRunId}/pause`)).status).toBe(200);
      await d1.db
        .prepare("INSERT INTO sync_sessions VALUES (?, ?, ?, ?, ?, ?)")
        .bind(pausedRunId, session!.encrypted_payload, session!.iv_b64, "", "", "")
        .run();

      const nextRunId = await plan();
      expect((await readSessions()).map((row) => row.run_id)).toEqual([nextRunId]);
    });

    it("accepts only a 32-byte Base64 key and refuses anything else without revealing it", async () => {
      const { state, post, plan, calls } = createSyncPortal(60);
      const runId = await plan();
      const callsBefore = calls.length;

      const invalidKeys = {
        "long text": "synthetic passphrase ".repeat(3).trim(),
        "43 letters": "a".repeat(43),
        "32 characters": "b".repeat(32),
        hex: Buffer.alloc(32, 7).toString("hex"),
        "31 bytes": Buffer.alloc(31, 7).toString("base64"),
        "33 bytes": Buffer.alloc(33, 7).toString("base64"),
        "no padding": Buffer.alloc(32, 7).toString("base64").replace("=", ""),
        "URL-safe alphabet": Buffer.alloc(32, 255).toString("base64").replaceAll("/", "_"),
        "space inside": OTHER_SYNC_ENC_KEY.replace("H", " H"),
      };
      for (const [name, key] of Object.entries(invalidKeys)) {
        state.sessionKey = key;
        for (const path of ["plan", `${runId}/step`]) {
          const response = await post(path);
          const text = await response.text();
          expect(response.status, name).toBe(503);
          expect(JSON.parse(text), name).toMatchObject({
            error: { code: "SYNC_SESSION_KEY_INVALID" },
          });
          expect(text, name).toContain("openssl rand -base64 32");
          expect(text, name).not.toContain(key);
        }
      }

      for (const key of [undefined, "", "  "]) {
        state.sessionKey = key;
        const response = await post(`${runId}/step`);
        expect(response.status).toBe(503);
        expect(await response.json()).toMatchObject({
          error: { code: "SYNC_SESSION_KEY_NOT_CONFIGURED" },
        });
      }

      // Nothing was sent or changed, and pausing needs no key
      expect(calls).toHaveLength(callsBefore);
      expect(await readRunStatus(runId)).toBe("RUNNING");
      expect((await post(`${runId}/pause`)).status).toBe(200);

      // A line break from the command that uploaded the key is harmless
      state.sessionKey = `${OTHER_SYNC_ENC_KEY}\n`;
      expect((await post(`${runId}/step`, { resume: true })).status).toBe(200);
    });
  });

  describe("runs paused or taken over while they are being planned", () => {
    async function countQueued(runId: string) {
      const row = await d1.db
        .prepare("SELECT COUNT(*) AS n FROM sync_queue WHERE run_id = ?")
        .bind(runId)
        .first<{ n: number }>();
      return row?.n;
    }

    it.each([SIGN_IN_PATH, "/api/v1/lookups/banks", ASSIGNMENTS_PATH])(
      "keeps a pause made while waiting for %s, and resumes with the whole queue",
      async (path) => {
        const portal = createSyncPortal(23);
        const { state, post } = portal;
        actDuring(portal, path, async (runId) => {
          state.operatorEmail = OPERATOR_B;
          expect((await post(`${runId}/pause`)).status).toBe(200);
        });

        const planned = await post("plan", { mode: "FULL_REFRESH" });
        expect(planned.status).toBe(200);
        const body = (await planned.json()) as { run: { runId: string } };
        expect(body).toMatchObject({
          done: false,
          run: { status: "PAUSED", totalQueued: 23, remainingPending: 23, finishedAtUtc: null },
        });
        const { runId } = body.run;
        expect(await readRunStatus(runId)).toBe("PAUSED");

        expect((await post(`${runId}/step`, { resume: true })).status).toBe(200);
        const finished = await post(`${runId}/step`);
        expect(await finished.json()).toMatchObject({ done: true, run: { succeededCount: 23 } });
        expect(await readEvents(runId)).toEqual([
          ["SYNC_PAUSE", OPERATOR_B],
          ["SYNC_START", OPERATOR_A],
          ["SYNC_COMPLETE", OPERATOR_B],
        ]);
      },
    );

    it("keeps the pause when nothing was queued, and records the completion only on resume", async () => {
      const portal = createSyncPortal(3);
      const { state, post, plan } = portal;
      expect((await post(`${await plan()}/step`)).status).toBe(200);

      actDuring(portal, ASSIGNMENTS_PATH, async (runId) => {
        state.operatorEmail = OPERATOR_B;
        expect((await post(`${runId}/pause`)).status).toBe(200);
      });
      const planned = await post("plan", { mode: "INCREMENTAL" });
      const body = (await planned.json()) as { run: { runId: string } };
      expect(body).toMatchObject({
        done: false,
        run: { status: "PAUSED", totalQueued: 0, finishedAtUtc: null },
      });
      const { runId } = body.run;
      const eventsWhilePaused = [
        ["SYNC_PAUSE", OPERATOR_B],
        ["SYNC_START", OPERATOR_A],
      ];
      expect(await readEvents(runId)).toEqual(eventsWhilePaused);

      const resumed = await post(`${runId}/step`, { resume: true });
      expect(await resumed.json()).toMatchObject({ done: true, run: { status: "COMPLETED" } });
      expect(await readEvents(runId)).toEqual([
        ...eventsWhilePaused,
        ["SYNC_COMPLETE", OPERATOR_B],
      ]);
    });

    it("leaves the lock to a run that started while the paused one was still being planned", async () => {
      const portal = createSyncPortal(3);
      const { post, plan } = portal;
      let otherRunId = "";
      actDuring(portal, ASSIGNMENTS_PATH, async (runId) => {
        expect((await post(`${runId}/pause`)).status).toBe(200);
        otherRunId = await plan();
      });

      const pausedRunId = await plan();
      expect(await readRunStatus(pausedRunId)).toBe("PAUSED");
      expect(await readRunStatus(otherRunId)).toBe("RUNNING");
      expect((await post(`${pausedRunId}/step`, { resume: true })).status).toBe(409);

      expect((await post(`${otherRunId}/step`)).status).toBe(200);
      const resumed = await post(`${pausedRunId}/step`, { resume: true });
      expect(await resumed.json()).toMatchObject({ done: true, run: { succeededCount: 3 } });
    });

    it("does not revive a run that was taken over while it was being planned", async () => {
      const portal = createSyncPortal(3);
      const { state, post, plan } = portal;
      let expiredRunId = "";
      let newRunId = "";
      actDuring(portal, ASSIGNMENTS_PATH, async (runId) => {
        expiredRunId = runId;
        state.nowMs += FIFTEEN_MINUTES_MS;
        state.operatorEmail = OPERATOR_B;
        newRunId = await plan();
      });

      const response = await post("plan");
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ error: { code: "SYNC_PLAN_EXPIRED" } });

      expect(await readRunStatus(expiredRunId)).toBe("FAILED");
      expect(await countQueued(expiredRunId)).toBe(0);
      expect(await readEvents(expiredRunId)).toEqual([
        ["SYNC_TAKEOVER", OPERATOR_B],
        ["SYNC_FAIL", OPERATOR_A],
      ]);
      expect(await readRunStatus(newRunId)).toBe("RUNNING");
    });

    it("refuses to resume a paused run until its queue is ready", async () => {
      const portal = createSyncPortal(3);
      const { post, plan } = portal;
      actDuring(portal, ASSIGNMENTS_PATH, async (runId) => {
        expect((await post(`${runId}/pause`)).status).toBe(200);
        const early = await post(`${runId}/step`, { resume: true });
        expect(early.status).toBe(409);
        expect(await early.json()).toMatchObject({ error: { code: "SYNC_PLAN_NOT_READY" } });
        expect(await readRunStatus(runId)).toBe("PAUSED");
      });

      const runId = await plan();
      const resumed = await post(`${runId}/step`, { resume: true });
      expect(await resumed.json()).toMatchObject({ done: true, run: { succeededCount: 3 } });
      expect((await readEvents(runId)).map(([action]) => action)).toEqual([
        "SYNC_PAUSE",
        "SYNC_START",
        "SYNC_COMPLETE",
      ]);
    });

    it.each([true, false])(
      "ends a run whose planning went silent when someone continues it (paused first: %s)",
      async (pausedFirst) => {
        const portal = createSyncPortal(3);
        const { state, post } = portal;
        let silentRunId = "";
        actDuring(portal, ASSIGNMENTS_PATH, async (runId) => {
          silentRunId = runId;
          if (pausedFirst) {
            expect((await post(`${runId}/pause`)).status).toBe(200);
          }
          state.nowMs += FIFTEEN_MINUTES_MS;
          state.operatorEmail = OPERATOR_B;
          const response = await post(`${runId}/step`, { resume: true });
          expect(response.status).toBe(409);
          expect(await response.json()).toMatchObject({ error: { code: "SYNC_PLAN_EXPIRED" } });
        });

        expect((await post("plan")).status).toBe(409);
        expect(await readRunStatus(silentRunId)).toBe("FAILED");
        expect(await readEvents(silentRunId)).toEqual([
          ...(pausedFirst ? [["SYNC_PAUSE", OPERATOR_A]] : []),
          ["SYNC_TAKEOVER", OPERATOR_B],
          ["SYNC_FAIL", OPERATOR_A],
        ]);
      },
    );

    it("completes a run paused during planning on resume even if ThaiPHC listed no volunteers", async () => {
      const portal = createSyncPortal(0);
      const { post, plan } = portal;
      actDuring(portal, ASSIGNMENTS_PATH, async (runId) => {
        expect((await post(`${runId}/pause`)).status).toBe(200);
      });

      const runId = await plan();
      expect(await readRunStatus(runId)).toBe("PAUSED");
      const resumed = await post(`${runId}/step`, { resume: true });
      expect(await resumed.json()).toMatchObject({ done: true, run: { status: "COMPLETED" } });
      expect((await readEvents(runId)).map(([action]) => action)).toEqual([
        "SYNC_PAUSE",
        "SYNC_START",
        "SYNC_COMPLETE",
      ]);
    });

    it("does not say a run has ended when its slow planning finished just before it was expired", async () => {
      const portal = createSyncPortal(3);
      const { state, post, plan } = portal;
      const harness = d1;
      let early: Promise<Response> | undefined;
      actDuring(portal, ASSIGNMENTS_PATH, async (runId) => {
        state.nowMs += FIFTEEN_MINUTES_MS;
        await new Promise<void>((stepIsExpiring) => {
          // Only this step gets a database that holds its expiry until the plan is stored
          const slowDb = {
            prepare: (sql: string) => harness.db.prepare(sql),
            batch: async (statements: D1PreparedStatement[]) => {
              stepIsExpiring();
              await expect.poll(() => countQueued(runId), { timeout: 5000 }).toBe(3);
              return harness.db.batch(statements);
            },
          } as unknown as D1Database;
          d1 = { ...harness, db: slowDb };
          early = post(`${runId}/step`);
          d1 = harness;
        });
      });

      const runId = await plan();
      const response = await early!;
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ error: { code: "SYNC_PLAN_NOT_READY" } });
      expect(await readRunStatus(runId)).toBe("RUNNING");
      expect((await post(`${runId}/step`)).status).toBe(200);
    });

    it("marks a paused run as failed when its planning fails, because it has no queue to resume", async () => {
      const portal = createSyncPortal(3);
      const { state, post } = portal;
      state.failingPath = ASSIGNMENTS_PATH;
      let pausedRunId = "";
      actDuring(portal, ASSIGNMENTS_PATH, async (runId) => {
        pausedRunId = runId;
        expect((await post(`${runId}/pause`)).status).toBe(200);
      });

      expect((await post("plan")).status).toBe(502);
      expect(await readRunStatus(pausedRunId)).toBe("FAILED");
      expect((await readEvents(pausedRunId)).map(([action]) => action)).toEqual([
        "SYNC_PAUSE",
        "SYNC_FAIL",
      ]);
    });

    it("does not pause a run that someone resumed while an earlier step was still signing in", async () => {
      const portal = createSyncPortal(60);
      const { state, post, plan } = portal;
      const runId = await plan();
      expect((await post(`${runId}/pause`)).status).toBe(200);

      actDuring(portal, SIGN_IN_PATH, async () => {
        state.nowMs += 1000;
        expect((await post(`${runId}/pause`)).status).toBe(200);
        state.nowMs += 1000;
        expect((await post(`${runId}/step`, { resume: true })).status).toBe(200);
        state.failingPath = SIGN_IN_PATH;
      });

      expect((await post(`${runId}/step`, { resume: true })).status).toBe(502);
      expect(await readRunStatus(runId)).toBe("RUNNING");
      expect(await readAuditRows(["SYNC_AUTO_PAUSE"])).toEqual([]);
    });
  });

  describe("a run that is paused between two requests of the console running it", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    async function readRun(runId: string) {
      return d1.db.prepare("SELECT * FROM sync_runs WHERE run_id = ?").bind(runId).first();
    }

    /**
     * Lets another request in after the given request has read the run, just before it changes it, or
     * just after.
     */
    async function sendWhile(
      send: () => Promise<Response>,
      act: () => Promise<void>,
      moment: "before" | "after" = "before",
    ) {
      const harness = d1;
      const slowDb = {
        prepare: (sql: string) => harness.db.prepare(sql),
        batch: async (statements: D1PreparedStatement[]) => {
          if (moment === "before") {
            await act();
          }
          const results = await harness.db.batch(statements);
          if (moment === "after") {
            await act();
          }
          return results;
        },
      } as unknown as D1Database;
      d1 = { ...harness, db: slowDb };
      const pending = send();
      d1 = harness;
      return pending;
    }

    it.each([
      ["no body", undefined],
      ["an empty object", {}],
      ["resume: false", { resume: false }],
    ])(
      "stays paused when the next step has %s, and resumes the whole queue when an operator asks",
      async (_label, body) => {
        const { state, post, plan, calls } = createSyncPortal(43);
        const runId = await plan();
        expect((await post(`${runId}/step`, body)).status).toBe(200);
        state.operatorEmail = OPERATOR_B;
        expect((await post(`${runId}/pause`)).status).toBe(200);
        const pausedRun = await readRun(runId);
        const callsBefore = calls.length;

        state.operatorEmail = OPERATOR_A;
        state.nowMs += 1000;
        const continued = await post(`${runId}/step`, body);
        expect(continued.status).toBe(200);
        expect(await continued.json()).toMatchObject({
          done: false,
          batchProcessed: 0,
          batchSucceeded: 0,
          batchFailed: 0,
          remainingPending: 23,
          tokenRefreshed: false,
          run: { runId, status: "PAUSED", processedCount: 20 },
        });
        expect(await readRun(runId)).toEqual(pausedRun);
        expect(calls).toHaveLength(callsBefore);

        const resumed = await post(`${runId}/step`, { resume: true });
        expect(await resumed.json()).toMatchObject({ done: false, run: { status: "RUNNING" } });
        const finished = await post(`${runId}/step`, body);
        expect(await finished.json()).toMatchObject({ done: true, run: { succeededCount: 43 } });
        expect(await readEvents(runId)).toEqual([
          ["SYNC_START", OPERATOR_A],
          ["SYNC_PAUSE", OPERATOR_B],
          ["SYNC_COMPLETE", OPERATOR_A],
        ]);
      },
    );

    it("does not end a paused run whose planning is silent unless an operator resumes it", async () => {
      const portal = createSyncPortal(3);
      const { state, post, plan } = portal;
      actDuring(portal, ASSIGNMENTS_PATH, async (runId) => {
        expect((await post(`${runId}/pause`)).status).toBe(200);
        state.nowMs += FIFTEEN_MINUTES_MS;
        const continued = await post(`${runId}/step`);
        expect(await continued.json()).toMatchObject({ done: false, run: { status: "PAUSED" } });
      });

      expect(await readRunStatus(await plan())).toBe("PAUSED");
    });

    it.each([{ resume: false }, { resume: true }])(
      "keeps a pause that lands while a stale run is being continued (%o)",
      async (body) => {
        const { state, post, plan } = createSyncPortal(3);
        const runId = await plan();
        state.nowMs += FIFTEEN_MINUTES_MS;

        const continued = await sendWhile(
          () => post(`${runId}/step`, body),
          async () => {
            expect((await post(`${runId}/pause`)).status).toBe(200);
          },
        );
        expect(continued.status).toBe(200);
        expect(await continued.json()).toMatchObject({
          done: false,
          batchProcessed: 0,
          run: { status: "PAUSED" },
        });
        expect((await readEvents(runId)).map(([action]) => action)).toEqual([
          "SYNC_START",
          "SYNC_PAUSE",
        ]);
      },
    );

    it("keeps a pause that lands while a run whose planning is silent is being ended", async () => {
      const portal = createSyncPortal(3);
      const { state, post, plan } = portal;
      actDuring(portal, ASSIGNMENTS_PATH, async (runId) => {
        state.nowMs += FIFTEEN_MINUTES_MS;
        const continued = await sendWhile(
          () => post(`${runId}/step`),
          async () => {
            expect((await post(`${runId}/pause`)).status).toBe(200);
          },
        );
        expect(continued.status).toBe(200);
        expect(await continued.json()).toMatchObject({ done: false, run: { status: "PAUSED" } });
      });

      expect(await readRunStatus(await plan())).toBe("PAUSED");
    });

    it("counts the volunteers queued again when a pause lands during Retry Failed", async () => {
      const { state, post, plan } = createSyncPortal(3);
      const runId = await plan();
      state.failingPath = "/api/v1/osm/osm-5406-002";
      expect(await (await post(`${runId}/step`)).json()).toMatchObject({ done: true });
      state.failingPath = null;

      const retried = await sendWhile(
        () => post(`${runId}/retry-failed`),
        async () => {
          expect((await post(`${runId}/pause`)).status).toBe(200);
        },
        "after",
      );
      expect(retried.status).toBe(200);
      expect(await retried.json()).toMatchObject({
        requeuedCount: 1,
        run: { status: "PAUSED", processedCount: 2, failedCount: 0, remainingPending: 1 },
      });

      expect(await (await post(`${runId}/step`)).json()).toMatchObject({
        done: false,
        run: { status: "PAUSED" },
      });
      const resumed = await post(`${runId}/step`, { resume: true });
      expect(await resumed.json()).toMatchObject({
        done: true,
        run: { succeededCount: 3, failedCount: 0 },
      });
    });

    describe("another request that lands during Retry Failed", () => {
      const FAILING_PROFILE = "/api/v1/osm/osm-5406-002";

      /** A run with one failed volunteer: completed, or still with 3 volunteers in its queue. */
      async function createRunWithFailure(status: "COMPLETED" | "RUNNING" | "PAUSED") {
        const portal = createSyncPortal(status === "COMPLETED" ? 3 : 23);
        const { state, post, plan } = portal;
        const runId = await plan();
        state.failingPath = FAILING_PROFILE;
        expect((await post(`${runId}/step`)).status).toBe(200);
        state.failingPath = null;
        if (status === "PAUSED") {
          expect((await post(`${runId}/pause`)).status).toBe(200);
        }
        expect(await readRunStatus(runId)).toBe(status);
        state.nowMs += status === "RUNNING" ? FIFTEEN_MINUTES_MS : 1000;
        return { ...portal, runId };
      }

      async function readQueue(runId: string) {
        const rows = await d1.db
          .prepare(
            "SELECT status, COUNT(*) AS total FROM sync_queue WHERE run_id = ? GROUP BY status",
          )
          .bind(runId)
          .all<{ status: string; total: number }>();
        return Object.fromEntries(rows.results.map((row) => [row.status, row.total]));
      }

      async function readActions(runId: string) {
        return (await readEvents(runId)).map(([action]) => action);
      }

      it.each(["before", "after"] as const)(
        "leaves nobody pending in a completed run when a step lands just %s the change",
        async (moment) => {
          const { post, runId } = await createRunWithFailure("COMPLETED");

          const retried = await sendWhile(
            () => post(`${runId}/retry-failed`),
            async () => {
              const step = await post(`${runId}/step`);
              expect(step.status).toBe(moment === "before" ? 409 : 200);
            },
            moment,
          );
          expect(retried.status).toBe(200);
          const answer = await retried.json();

          if (moment === "before") {
            expect(answer).toMatchObject({
              requeuedCount: 1,
              run: { status: "RUNNING", processedCount: 2, failedCount: 0, remainingPending: 1 },
            });
            expect(await readQueue(runId)).toEqual({ DONE: 2, PENDING: 1 });
            expect(await (await post(`${runId}/step`)).json()).toMatchObject({ done: true });
          } else {
            expect(answer).toMatchObject({
              requeuedCount: 1,
              run: { status: "COMPLETED", succeededCount: 3, failedCount: 0, remainingPending: 0 },
            });
          }
          expect(await readQueue(runId)).toEqual({ DONE: 3 });
          expect(await readRun(runId)).toMatchObject({ status: "COMPLETED", succeeded_count: 3 });
          expect(await readActions(runId)).toEqual([
            "SYNC_START",
            "SYNC_COMPLETE",
            "SYNC_START",
            "SYNC_COMPLETE",
          ]);
        },
      );

      it.each(["COMPLETED", "RUNNING", "PAUSED"] as const)(
        "lets only one of two operators retry the same %s run",
        async (status) => {
          const { state, post, runId } = await createRunWithFailure(status);

          state.operatorEmail = OPERATOR_B;
          const slower = await sendWhile(
            () => post(`${runId}/retry-failed`),
            async () => {
              state.operatorEmail = OPERATOR_A;
              expect((await post(`${runId}/retry-failed`)).status).toBe(200);
            },
          );
          expect(slower.status).toBe(409);
          expect(await slower.json()).toMatchObject({ error: { code: "SYNC_ALREADY_RUNNING" } });

          const retries = (await readAuditRows(["SYNC_START"])).filter(
            (row) => row.metadata.retryFailed === true,
          );
          expect(retries).toMatchObject([
            { actor_email: OPERATOR_A, target_id: runId, metadata: { requeuedCount: 1 } },
          ]);
          expect(await readAuditRows(["SYNC_TAKEOVER"])).toHaveLength(status === "RUNNING" ? 1 : 0);
          expect(await readQueue(runId)).toEqual(
            status === "COMPLETED" ? { DONE: 2, PENDING: 1 } : { DONE: 19, PENDING: 4 },
          );
        },
      );

      it("changes nothing when another sync takes the lock first", async () => {
        const { post, plan, runId } = await createRunWithFailure("COMPLETED");
        const runBefore = await readRun(runId);

        let otherRunId = "";
        const retried = await sendWhile(
          () => post(`${runId}/retry-failed`),
          async () => {
            otherRunId = await plan();
          },
        );
        expect(retried.status).toBe(409);
        expect(await retried.json()).toMatchObject({
          error: { code: "SYNC_ALREADY_RUNNING" },
          activeRun: { runId: otherRunId },
        });
        expect(await readRun(runId)).toEqual(runBefore);
        expect(await readQueue(runId)).toEqual({ DONE: 2, FAILED: 1 });
        expect(await readActions(runId)).toEqual(["SYNC_START", "SYNC_COMPLETE"]);
      });

      it.each(["RUNNING", "PAUSED"] as const)(
        "keeps a pause that lands just before the change to a %s run, and its failures",
        async (status) => {
          const { state, post, runId } = await createRunWithFailure(status);

          const retried = await sendWhile(
            () => post(`${runId}/retry-failed`),
            async () => {
              if (status === "PAUSED") {
                // Someone resumes it, and the portal pauses it again because signing in fails
                state.failingPath = SIGN_IN_PATH;
                expect((await post(`${runId}/step`, { resume: true })).status).toBe(502);
                state.failingPath = null;
              } else {
                expect((await post(`${runId}/pause`)).status).toBe(200);
              }
            },
          );
          expect(retried.status).toBe(200);
          expect(await retried.json()).toMatchObject({
            requeuedCount: 0,
            run: { status: "PAUSED", processedCount: 20, failedCount: 1, remainingPending: 3 },
          });
          expect(await readQueue(runId)).toEqual({ DONE: 19, FAILED: 1, PENDING: 3 });
          expect(await readActions(runId)).toEqual(
            status === "PAUSED"
              ? ["SYNC_START", "SYNC_PAUSE", "SYNC_AUTO_PAUSE"]
              : ["SYNC_START", "SYNC_PAUSE"],
          );

          expect(await (await post(`${runId}/retry-failed`)).json()).toMatchObject({
            requeuedCount: 1,
            run: { status: "RUNNING", processedCount: 19, failedCount: 0, remainingPending: 4 },
          });
        },
      );

      it.each([0, 1000])(
        "does not reopen a run whose failures someone else fetched meanwhile (%i ms later)",
        async (elapsedMs) => {
          const { state, post, runId } = await createRunWithFailure("COMPLETED");
          // The heartbeat then differs between the two retries only if the clock moves
          state.nowMs -= 1000;

          const slower = await sendWhile(
            () => post(`${runId}/retry-failed`),
            async () => {
              state.nowMs += elapsedMs;
              expect((await post(`${runId}/retry-failed`)).status).toBe(200);
              expect((await post(`${runId}/step`)).status).toBe(200);
            },
          );
          expect(slower.status).toBe(400);
          expect(await slower.json()).toMatchObject({ error: { code: "NO_FAILED_ITEMS" } });
          expect(await readRunStatus(runId)).toBe("COMPLETED");
          expect(await readQueue(runId)).toEqual({ DONE: 3 });
          const starts = await readAuditRows(["SYNC_START"]);
          expect(starts).toHaveLength(2);
        },
      );
    });

    it("tells the slower of two operators that a silent run has been ended", async () => {
      const portal = createSyncPortal(3);
      const { state, post } = portal;
      actDuring(portal, ASSIGNMENTS_PATH, async (runId) => {
        state.nowMs += FIFTEEN_MINUTES_MS;
        const slower = await sendWhile(
          () => post(`${runId}/step`),
          async () => {
            expect((await post(`${runId}/step`)).status).toBe(409);
          },
        );
        expect(slower.status).toBe(409);
        expect(await slower.json()).toMatchObject({ error: { code: "SYNC_PLAN_EXPIRED" } });
      });

      expect((await post("plan")).status).toBe(409);
      expect(await readAuditRows(["SYNC_TAKEOVER"])).toHaveLength(1);
    });

    it.each([[[]], ["resume"], [null], [{ resume: "true" }], [{ resume: 1 }], [{ resume: null }]])(
      "refuses the step request %j and changes nothing",
      async (body) => {
        const { post, plan } = createSyncPortal(3);
        const runId = await plan();
        expect((await post(`${runId}/pause`)).status).toBe(200);

        const response = await post(`${runId}/step`, body);
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({ error: { code: "INVALID_SYNC_REQUEST" } });
        expect(await readRunStatus(runId)).toBe("PAUSED");
      },
    );

    it("resumes through the real API client only when it is asked to", async () => {
      const { app, plan, post } = createSyncPortal(3);
      const runId = await plan();
      expect((await post(`${runId}/pause`)).status).toBe(200);

      const client = connectRealApiClient(
        app,
        makeEnv({
          APP_ENV: "local",
          CF_ACCESS_TEAM_DOMAIN: undefined,
          CF_ACCESS_AUD: undefined,
          LOCAL_DEV_AUTH_ENABLED: "true",
          LOCAL_DEV_OPERATOR_EMAIL: OPERATOR_A,
        }),
      );
      expect((await client.stepSync(runId)).run.status).toBe("PAUSED");
      expect((await client.stepSync(runId, { resume: true })).run.status).toBe("COMPLETED");
    });
  });

  describe("ThaiPHC sign-in that fails in the middle of a step", () => {
    const PROFILE_PREFIX = "/api/v1/osm/";
    const PROFILES_PER_STEP = 20;

    /** ThaiPHC stops accepting the access token after some profiles, and gives no new one. */
    function endSessionAfter({ state }: SyncPortal, acceptedProfiles: number) {
      const requests = { profiles: 0, renewals: 0 };
      state.answerInstead = (path) => {
        if (path === REFRESH_PATH || path === SIGN_IN_PATH) {
          requests.renewals += 1;
          return new Response("secret-upstream-body", { status: 502 });
        }
        if (path.startsWith(PROFILE_PREFIX)) {
          requests.profiles += 1;
          if (requests.profiles > acceptedProfiles) {
            return new Response("secret-upstream-body", { status: 401 });
          }
        }
        return null;
      };
      return requests;
    }

    function restoreThaiPhc({ state }: SyncPortal) {
      state.answerInstead = () => null;
    }

    async function countByQueueStatus(runId: string) {
      const rows = await d1.db
        .prepare("SELECT status, COUNT(*) AS n FROM sync_queue WHERE run_id = ? GROUP BY status")
        .bind(runId)
        .all<{ status: string; n: number }>();
      return Object.fromEntries(rows.results.map((row) => [row.status, row.n]));
    }

    it.each([
      ["after some profiles were fetched", 10],
      ["for the first four profiles at once", 0],
    ])(
      "pauses the run once when the token is refused %s, and resumes the whole queue",
      async (_label, acceptedProfiles) => {
        const portal = createSyncPortal(23);
        const { state, post, plan } = portal;
        const runId = await plan();
        state.operatorEmail = OPERATOR_B;
        const requests = endSessionAfter(portal, acceptedProfiles);

        const response = await post(`${runId}/step`);
        expect(response.status).toBe(502);
        const body = await response.text();
        expect(JSON.parse(body)).toMatchObject({
          error: { code: "UPSTREAM_TOKEN_REFRESH_FAILED" },
        });
        expect(body).not.toContain("secret-");

        expect(await readRunStatus(runId)).toBe("PAUSED");
        expect(await readSessions()).toEqual([]);
        expect(await countByQueueStatus(runId)).toEqual({ PENDING: 23 });
        // One refresh, then one sign-in, for all the refused requests together
        expect(requests.renewals).toBe(2);
        const pauses = await readAuditRows(["SYNC_PAUSE", "SYNC_AUTO_PAUSE"]);
        expect(pauses).toMatchObject([
          {
            actor_email: OPERATOR_B,
            action_type: "SYNC_AUTO_PAUSE",
            target_id: runId,
            metadata: { startedByEmail: OPERATOR_A, errorCode: "UPSTREAM_TOKEN_REFRESH_FAILED" },
          },
        ]);
        expect(JSON.stringify(pauses)).not.toMatch(/secret-|fake-(access|refresh)-token/);

        restoreThaiPhc(portal);
        expect(await (await post(`${runId}/step`, { resume: true })).json()).toMatchObject({
          batchSucceeded: PROFILES_PER_STEP,
          done: false,
        });
        expect(await (await post(`${runId}/step`)).json()).toMatchObject({
          done: true,
          run: { succeededCount: 23, failedCount: 0 },
        });
      },
    );

    it("lets another operator start a new sync at once", async () => {
      const portal = createSyncPortal(23);
      const { state, post, plan } = portal;
      const runId = await plan();
      endSessionAfter(portal, 10);
      expect((await post(`${runId}/step`)).status).toBe(502);

      restoreThaiPhc(portal);
      state.operatorEmail = OPERATOR_B;
      const newRunId = await plan();
      expect(newRunId).not.toBe(runId);
      expect(await readRunStatus(newRunId)).toBe("RUNNING");
    });

    it("asks ThaiPHC for nothing more when other profiles are answered after the pause", async () => {
      const portal = createSyncPortal(23);
      const { state, post, plan } = portal;
      const runId = await plan();

      let answerLateProfiles = () => {};
      const stepHasEnded = new Promise<void>((resolve) => {
        answerLateProfiles = resolve;
      });
      const lateProfiles = [`${PROFILE_PREFIX}osm-5406-002`, `${PROFILE_PREFIX}osm-5406-003`];
      const requested: string[] = [];
      let lateAnswers = 0;
      state.beforeAnswer = async (path) => {
        requested.push(path);
        if (lateProfiles.includes(path)) {
          await stepHasEnded;
          lateAnswers += 1;
        }
      };
      state.answerInstead = (path) =>
        // One late profile is refused too, and the other one is accepted
        path === lateProfiles[1] ? null : new Response("secret-upstream-body", { status: 401 });

      expect((await post(`${runId}/step`)).status).toBe(502);
      expect(await readRunStatus(runId)).toBe("PAUSED");
      const requestedBeforePause = [...requested];
      expect(requestedBeforePause).toEqual(expect.arrayContaining(lateProfiles));

      answerLateProfiles();
      await vi.waitFor(() => expect(lateAnswers).toBe(2));
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(requested).toEqual(requestedBeforePause);
      expect(await readAuditRows(["SYNC_AUTO_PAUSE"])).toHaveLength(1);
      expect(await countByQueueStatus(runId)).toEqual({ PENDING: 23 });
    });

    it("asks for nothing more when a late answer refuses a token that was already replaced", async () => {
      const portal = createSyncPortal(23);
      const { state, post, plan } = portal;
      const runId = await plan();

      let answerLateProfile = () => {};
      const stepHasEnded = new Promise<void>((resolve) => {
        answerLateProfile = resolve;
      });
      const lateProfile = `${PROFILE_PREFIX}osm-5406-002`;
      const requested: string[] = [];
      let lateAnswers = 0;
      state.beforeAnswer = async (path) => {
        requested.push(path);
        if (path === lateProfile) {
          await stepHasEnded;
          lateAnswers += 1;
        }
      };
      // The first refresh works. Later the new token is refused too, and nothing replaces it.
      const refused = new Set([lateProfile, `${PROFILE_PREFIX}osm-5406-010`]);
      let isRenewed = false;
      state.answerInstead = (path) => {
        if (path === REFRESH_PATH && !isRenewed) {
          isRenewed = true;
          return Response.json({ access_token: "fake-access-token-renewed", expires_in: 600 });
        }
        if (path === REFRESH_PATH || path === SIGN_IN_PATH) {
          return new Response("secret-upstream-body", { status: 502 });
        }
        return refused.has(path) || !isRenewed
          ? new Response("secret-upstream-body", { status: 401 })
          : null;
      };

      expect((await post(`${runId}/step`)).status).toBe(502);
      expect(isRenewed).toBe(true);
      expect(await readRunStatus(runId)).toBe("PAUSED");
      const requestedBeforePause = [...requested];

      answerLateProfile();
      await vi.waitFor(() => expect(lateAnswers).toBe(1));
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(requested).toEqual(requestedBeforePause);
      expect(await readAuditRows(["SYNC_AUTO_PAUSE"])).toHaveLength(1);
    });

    it.each<[string, string, string[], (portal: SyncPortal, runId: string) => Promise<void>]>([
      [
        "paused",
        "PAUSED",
        ["SYNC_START", "SYNC_PAUSE"],
        async ({ post }, runId) => {
          expect((await post(`${runId}/pause`)).status).toBe(200);
        },
      ],
      [
        "paused and resumed",
        "RUNNING",
        ["SYNC_START", "SYNC_PAUSE"],
        async ({ state, post }, runId) => {
          expect((await post(`${runId}/pause`)).status).toBe(200);
          state.nowMs += 1000;
          expect((await post(`${runId}/step`, { resume: true })).status).toBe(200);
        },
      ],
      [
        "took over",
        "RUNNING",
        ["SYNC_START", "SYNC_TAKEOVER"],
        async ({ state, post }, runId) => {
          state.nowMs += FIFTEEN_MINUTES_MS;
          expect((await post(`${runId}/step`)).status).toBe(200);
        },
      ],
    ])(
      "does not change a run that someone else %s in the meantime",
      async (_label, expectedStatus, expectedEvents, act) => {
        const portal = createSyncPortal(60);
        const { state, post, plan } = portal;
        const runId = await plan();
        endSessionAfter(portal, 10);

        let sessionsAfterAct: unknown;
        actDuring(portal, SIGN_IN_PATH, async () => {
          state.operatorEmail = OPERATOR_B;
          restoreThaiPhc(portal);
          await act(portal, runId);
          sessionsAfterAct = await readSessions();
          endSessionAfter(portal, 0);
        });

        expect((await post(`${runId}/step`)).status).toBe(502);
        expect(sessionsAfterAct).toHaveLength(expectedStatus === "RUNNING" ? 1 : 0);
        expect(await readRunStatus(runId)).toBe(expectedStatus);
        expect(await readSessions()).toEqual(sessionsAfterAct);
        expect((await readEvents(runId)).map(([action]) => action)).toEqual(expectedEvents);
      },
    );

    it.each([
      ["refreshing", REFRESH_PATH, 1],
      ["signing in again", SIGN_IN_PATH, 2],
    ])("continues the step when %s works", async (_label, workingPath, expectedRenewals) => {
      const portal = createSyncPortal(23);
      const { state, post, plan } = portal;
      const runId = await plan();
      const requests = endSessionAfter(portal, 10);
      const refuse = state.answerInstead;
      state.answerInstead = (path) => {
        const refusal = refuse(path);
        if (path !== workingPath) {
          return refusal;
        }
        restoreThaiPhc(portal);
        return Response.json({
          access_token: "fake-access-token-renewed",
          refresh_token: "fake-refresh-token-renewed",
          expires_in: 600,
        });
      };

      expect(await (await post(`${runId}/step`)).json()).toMatchObject({
        batchSucceeded: PROFILES_PER_STEP,
        batchFailed: 0,
        tokenRefreshed: true,
        run: { status: "RUNNING" },
      });
      expect(requests.renewals).toBe(expectedRenewals);
      expect(await readSessions()).toHaveLength(1);
      expect(await readAuditRows(["SYNC_AUTO_PAUSE"])).toEqual([]);
    });
  });

  describe("ThaiPHC responses that never finish", () => {
    const PROFILE_PATH = "/api/v1/osm/osm-5406-002";
    const realSetTimeout = setTimeout;

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /** Sends its headers and the start of a body at once, but never the end. */
    function neverFinish(status = 200): Response {
      const start = new TextEncoder().encode('{"note":"secret-upstream-body');
      return new Response(
        new ReadableStream<Uint8Array>({ start: (controller) => controller.enqueue(start) }),
        { status },
      );
    }

    /** Sends a little more every second, so that it is never silent for long. */
    function keepTrickling(): Response {
      const more = new TextEncoder().encode(" ");
      return new Response(
        new ReadableStream<Uint8Array>({
          async pull(controller) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            controller.enqueue(more);
          },
        }),
      );
    }

    /** Lets up to five simulated minutes pass until the portal answers. */
    async function waitForAnswer(pending: Promise<Response>) {
      let response: Response | null = null;
      void pending.then((answer) => {
        response = answer;
      });
      let seconds = 0;
      while (response === null && seconds < 300) {
        await vi.advanceTimersByTimeAsync(1000);
        // The local database answers in real time
        await new Promise((resolve) => realSetTimeout(resolve, 10));
        seconds += 1;
      }
      expect(response, "still waiting after five simulated minutes").not.toBeNull();
      return pending;
    }

    it.each([
      ["stops midway", neverFinish],
      ["keeps trickling", keepTrickling],
      ["is an error that stops midway", () => neverFinish(502)],
    ])(
      "fails only the volunteer whose response %s, and a retry succeeds",
      async (_label, answer) => {
        const { state, post, plan } = createSyncPortal(3);
        const runId = await plan();
        state.answerInstead = (path) => (path === PROFILE_PATH ? answer() : null);

        const step = await waitForAnswer(post(`${runId}/step`));
        expect(await step.json()).toMatchObject({
          done: true,
          batchSucceeded: 2,
          batchFailed: 1,
          run: { status: "COMPLETED" },
        });
        expect(await readFailures(runId)).toEqual([
          { osm_id: "osm-5406-002", last_error_code: "TIMEOUT" },
        ]);

        state.answerInstead = () => null;
        expect((await post(`${runId}/retry-failed`)).status).toBe(200);
        const retried = await post(`${runId}/step`);
        expect(await retried.json()).toMatchObject({ done: true, run: { succeededCount: 3 } });
      },
    );

    it.each([
      [SIGN_IN_PATH, "UPSTREAM_LOGIN_TIMEOUT"],
      ["/api/v1/lookups/banks", "LOOKUP_FETCH_FAILED_BANKS"],
      [ASSIGNMENTS_PATH, "ASSIGNMENTS_FETCH_FAILED_TIMEOUT"],
    ])("ends planning when %s never finishes, and a new sync can start", async (path, code) => {
      const { state, post, plan } = createSyncPortal(3);
      state.answerInstead = (requested) => (requested === path ? neverFinish() : null);

      const response = await waitForAnswer(post("plan"));
      expect(response.status).toBe(502);
      const body = await response.text();
      expect(JSON.parse(body)).toMatchObject({ error: { code } });
      expect(body).not.toContain("secret-upstream-body");
      expect(await readAuditRows(["SYNC_FAIL"])).toMatchObject([{ metadata: { errorCode: code } }]);

      state.answerInstead = () => null;
      expect(await readRunStatus(await plan())).toBe("RUNNING");
    });

    it("pauses the run when neither refreshing nor signing in finishes, and resumes later", async () => {
      const { state, post, plan } = createSyncPortal(3);
      const runId = await plan();
      state.nowMs += 10 * 60 * 1000;
      state.answerInstead = (path) =>
        [REFRESH_PATH, SIGN_IN_PATH].includes(path) ? neverFinish() : null;

      expect((await waitForAnswer(post(`${runId}/step`))).status).toBe(502);
      expect(await readRunStatus(runId)).toBe("PAUSED");

      state.answerInstead = () => null;
      const resumed = await post(`${runId}/step`, { resume: true });
      expect(await resumed.json()).toMatchObject({ done: true, run: { succeededCount: 3 } });
    });
  });

  describe("size of ThaiPHC responses", () => {
    const MIB = 1024 * 1024;

    /** Valid JSON that ends in one long text, sent in chunks of 1 MiB. */
    function respondInChunks(payload: Record<string, unknown>, paddingMib: number) {
      const progress = { sentMib: 0, cancelled: false };
      const encoder = new TextEncoder();
      const text = JSON.stringify({ ...payload, padding: "" });
      const stream = new ReadableStream<Uint8Array>({
        start: (controller) => controller.enqueue(encoder.encode(text.slice(0, -2))),
        pull(controller) {
          if (progress.sentMib === paddingMib) {
            controller.enqueue(encoder.encode('"}'));
            controller.close();
            return;
          }
          controller.enqueue(encoder.encode("secret".padEnd(MIB, "x")));
          progress.sentMib += 1;
        },
        cancel: () => {
          progress.cancelled = true;
        },
      });
      return { response: new Response(stream), progress };
    }

    it("refuses a profile over 8 MiB without reading the rest, and a retry succeeds", async () => {
      const { state, post, plan } = createSyncPortal(3);
      const runId = await plan();
      const tooLarge = respondInChunks(buildDetailPayload(makeVolunteerFixtures(2)[1]!), 30);
      state.answerInstead = (path) => (path.endsWith("osm-5406-002") ? tooLarge.response : null);

      const step = await post(`${runId}/step`);
      const body = await step.text();
      expect(JSON.parse(body)).toMatchObject({ done: true, batchSucceeded: 2, batchFailed: 1 });
      expect(body).not.toContain("secret");
      expect(await readFailures(runId)).toEqual([
        { osm_id: "osm-5406-002", last_error_code: "RESPONSE_TOO_LARGE" },
      ]);
      expect(tooLarge.progress.cancelled).toBe(true);
      expect(tooLarge.progress.sentMib).toBeLessThan(12);

      state.answerInstead = () => null;
      expect((await post(`${runId}/retry-failed`)).status).toBe(200);
      const retried = await post(`${runId}/step`);
      expect(await retried.json()).toMatchObject({ done: true, run: { succeededCount: 3 } });
    });

    it("ends planning when the assignments page is too large, without its contents", async () => {
      const { state, post } = createSyncPortal(3);
      state.answerInstead = (path) =>
        path === ASSIGNMENTS_PATH ? respondInChunks({}, 9).response : null;

      const response = await post("plan");
      expect(response.status).toBe(502);
      const body = await response.text();
      const code = "ASSIGNMENTS_FETCH_FAILED_RESPONSE_TOO_LARGE";
      expect(JSON.parse(body)).toMatchObject({ error: { code } });
      expect(body).not.toContain("secret");
      const failures = await readAuditRows(["SYNC_FAIL"]);
      expect(failures).toMatchObject([{ metadata: { errorCode: code } }]);
      expect(JSON.stringify(failures)).not.toContain("secret");
    });

    it("accepts a profile of about 7 MiB, which is under the maximum", async () => {
      const { state, post, plan } = createSyncPortal(1);
      const runId = await plan();
      const large = respondInChunks(buildDetailPayload(makeVolunteerFixtures(1)[0]!), 7);
      state.answerInstead = (path) => (path.endsWith("osm-5406-001") ? large.response : null);

      const step = await post(`${runId}/step`);
      expect(await step.json()).toMatchObject({ done: true, run: { succeededCount: 1 } });
    });

    it("keeps Thai text whole when a response arrives in pieces that split its characters", async () => {
      const { state, post, plan } = createSyncPortal(1);
      const runId = await plan();
      const bytes = new TextEncoder().encode(
        JSON.stringify(buildDetailPayload(makeVolunteerFixtures(1)[0]!)),
      );
      state.answerInstead = (path) =>
        path.endsWith("osm-5406-001")
          ? new Response(
              new ReadableStream<Uint8Array>({
                start(controller) {
                  for (let at = 0; at < bytes.length; at += 7) {
                    controller.enqueue(bytes.slice(at, at + 7));
                  }
                  controller.close();
                },
              }),
            )
          : null;

      expect((await post(`${runId}/step`)).status).toBe(200);
      const profile = await d1.db
        .prepare("SELECT full_name FROM osm_profiles")
        .first<{ full_name: string }>();
      expect(profile?.full_name).toBe("นายอาสา001 อำเภอสอง");
    });
  });
});
