import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  FullAuditExportResponse,
  PlanSyncResponse,
  SafeHandoffExportResponse,
  SyncStepResponse,
  VolunteerListResponse,
} from "../../shared/contracts.ts";
import { createApp } from "../../worker/app.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { connectRealApiClient } from "./helpers/real-api-client.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const TEST_SYNC_ENC_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";

// Independently verified Thai 13-digit national IDs (mod-11 checksum valid):
const CITIZEN_A = "1540600000013"; // masked -> 1-5406-xxxxx-xx-x
const SPOUSE_A = "1540600000021";
const CHILD_A1 = "3540600000044";
const BANK_ACCT_A = "0098765432"; // leading zeros
const CITIZEN_B = "1540600000030"; // masked -> 1-5406-xxxxx-xx-x
const BANK_ACCT_B = "0011223344";
const BANK_UUID = "478fa3bb-942d-4605-9cb6-db82d263ea05";

interface VolunteerFixture {
  id: string;
  subdistrictCode: string;
  updatedAt: string;
  detail: Record<string, unknown>;
}

function makeVolunteerFixtureDetail(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: "osm-exp-01",
    osm_code: "0054060101",
    citizen_id: CITIZEN_A,
    prefix_id: "01",
    first_name: "สมชาย",
    last_name: "ใจดี",
    full_name: "นายสมชาย ใจดี",
    phone: "0000000000", // triggers CRITICAL_PHONE
    email: "somchai@example.test",
    profile_image: null,
    gender: "male",
    osm_year: "2560",
    osm_registered_date: "2017-01-15",
    birth_date: "1985-04-12",
    marital_status: "married",
    number_of_children: 1,
    occupation_id: "occ-01",
    education_id: "edu-02",
    blood_type: "O",
    health_service_id: "GA0006419",
    bank_id: BANK_UUID,
    bank_account_number: BANK_ACCT_A,
    volunteer_status: "already_volunteer",
    is_smartphone_owner: true,
    address_number: "12/3",
    alley: "ซอย 1",
    street: "ถนนสอง-แพร่",
    village_no: "01",
    village_name: null,
    village_code: "540601001",
    province_id: "54",
    district_id: "5406",
    subdistrict_id: "540601",
    postal_code: "", // triggers CRITICAL_POSTAL_CODE
    is_active: true,
    approval_status: "approved",
    osm_status: "",
    osm_showbbody: "1",
    new_registration_allowance_status: "eligible",
    created_at: "2024-01-01T00:00:00.000Z",
    updated_at: "2026-11-20T08:00:00.000Z",
    approval_date: "2024-01-10T00:00:00.000Z",
    spouse: {
      citizen_id: SPOUSE_A,
      prefix_id: "02",
      first_name: "มาลี",
      last_name: "ใจดี",
      phone: "0812345678",
      gender: "female",
      birth_date: "1987-06-20",
      occupation_id: "occ-02",
      education_id: "edu-01",
      blood_type: "A",
      is_same_address: true,
      address_number: "12/3",
      village_no: "01",
      province_id: "54",
      district_id: "5406",
      subdistrict_id: "540601",
      postal_code: "54120",
    },
    children: [
      {
        order_of_children: 1,
        citizen_id: CHILD_A1,
        prefix_id: "03",
        first_name: "ต้นกล้า",
        last_name: "ใจดี",
        phone: "0891112222",
        gender: "male",
        birth_date: "2010-05-01",
        occupation_id: "occ-03",
        education_id: "edu-01",
        blood_type: "O",
        is_same_address: true,
        address_number: "12/3",
        village_no: "01",
        subdistrict_id: "540601",
        district_id: "5406",
        province_id: "54",
        postal_code: "54120",
      },
    ],
    official_positions: [
      {
        position_id: "pos-01",
        custom_title: null,
        record_id: "op-rec-1",
        name_th: null,
        legacy_code: "L01",
      },
    ],
    special_skills: [
      {
        skill_id: "sk-01",
        custom_skill: "ดูแลผู้สูงอายุ",
      },
    ],
    club_positions: [
      {
        club_position_id: "club-01",
        appointed_level: "subdistrict",
        term_start_year: "2567",
        term_end_year: "2571",
        appointed_date: "2024-03-01",
      },
    ],
    trainings: [
      {
        record_id: "trn-rec-1",
        course_id: "crs-01",
        course_name_th: null,
        legacy_code: "T01",
        trained_year: "2568",
        topic: "คัดกรอง NCDs",
        channel: "onsite",
        elearning_course_key: null,
      },
    ],
    elearning: {
      total_completed: 1,
      courses: [
        {
          course_key: "el-ncd-2568",
          label: "หลักสูตร NCDs ออนไลน์",
          note: "ผ่านเกณฑ์",
          curriculum_id: "cur-01",
          completed: true,
          completed_at: "2026-02-10T09:00:00.000Z",
          completed_lessons: 5,
          total_lessons: 5,
        },
      ],
    },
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
          {
            code: "540601",
            name_th: "บ้านหนุน",
            district_code: "5406",
            district_name_th: "สอง",
            province_code: "54",
            province_name_th: "แพร่",
          },
          {
            code: "540602",
            name_th: "บ้านกลาง",
            district_code: "5406",
            district_name_th: "สอง",
            province_code: "54",
            province_name_th: "แพร่",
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
            name_th: "บ้านหนุนเหนือ",
            village_no: "1",
            subdistrict_code: "540601",
            district_code: "5406",
            province_code: "54",
          },
          {
            code: "540602003",
            village_code_8digit: "54060203",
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
            district_code: "5406",
            province_code: "54",
          },
          {
            health_service_code: "GA0006420",
            health_service_name_th: "รพ.สต.บ้านกลาง",
            subdistrict_code: "540602",
            district_code: "5406",
            province_code: "54",
          },
        ],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/prefixes") {
      return Response.json({
        items: [
          { id: "01", name_th: "นาย" },
          { id: "02", name_th: "นาง" },
          { id: "03", name_th: "เด็กชาย" },
        ],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/occupations") {
      return Response.json({
        items: [
          { id: "occ-01", name_th: "เกษตรกรรม" },
          { id: "occ-02", name_th: "ค้าขาย" },
          { id: "occ-03", name_th: "นักเรียน/นักศึกษา" },
        ],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/education-levels") {
      return Response.json({
        items: [
          { id: "edu-01", name_th: "ประถมศึกษา" },
          { id: "edu-02", name_th: "มัธยมศึกษาตอนปลาย" },
        ],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/banks") {
      return Response.json({
        items: [{ id: BANK_UUID, name_th: "ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (ธ.ก.ส.)" }],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/osm-official-positions") {
      return Response.json({
        items: [{ id: "pos-01", name_th: "ประธาน อสม. หมู่บ้าน" }],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/osm-special-skills") {
      return Response.json({
        items: [{ id: "sk-01", name_th: "อสม. เชี่ยวชาญการดูแลผู้สูงอายุ" }],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/osm-club-positions") {
      return Response.json({
        items: [{ id: "club-01", name_th: "กรรมการชมรม อสม. ตำบล" }],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/osm-training-courses") {
      return Response.json({
        items: [{ id: "crs-01", name_th: "หลักสูตร อสม. มาตรฐาน (43 ชั่วโมง)" }],
      });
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
    LOCAL_DEV_OPERATOR_EMAIL: "exporter.song@moph.go.th",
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

describe("Seam 1 — Dual-Mode Volunteer Export API (POST /api/export/volunteers)", () => {
  let harness: LocalD1Harness;

  beforeEach(async () => {
    harness = await createLocalD1Harness();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await harness.dispose();
  });

  it("rejects missing or invalid mode with 400 INVALID_EXPORT_MODE without writing audit_logs, and enforces strict mode=safe payload boundary with filter parity and EXPORT_SAFE audit logging", async () => {
    const fixtures: VolunteerFixture[] = [
      {
        id: "osm-exp-01",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerFixtureDetail(),
      },
      {
        id: "osm-exp-02",
        subdistrictCode: "540602",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerFixtureDetail({
          id: "osm-exp-02",
          osm_code: "0054060201",
          citizen_id: CITIZEN_B,
          first_name: "ปราณี",
          last_name: "แก้วใส",
          full_name: "นางปราณี แก้วใส",
          phone: "0897654321",
          postal_code: "54120",
          subdistrict_id: "540602",
          village_no: "03",
          village_code: "540602003",
          health_service_id: "GA0006420",
          bank_account_number: BANK_ACCT_B,
          spouse: null,
          children: [],
          marital_status: "single",
          number_of_children: 0,
          trainings: [],
        }),
      },
    ];

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures),
      now: () => Date.parse("2026-11-27T08:00:00.000Z"),
    });
    const env = createWorkerEnv(harness.db);

    await runSync(app, env);

    // Add a Tracking Note on osm-exp-01 so we can verify latestNote inclusion in mode=safe
    const noteRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/osm-exp-01/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          followUpStatus: "NOTIFIED_FACILITY",
          noteText: "แจ้ง รพ.สต.บ้านหนุน ตรวจสอบเบอร์โทรและรหัสไปรษณีย์แล้ว",
        }),
      }),
      env,
    );
    expect(noteRes.status).toBe(201);

    // 1. Missing mode or invalid mode MUST fail closed with 400 INVALID_EXPORT_MODE
    const missingModeRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/export/volunteers", { method: "POST" }),
      env,
    );
    expect(missingModeRes.status).toBe(400);
    expect((await missingModeRes.json()) as { error: { code: string } }).toMatchObject({
      error: { code: "INVALID_EXPORT_MODE" },
    });

    const badModeRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/export/volunteers?mode=raw", { method: "POST" }),
      env,
    );
    expect(badModeRes.status).toBe(400);
    expect((await badModeRes.json()) as { error: { code: string } }).toMatchObject({
      error: { code: "INVALID_EXPORT_MODE" },
    });

    // Zero export audit logs written for invalid requests
    const preAudit = await harness.db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM audit_logs WHERE action_type IN ('EXPORT_SAFE', 'EXPORT_FULL')",
      )
      .first<{ cnt: number }>();
    expect(preAudit?.cnt).toBe(0);

    // 2. Filter parity with GET /api/volunteers: subdistrict=540601&severity=CRITICAL&hasNote=true
    const filterQs = "subdistrict=540601&severity=CRITICAL&hasNote=true";
    const listRes = await app.fetch(
      portalRequest(`http://127.0.0.1/api/volunteers?${filterQs}`),
      env,
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as VolunteerListResponse;
    expect(listBody.items.map((item) => item.osmId)).toEqual(["osm-exp-01"]);

    const safeExportRes = await app.fetch(
      portalRequest(`http://127.0.0.1/api/export/volunteers?mode=safe&${filterQs}`, {
        method: "POST",
      }),
      env,
    );
    expect(safeExportRes.status).toBe(200);
    const safeRawText = await safeExportRes.text();

    // Strict mode=safe privacy boundary: raw citizen_id, bank_account_number, spouse, and children MUST NEVER appear
    expect(safeRawText).not.toContain(CITIZEN_A);
    expect(safeRawText).not.toContain(SPOUSE_A);
    expect(safeRawText).not.toContain(CHILD_A1);
    expect(safeRawText).not.toContain(BANK_ACCT_A);
    expect(safeRawText).not.toContain("มาลี");
    expect(safeRawText).not.toContain("ต้นกล้า");

    const safeBody = JSON.parse(safeRawText) as {
      mode: string;
      exportedAtUtc: string;
      total: number;
      appliedFilters: Record<string, unknown>;
      items: Array<Record<string, unknown>>;
    };
    expect(safeBody.mode).toBe("safe");
    expect(safeBody.exportedAtUtc).toBe("2026-11-27T08:00:00.000Z");
    expect(safeBody.total).toBe(1);
    expect(safeBody.appliedFilters).toMatchObject({
      subdistrictCode: "540601",
      severity: "CRITICAL",
      hasNote: true,
    });
    expect(safeBody.items).toHaveLength(1);
    const safeRow = safeBody.items[0]!;
    expect(safeRow).toMatchObject({
      osmId: "osm-exp-01",
      osmCode: "0054060101",
      fullName: "นายสมชาย ใจดี",
      citizenIdMasked: "1-5406-xxxxx-xx-x",
      subdistrictCode: "540601",
      subdistrictNameTh: "บ้านหนุน",
      villageNo: "01",
      villageCode: "540601001",
      villageNameTh: "บ้านหนุนเหนือ",
      healthServiceCode: "GA0006419",
      healthServiceNameTh: "รพ.สต.บ้านหนุน",
      presenceStatus: "ACTIVE",
      severity: "CRITICAL",
      openCriticalCount: 2,
      openWarningCount: 0,
    });
    expect(safeRow["missingFieldsSummaryTh"]).toEqual(
      expect.stringMatching(/^1\. \[CRITICAL\] .*\n2\. \[CRITICAL\] /),
    );
    expect(safeRow["missingFieldsSummaryTh"]).toEqual(expect.stringContaining("เบอร์โทรศัพท์"));
    expect(safeRow["missingFieldsSummaryTh"]).toEqual(expect.stringContaining("รหัสไปรษณีย์"));
    expect(safeRow["latestNote"]).toMatchObject({
      followUpStatus: "NOTIFIED_FACILITY",
      noteText: "แจ้ง รพ.สต.บ้านหนุน ตรวจสอบเบอร์โทรและรหัสไปรษณีย์แล้ว",
    });
    // Sensitive keys must not exist on mode=safe rows
    expect("citizenId" in safeRow).toBe(false);
    expect("bankAccountNumber" in safeRow).toBe(false);
    expect("bankId" in safeRow).toBe(false);
    expect("spouse" in safeRow).toBe(false);
    expect("children" in safeRow).toBe(false);

    // 3. Verify EXPORT_SAFE written to audit_logs with filter summary and rowCount
    const auditRows = await harness.db
      .prepare(
        `SELECT actor_email, action_type, target_id, metadata_json, created_at_utc
         FROM audit_logs
         WHERE action_type = 'EXPORT_SAFE'`,
      )
      .all<{
        actor_email: string;
        action_type: string;
        target_id: string | null;
        metadata_json: string;
        created_at_utc: string;
      }>();
    expect(auditRows.results).toHaveLength(1);
    const audit = auditRows.results[0]!;
    expect(audit.actor_email).toBe("exporter.song@moph.go.th");
    expect(audit.action_type).toBe("EXPORT_SAFE");
    expect(audit.created_at_utc).toBe("2026-11-27T08:00:00.000Z");
    const meta = JSON.parse(audit.metadata_json) as Record<string, unknown>;
    expect(meta).toMatchObject({
      mode: "safe",
      rowCount: 1,
      appliedFilters: {
        subdistrictCode: "540601",
        severity: "CRITICAL",
        hasNote: true,
      },
    });
  });

  it("POST /api/export/volunteers?mode=full returns complete unmasked 6-section profiles with resolved lookups, logs EXPORT_FULL without raw PII in audit_logs, and handles >100 matched volunteers without D1 bound-parameter errors", async () => {
    const fixtures: VolunteerFixture[] = [
      {
        id: "osm-exp-01",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerFixtureDetail({
          postal_code: "05412", // leading zero test
        }),
      },
      {
        id: "osm-exp-02",
        subdistrictCode: "540602",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeVolunteerFixtureDetail({
          id: "osm-exp-02",
          osm_code: "0054060201",
          citizen_id: CITIZEN_B,
          first_name: "ปราณี",
          last_name: "แก้วใส",
          full_name: "นางปราณี แก้วใส",
          phone: "0897654321",
          postal_code: "54120",
          subdistrict_id: "540602",
          village_no: "03",
          village_code: "540602003",
          health_service_id: "GA0006420",
          bank_account_number: BANK_ACCT_B,
          spouse: null,
          children: [],
          marital_status: "single",
          number_of_children: 0,
          trainings: [],
        }),
      },
    ];

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures),
      now: () => Date.parse("2026-11-27T08:15:00.000Z"),
    });
    const env = createWorkerEnv(harness.db);

    await runSync(app, env);

    // Search using raw citizen ID in q to confirm audit_logs NEVER stores raw q or raw PII
    const fullRes = await app.fetch(
      portalRequest(
        `http://127.0.0.1/api/export/volunteers?mode=full&q=${encodeURIComponent(CITIZEN_A)}`,
        { method: "POST" },
      ),
      env,
    );
    expect(fullRes.status).toBe(200);
    const fullBody = (await fullRes.json()) as FullAuditExportResponse;

    expect(fullBody.mode).toBe("full");
    expect(fullBody.exportedAtUtc).toBe("2026-11-27T08:15:00.000Z");
    expect(fullBody.total).toBe(1);
    expect(fullBody.appliedFilters.hasSearchQuery).toBe(true);
    expect(fullBody.items).toHaveLength(1);

    const row = fullBody.items[0]!;
    expect(row).toMatchObject({
      osmId: "osm-exp-01",
      osmCode: "0054060101",
      citizenId: CITIZEN_A,
      prefixNameTh: "นาย",
      firstName: "สมชาย",
      lastName: "ใจดี",
      phone: "0000000000",
      occupationNameTh: "เกษตรกรรม",
      educationNameTh: "มัธยมศึกษาตอนปลาย",
      villageNo: "01",
      villageCode: "540601001",
      villageNameTh: "บ้านหนุนเหนือ",
      subdistrictCode: "540601",
      subdistrictNameTh: "บ้านหนุน",
      districtNameTh: "สอง",
      provinceNameTh: "แพร่",
      postalCode: "05412",
      healthServiceCode: "GA0006419",
      healthServiceNameTh: "รพ.สต.บ้านหนุน",
      bankId: BANK_UUID,
      bankNameTh: "ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (ธ.ก.ส.)",
      bankAccountNumber: BANK_ACCT_A,
      allowanceStatus: "1",
    });

    // Spouse & Children unmasked + lookups resolved
    expect(row.spouse).toMatchObject({
      citizenId: SPOUSE_A,
      prefixNameTh: "นาง",
      firstName: "มาลี",
      occupationNameTh: "ค้าขาย",
      educationNameTh: "ประถมศึกษา",
      subdistrictNameTh: "บ้านหนุน",
      villageNameTh: "บ้านหนุนเหนือ",
    });
    expect(row.children).toHaveLength(1);
    expect(row.children[0]).toMatchObject({
      orderOfChildren: 1,
      citizenId: CHILD_A1,
      prefixNameTh: "เด็กชาย",
      firstName: "ต้นกล้า",
      occupationNameTh: "นักเรียน/นักศึกษา",
    });

    // Sections 2-5 + Open Defects
    expect(row.officialPositions[0]).toMatchObject({
      positionId: "pos-01",
      positionNameTh: "ประธาน อสม. หมู่บ้าน",
      legacyCode: "L01",
    });
    expect(row.specialSkills[0]).toMatchObject({
      skillId: "sk-01",
      skillNameTh: "อสม. เชี่ยวชาญการดูแลผู้สูงอายุ",
      customSkill: "ดูแลผู้สูงอายุ",
    });
    expect(row.clubPositions[0]).toMatchObject({
      clubPositionId: "club-01",
      clubPositionNameTh: "กรรมการชมรม อสม. ตำบล",
      termStartYear: "2567",
      termEndYear: "2571",
    });
    expect(row.trainings[0]).toMatchObject({
      courseId: "crs-01",
      courseNameTh: "หลักสูตร อสม. มาตรฐาน (43 ชั่วโมง)",
      trainedYear: "2568",
    });
    expect(row.elearningCourses[0]).toMatchObject({
      courseKey: "el-ncd-2568",
      label: "หลักสูตร NCDs ออนไลน์",
      completed: true,
    });
    expect(row.openDefects.map((d) => d.ruleCode)).toContain("CRITICAL_PHONE");

    // Verify EXPORT_FULL written to audit_logs with ZERO raw PII or raw search query
    const auditRows = await harness.db
      .prepare(
        `SELECT actor_email, action_type, metadata_json, created_at_utc
         FROM audit_logs
         WHERE action_type = 'EXPORT_FULL'`,
      )
      .all<{
        actor_email: string;
        action_type: string;
        metadata_json: string;
        created_at_utc: string;
      }>();
    expect(auditRows.results).toHaveLength(1);
    const audit = auditRows.results[0]!;
    expect(audit.actor_email).toBe("exporter.song@moph.go.th");
    expect(audit.metadata_json).not.toContain(CITIZEN_A);
    expect(audit.metadata_json).not.toContain(BANK_ACCT_A);
    expect(JSON.parse(audit.metadata_json)).toMatchObject({
      mode: "full",
      rowCount: 1,
      appliedFilters: { hasSearchQuery: true },
    });

    // Scale test: insert 108 synthetic profiles directly into D1 and verify BOTH mode=safe and mode=full
    // succeed without hitting Cloudflare D1's 100-variable bound parameter limit
    const bulkStmts = [];
    for (let i = 1; i <= 108; i += 1) {
      const seq = String(i).padStart(3, "0");
      bulkStmts.push(
        harness.db
          .prepare(
            `INSERT INTO osm_profiles (
               osm_id, osm_code, citizen_id, first_name, last_name, full_name,
               subdistrict_id, village_no, health_service_id, presence_status
             ) VALUES (?, ?, ?, ?, ?, ?, '540601', '01', 'GA0006419', 'ACTIVE')`,
          )
          .bind(`osm-bulk-${seq}`, `0054069${seq}`, CITIZEN_B, "ทดสอบ", seq, `ทดสอบ ${seq}`),
      );
    }
    await harness.db.batch(bulkStmts);

    const bulkSafeRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/export/volunteers?mode=safe&subdistrict=540601", {
        method: "POST",
      }),
      env,
    );
    expect(bulkSafeRes.status).toBe(200);
    const bulkSafeBody = (await bulkSafeRes.json()) as SafeHandoffExportResponse;
    expect(bulkSafeBody.total).toBe(109);

    const bulkFullRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/export/volunteers?mode=full&subdistrict=540601", {
        method: "POST",
      }),
      env,
    );
    expect(bulkFullRes.status).toBe(200);
    const bulkFullBody = (await bulkFullRes.json()) as FullAuditExportResponse;
    expect(bulkFullBody.total).toBe(109);
  });

  it("exports through the API client the portal ships, once per audit row, and never through GET", async () => {
    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => [
        {
          id: "osm-exp-01",
          subdistrictCode: "540601",
          updatedAt: "2026-11-20T08:00:00.000Z",
          detail: makeVolunteerFixtureDetail(),
        },
      ]),
      now: () => Date.parse("2026-11-27T08:00:00.000Z"),
    });
    const env = createWorkerEnv(harness.db);
    await runSync(app, env);
    const client = connectRealApiClient(app, env);

    const safe = await client.exportVolunteers("safe", {
      subdistrictCode: "540601",
      q: " สมชาย ",
    });
    const full = await client.exportVolunteers("full", { hasNote: false });
    const noMatch = await client.exportVolunteers("full", { subdistrictCode: "540602" });

    expect(safe).toMatchObject({
      mode: "safe",
      total: 1,
      appliedFilters: { subdistrictCode: "540601", hasSearchQuery: true },
      items: [{ osmId: "osm-exp-01", citizenIdMasked: "1-5406-xxxxx-xx-x" }],
    });
    expect(full).toMatchObject({
      mode: "full",
      total: 1,
      appliedFilters: { hasNote: false },
      items: [{ osmId: "osm-exp-01", citizenId: CITIZEN_A }],
    });
    expect(noMatch.total).toBe(0);

    const getRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/export/volunteers?mode=full"),
      env,
    );
    expect(getRes.status).toBe(404);

    const audit = await harness.db
      .prepare("SELECT action_type FROM audit_logs WHERE action_type LIKE 'EXPORT_%' ORDER BY id")
      .all<{ action_type: string }>();
    expect(audit.results.map((row) => row.action_type)).toEqual([
      "EXPORT_SAFE",
      "EXPORT_FULL",
      "EXPORT_FULL",
    ]);
  });
});
