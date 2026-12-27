import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  PlanSyncResponse,
  SyncStepResponse,
  TrackingNoteMutationResponse,
  VolunteerListResponse,
  VolunteerPiiRevealResponse,
  VolunteerProfileDetailResponse,
} from "../../shared/contracts.ts";
import { createApp } from "../../worker/app.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const TEST_SYNC_ENC_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";

// Independently verified Thai 13-digit national IDs (mod-11 checksum valid):
const VOLUNTEER_CITIZEN_ID = "1540600000013"; // masked -> 1-5406-xxxxx-xx-x
const SPOUSE_CITIZEN_ID = "1540600000021"; // masked -> 1-5406-xxxxx-xx-x
const CHILD_1_CITIZEN_ID = "3540600000044"; // masked -> 3-5406-xxxxx-xx-x
const CHILD_2_CITIZEN_ID = "1100700000001"; // masked -> 1-1007-xxxxx-xx-x
const VOLUNTEER_BANK_ACCOUNT = "0987654321"; // masked -> xxx-x-xx432-1
const BANK_UUID = "478fa3bb-942d-4605-9cb6-db82d263ea05";

interface VolunteerFixture {
  id: string;
  subdistrictCode: string;
  updatedAt: string;
  detail: Record<string, unknown>;
}

function makeRichVolunteerDetail(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "osm-detail-01",
    osm_code: "0054060101",
    citizen_id: VOLUNTEER_CITIZEN_ID,
    prefix_id: "01",
    first_name: "สมชาย",
    last_name: "ใจดี",
    full_name: "นายสมชาย ใจดี",
    phone: "0000000000", // triggers CRITICAL_PHONE initially
    email: "somchai@example.test",
    profile_image: null,
    gender: "male",
    osm_year: "2560",
    osm_registered_date: "2017-01-15",
    birth_date: "1985-04-12",
    marital_status: "married",
    number_of_children: 2,
    occupation_id: "occ-01",
    education_id: "edu-02",
    blood_type: "O",
    health_service_id: "GA0006419",
    bank_id: BANK_UUID,
    bank_account_number: VOLUNTEER_BANK_ACCOUNT,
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
    postal_code: "", // triggers CRITICAL_POSTAL_CODE (will be auto-resolved on sync 2)
    is_active: true,
    approval_status: "approved",
    osm_status: "",
    osm_showbbody: "1",
    new_registration_allowance_status: "eligible",
    created_at: "2024-01-01T00:00:00.000Z",
    updated_at: "2026-11-20T08:00:00.000Z",
    approval_date: "2024-01-10T00:00:00.000Z",
    created_by: { id: "u1", name: "จนท.บันทึก", position_name: "นักวิชาการสาธารณสุข" },
    updated_by: { id: "u2", name: "จนท.แก้ไข", scope_label: "อ.สอง" },
    approved_by: { id: "u3", name: "สสอ.สอง", scope_level: "district" },
    spouse: {
      citizen_id: SPOUSE_CITIZEN_ID,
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
        citizen_id: CHILD_1_CITIZEN_ID,
        prefix_id: "03",
        first_name: "ต้นกล้า",
        last_name: "ใจดี",
        gender: "male",
        birth_date: "2010-05-01",
        occupation_id: "occ-03",
        education_id: "edu-01",
        blood_type: "O",
        is_same_address: true,
        subdistrict_id: "540601",
        district_id: "5406",
        province_id: "54",
      },
      {
        order_of_children: 2,
        citizen_id: CHILD_2_CITIZEN_ID,
        prefix_id: "04",
        first_name: "ใบบัว",
        last_name: "ใจดี",
        gender: "female",
        birth_date: "2014-08-19",
        occupation_id: "occ-03",
        education_id: "edu-01",
        blood_type: "A",
        is_same_address: true,
        subdistrict_id: "540601",
        district_id: "5406",
        province_id: "54",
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
        custom_skill: "ดูแลผู้สูงอายุติดเตียง",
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
        topic: "การคัดกรองโรคไม่ติดต่อเรื้อรัง",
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
          note: "ผ่านเกณฑ์ 100%",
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

function createFakeThaiPhcFetch(
  getFixtures: () => VolunteerFixture[],
  requestLog: Array<{ method: string; path: string; body: string | null }> = [],
): typeof fetch {
  return async (input, init) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    const parsed = new URL(url);
    requestLog.push({
      method,
      path: parsed.pathname,
      body: typeof init?.body === "string" ? init.body : null,
    });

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
        ],
      });
    }

    if (parsed.pathname === "/api/v1/lookups/prefixes") {
      return Response.json({
        items: [
          { id: "01", name_th: "นาย" },
          { id: "02", name_th: "นาง" },
          { id: "03", name_th: "เด็กชาย" },
          { id: "04", name_th: "เด็กหญิง" },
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
    LOCAL_DEV_OPERATOR_EMAIL: "auditor.song@moph.go.th",
    THAIPHC_USERNAME: "song-sync-user",
    THAIPHC_PASSWORD: "song-sync-password",
    THAIPHC_CLIENT_ID: "song-client-id",
    SYNC_SESSION_ENC_KEY: TEST_SYNC_ENC_KEY,
  };
}

async function runSync(
  app: ReturnType<typeof createApp>,
  env: WorkerEnv,
  mode: "INCREMENTAL" | "FULL_REFRESH" = "INCREMENTAL",
): Promise<void> {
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
}

describe("Seam 1 — Six-Section Volunteer Profile Detail, Audited PII Reveal & Tracking Notes", () => {
  let harness: LocalD1Harness;

  beforeEach(async () => {
    harness = await createLocalD1Harness();
  });

  afterEach(async () => {
    await harness.dispose();
  });

  it("GET /api/volunteers/:osmId returns all 6 sections with all 11 Profile Lookups resolved to Thai labels, open & resolved defect history, and strict default PII masking", async () => {
    let nowMs = Date.parse("2026-11-26T09:00:00.000Z");
    let fixtures: VolunteerFixture[] = [
      {
        id: "osm-detail-01",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeRichVolunteerDetail(),
      },
    ];

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures),
      now: () => nowMs,
    });
    const env = createWorkerEnv(harness.db);

    // Sync 1: postal_code="" & phone="0000000000" -> 2 open CRITICAL defects
    await runSync(app, env);

    // Sync 2: fix postal_code upstream -> CRITICAL_POSTAL_CODE auto-resolves while CRITICAL_PHONE remains open
    nowMs = Date.parse("2026-11-26T10:30:00.000Z");
    fixtures = [
      {
        id: "osm-detail-01",
        subdistrictCode: "540601",
        updatedAt: "2026-11-26T10:00:00.000Z",
        detail: makeRichVolunteerDetail({
          postal_code: "54120",
          updated_at: "2026-11-26T10:00:00.000Z",
        }),
      },
    ];
    await runSync(app, env);

    const res = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/osm-detail-01"),
      env,
    );
    expect(res.status).toBe(200);

    const rawText = await res.text();
    // Strict default masking: volunteer, spouse, children citizen IDs and bank account MUST NEVER appear raw
    expect(rawText).not.toContain(VOLUNTEER_CITIZEN_ID);
    expect(rawText).not.toContain(SPOUSE_CITIZEN_ID);
    expect(rawText).not.toContain(CHILD_1_CITIZEN_ID);
    expect(rawText).not.toContain(CHILD_2_CITIZEN_ID);
    expect(rawText).not.toContain(VOLUNTEER_BANK_ACCOUNT);

    const detail = JSON.parse(rawText) as VolunteerProfileDetailResponse;
    expect(detail.osmId).toBe("osm-detail-01");
    expect(detail.osmCode).toBe("0054060101");
    expect(detail.fullName).toBe("นายสมชาย ใจดี");
    expect(detail.presenceStatus).toBe("ACTIVE");
    expect(detail.severity).toBe("CRITICAL");
    expect(detail.openCriticalCount).toBe(1);
    expect(detail.openWarningCount).toBe(0);

    // Tab 1.1: General + resolved prefixes/occupations/education
    expect(detail.general).toMatchObject({
      citizenIdMasked: "1-5406-xxxxx-xx-x",
      hasCitizenId: true,
      prefixId: "01",
      prefixNameTh: "นาย",
      firstName: "สมชาย",
      lastName: "ใจดี",
      occupationId: "occ-01",
      occupationNameTh: "เกษตรกรรม",
      educationId: "edu-02",
      educationNameTh: "มัธยมศึกษาตอนปลาย",
      isSmartphoneOwner: true,
    });

    // Tab 1.1 Address + resolved subdistricts/villages/health_services
    expect(detail.address).toMatchObject({
      addressNumber: "12/3",
      villageNo: "01",
      villageNameTh: "บ้านหนุนเหนือ",
      subdistrictId: "540601",
      subdistrictNameTh: "บ้านหนุน",
      districtId: "5406",
      districtNameTh: "สอง",
      provinceId: "54",
      provinceNameTh: "แพร่",
      postalCode: "54120",
      healthServiceCode: "GA0006419",
      healthServiceNameTh: "รพ.สต.บ้านหนุน",
      isHealthServiceUnassigned: false,
    });

    // Tab 1.2 Spouse (masked citizen ID + resolved lookups including village)
    expect(detail.spouse).toMatchObject({
      citizenIdMasked: "1-5406-xxxxx-xx-x",
      hasCitizenId: true,
      prefixNameTh: "นาง",
      firstName: "มาลี",
      occupationNameTh: "ค้าขาย",
      educationNameTh: "ประถมศึกษา",
      subdistrictNameTh: "บ้านหนุน",
      villageNameTh: "บ้านหนุนเหนือ",
    });

    // Tab 1.3 Children (ordered, masked citizen IDs + resolved lookups)
    expect(detail.children).toHaveLength(2);
    expect(detail.children[0]).toMatchObject({
      orderOfChildren: 1,
      citizenIdMasked: "3-5406-xxxxx-xx-x",
      prefixNameTh: "เด็กชาย",
      firstName: "ต้นกล้า",
      occupationNameTh: "นักเรียน/นักศึกษา",
    });
    expect(detail.children[1]).toMatchObject({
      orderOfChildren: 2,
      citizenIdMasked: "1-1007-xxxxx-xx-x",
      prefixNameTh: "เด็กหญิง",
      firstName: "ใบบัว",
    });

    // Tab 2 Official Positions (resolved lookup_official_positions)
    expect(detail.officialPositions).toHaveLength(1);
    expect(detail.officialPositions[0]).toMatchObject({
      positionId: "pos-01",
      positionNameTh: "ประธาน อสม. หมู่บ้าน",
      legacyCode: "L01",
    });

    // Tab 3 Special Skills (resolved lookup_special_skills)
    expect(detail.specialSkills).toHaveLength(1);
    expect(detail.specialSkills[0]).toMatchObject({
      skillId: "sk-01",
      skillNameTh: "อสม. เชี่ยวชาญการดูแลผู้สูงอายุ",
      customSkill: "ดูแลผู้สูงอายุติดเตียง",
    });

    // Tab 4 Club Positions (resolved lookup_club_positions)
    expect(detail.clubPositions).toHaveLength(1);
    expect(detail.clubPositions[0]).toMatchObject({
      clubPositionId: "club-01",
      clubPositionNameTh: "กรรมการชมรม อสม. ตำบล",
      appointedLevel: "subdistrict",
      termStartYear: "2567",
      termEndYear: "2571",
    });

    // Tab 5 Trainings (resolved lookup_training_courses) & e-Learning
    expect(detail.trainings).toHaveLength(1);
    expect(detail.trainings[0]).toMatchObject({
      courseId: "crs-01",
      courseNameTh: "หลักสูตร อสม. มาตรฐาน (43 ชั่วโมง)",
      trainedYear: "2568",
      topic: "การคัดกรองโรคไม่ติดต่อเรื้อรัง",
    });
    expect(detail.elearning.courses).toHaveLength(1);
    expect(detail.elearning.courses[0]).toMatchObject({
      courseKey: "el-ncd-2568",
      label: "หลักสูตร NCDs ออนไลน์",
      completed: true,
      completedLessons: 5,
      totalLessons: 5,
    });

    // Tab 6 Allowance & System (resolved lookup_banks + masked bank account)
    expect(detail.allowanceAndSystem).toMatchObject({
      allowanceStatus: "1",
      bankId: BANK_UUID,
      bankNameTh: "ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (ธ.ก.ส.)",
      bankAccountNumberMasked: "xxx-x-xx432-1",
      hasBankAccountNumber: true,
      approvalStatus: "approved",
      createdBy: { id: "u1", name: "จนท.บันทึก", positionName: "นักวิชาการสาธารณสุข" },
      updatedBy: { id: "u2", name: "จนท.แก้ไข", scopeLabel: "อ.สอง" },
      approvedBy: { id: "u3", name: "สสอ.สอง", scopeLevel: "district" },
    });

    // Open & Resolved defect history
    expect(detail.defects.open).toHaveLength(1);
    expect(detail.defects.open[0]).toMatchObject({
      ruleCode: "CRITICAL_PHONE",
      severity: "CRITICAL",
      fieldName: "phone",
      defectReason: "MISSING_OR_PLACEHOLDER",
      status: "OPEN",
      resolvedAtUtc: null,
    });
    expect(detail.defects.resolved).toHaveLength(1);
    expect(detail.defects.resolved[0]).toMatchObject({
      ruleCode: "CRITICAL_POSTAL_CODE",
      severity: "CRITICAL",
      fieldName: "postal_code",
      status: "RESOLVED",
      resolvedAtUtc: "2026-11-26T10:30:00.000Z",
    });

    // Unknown volunteer returns 404
    const notFoundRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/does-not-exist"),
      env,
    );
    expect(notFoundRes.status).toBe(404);
  });

  it("POST /api/volunteers/:osmId/reveal returns unmasked PII strictly for that single volunteer after recording an audit_logs PII_REVEAL row with zero raw PII stored", async () => {
    const OTHER_CITIZEN_ID = "1540600000030";
    const OTHER_BANK_ACCOUNT = "1122334455";
    const fixtures: VolunteerFixture[] = [
      {
        id: "osm-detail-01",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeRichVolunteerDetail(),
      },
      {
        id: "osm-detail-02",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeRichVolunteerDetail({
          id: "osm-detail-02",
          osm_code: "0054060102",
          citizen_id: OTHER_CITIZEN_ID,
          bank_account_number: OTHER_BANK_ACCOUNT,
          spouse: null,
          children: [],
          marital_status: "single",
          number_of_children: 0,
        }),
      },
    ];

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures),
      now: () => Date.parse("2026-11-26T11:15:00.000Z"),
    });
    const env = createWorkerEnv(harness.db);

    await runSync(app, env);

    const revealRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/osm-detail-01/reveal", {
        method: "POST",
      }),
      env,
    );
    expect(revealRes.status).toBe(200);

    const revealRaw = await revealRes.text();
    // Strictly scoped to osm-detail-01: never includes other volunteer's PII
    expect(revealRaw).not.toContain(OTHER_CITIZEN_ID);
    expect(revealRaw).not.toContain(OTHER_BANK_ACCOUNT);

    const revealed = JSON.parse(revealRaw) as VolunteerPiiRevealResponse;
    expect(revealed).toEqual({
      osmId: "osm-detail-01",
      revealedAtUtc: "2026-11-26T11:15:00.000Z",
      citizenId: VOLUNTEER_CITIZEN_ID,
      bankAccountNumber: VOLUNTEER_BANK_ACCOUNT,
      spouseCitizenId: SPOUSE_CITIZEN_ID,
      childrenCitizenIds: [
        { orderOfChildren: 1, citizenId: CHILD_1_CITIZEN_ID },
        { orderOfChildren: 2, citizenId: CHILD_2_CITIZEN_ID },
      ],
    });

    // Verify PII_REVEAL row was written to audit_logs with actor_email and target_id, and ZERO raw PII
    const auditRows = await harness.db
      .prepare(
        `SELECT actor_email, action_type, target_id, metadata_json, created_at_utc
         FROM audit_logs
         WHERE action_type = 'PII_REVEAL'`,
      )
      .all<{
        actor_email: string;
        action_type: string;
        target_id: string | null;
        metadata_json: string;
        created_at_utc: string;
      }>();

    expect(auditRows.results).toHaveLength(1);
    const auditRow = auditRows.results[0]!;
    expect(auditRow.actor_email).toBe("auditor.song@moph.go.th");
    expect(auditRow.action_type).toBe("PII_REVEAL");
    expect(auditRow.target_id).toBe("osm-detail-01");
    expect(auditRow.created_at_utc).toBe("2026-11-26T11:15:00.000Z");

    const serializedAudit = JSON.stringify(auditRow);
    expect(serializedAudit).not.toContain(VOLUNTEER_CITIZEN_ID);
    expect(serializedAudit).not.toContain(VOLUNTEER_BANK_ACCOUNT);
    expect(serializedAudit).not.toContain(SPOUSE_CITIZEN_ID);
    expect(serializedAudit).not.toContain(CHILD_1_CITIZEN_ID);
    expect(serializedAudit).not.toContain(CHILD_2_CITIZEN_ID);

    // Subsequent GET /api/volunteers/:osmId MUST remain strictly masked by default
    const detailAfterRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/osm-detail-01"),
      env,
    );
    expect(detailAfterRes.status).toBe(200);
    const detailAfterRaw = await detailAfterRes.text();
    expect(detailAfterRaw).not.toContain(VOLUNTEER_CITIZEN_ID);
    expect(detailAfterRaw).not.toContain(VOLUNTEER_BANK_ACCOUNT);
    expect(detailAfterRaw).not.toContain(SPOUSE_CITIZEN_ID);
    expect(detailAfterRaw).not.toContain(CHILD_1_CITIZEN_ID);

    // Revealing a non-existent volunteer returns 404 and does NOT write an audit log
    const missingRevealRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/osm-missing/reveal", {
        method: "POST",
      }),
      env,
    );
    expect(missingRevealRes.status).toBe(404);
    const auditCountAfterMissing = await harness.db
      .prepare("SELECT COUNT(*) AS cnt FROM audit_logs WHERE action_type = 'PII_REVEAL'")
      .first<{ cnt: number }>();
    expect(auditCountAfterMissing?.cnt).toBe(1);
  });

  it("creates and updates internal Tracking Notes via POST/PATCH with NOTE_UPSERT audit logs, reflects immediately in hasNote list filtering, and preserves notes across Manual Sync, Auto-Resolve, and Missing in Source without ever transmitting to ThaiPHC", async () => {
    const requestLog: Array<{ method: string; path: string; body: string | null }> = [];
    let nowMs = Date.parse("2026-11-26T09:00:00.000Z");
    let fixtures: VolunteerFixture[] = [
      {
        id: "osm-detail-01",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeRichVolunteerDetail(),
      },
      {
        id: "osm-detail-02",
        subdistrictCode: "540601",
        updatedAt: "2026-11-20T08:00:00.000Z",
        detail: makeRichVolunteerDetail({
          id: "osm-detail-02",
          osm_code: "0054060102",
          phone: "0891234567",
          postal_code: "54120",
        }),
      },
    ];

    const app = createApp({
      thaiPhcFetch: createFakeThaiPhcFetch(() => fixtures, requestLog),
      now: () => nowMs,
    });
    const env = createWorkerEnv(harness.db);

    await runSync(app, env, "INCREMENTAL");

    // Initially hasNote=true returns 0 volunteers
    const beforeNotesListRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers?hasNote=true"),
      env,
    );
    expect(beforeNotesListRes.status).toBe(200);
    expect(((await beforeNotesListRes.json()) as VolunteerListResponse).items).toHaveLength(0);

    // Create first Tracking Note
    nowMs = Date.parse("2026-11-26T10:00:00.000Z");
    const createRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/osm-detail-01/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          followUpStatus: "NOTIFIED_FACILITY",
          noteText: "แจ้ง รพ.สต.บ้านหนุน แก้ไขเบอร์โทรและรหัสไปรษณีย์แล้ว",
        }),
      }),
      env,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as TrackingNoteMutationResponse;
    expect(created.note).toMatchObject({
      osmId: "osm-detail-01",
      followUpStatus: "NOTIFIED_FACILITY",
      noteText: "แจ้ง รพ.สต.บ้านหนุน แก้ไขเบอร์โทรและรหัสไปรษณีย์แล้ว",
      authorEmail: "auditor.song@moph.go.th",
      createdAtUtc: "2026-11-26T10:00:00.000Z",
      updatedAtUtc: "2026-11-26T10:00:00.000Z",
    });

    // List filter hasNote=true immediately reflects the saved note
    const afterCreateListRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers?hasNote=true"),
      env,
    );
    expect(afterCreateListRes.status).toBe(200);
    const afterCreateList = (await afterCreateListRes.json()) as VolunteerListResponse;
    expect(afterCreateList.items.map((i) => i.osmId)).toEqual(["osm-detail-01"]);
    expect(afterCreateList.items[0]?.latestNote).toMatchObject({
      id: created.note.id,
      followUpStatus: "NOTIFIED_FACILITY",
      noteText: "แจ้ง รพ.สต.บ้านหนุน แก้ไขเบอร์โทรและรหัสไปรษณีย์แล้ว",
    });

    // Update note via PATCH as another operator
    nowMs = Date.parse("2026-11-26T11:00:00.000Z");
    const secondOperatorEnv: WorkerEnv = {
      ...env,
      LOCAL_DEV_OPERATOR_EMAIL: "officer2.song@moph.go.th",
    };
    const patchRes = await app.fetch(
      portalRequest(`http://127.0.0.1/api/volunteers/osm-detail-01/notes/${created.note.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          followUpStatus: "AWAITING_SYNC_VERIFY",
          noteText: "รพ.สต. แจ้งว่าอัปเดตใน ThaiPHC เรียบร้อยแล้ว รอซิงก์ยืนยัน",
        }),
      }),
      secondOperatorEnv,
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as TrackingNoteMutationResponse;
    expect(patched.note).toMatchObject({
      id: created.note.id,
      osmId: "osm-detail-01",
      followUpStatus: "AWAITING_SYNC_VERIFY",
      noteText: "รพ.สต. แจ้งว่าอัปเดตใน ThaiPHC เรียบร้อยแล้ว รอซิงก์ยืนยัน",
      authorEmail: "officer2.song@moph.go.th",
      createdAtUtc: "2026-11-26T10:00:00.000Z",
      updatedAtUtc: "2026-11-26T11:00:00.000Z",
    });

    // Optional followUpStatus on POST defaults to NOT_STARTED, and PATCH supports partial updates
    const optionalStatusRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/osm-detail-02/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noteText: "บันทึกติดตามโดยไม่ระบุสถานะ" }),
      }),
      env,
    );
    expect(optionalStatusRes.status).toBe(201);
    const optionalCreated = (await optionalStatusRes.json()) as TrackingNoteMutationResponse;
    expect(optionalCreated.note.followUpStatus).toBe("NOT_STARTED");

    const partialStatusPatch = await app.fetch(
      portalRequest(
        `http://127.0.0.1/api/volunteers/osm-detail-02/notes/${optionalCreated.note.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ followUpStatus: "FACILITY_FIXING" }),
        },
      ),
      env,
    );
    expect(partialStatusPatch.status).toBe(200);
    const partialPatched = (await partialStatusPatch.json()) as TrackingNoteMutationResponse;
    expect(partialPatched.note).toMatchObject({
      id: optionalCreated.note.id,
      followUpStatus: "FACILITY_FIXING",
      noteText: "บันทึกติดตามโดยไม่ระบุสถานะ",
    });

    const emptyPatchRes = await app.fetch(
      portalRequest(
        `http://127.0.0.1/api/volunteers/osm-detail-02/notes/${optionalCreated.note.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      ),
      env,
    );
    expect(emptyPatchRes.status).toBe(400);

    // Verify NOTE_UPSERT audit entries for creates and updates (including atomic noteId in CREATE metadata)
    const noteAudits = await harness.db
      .prepare(
        `SELECT actor_email, action_type, target_id, metadata_json
         FROM audit_logs
         WHERE action_type = 'NOTE_UPSERT'
         ORDER BY id ASC`,
      )
      .all<{
        actor_email: string;
        action_type: string;
        target_id: string | null;
        metadata_json: string;
      }>();
    expect(noteAudits.results).toHaveLength(4);
    expect(noteAudits.results[0]).toMatchObject({
      actor_email: "auditor.song@moph.go.th",
      action_type: "NOTE_UPSERT",
      target_id: "osm-detail-01",
    });
    expect(JSON.parse(noteAudits.results[0]!.metadata_json)).toMatchObject({
      operation: "CREATE",
      noteId: created.note.id,
      followUpStatus: "NOTIFIED_FACILITY",
    });
    expect(noteAudits.results[1]).toMatchObject({
      actor_email: "officer2.song@moph.go.th",
      action_type: "NOTE_UPSERT",
      target_id: "osm-detail-01",
    });

    // Validation & ownership checks
    const badStatusRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/osm-detail-01/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ followUpStatus: "INVALID_STATUS", noteText: "test" }),
      }),
      env,
    );
    expect(badStatusRes.status).toBe(400);

    const emptyTextRes = await app.fetch(
      portalRequest("http://127.0.0.1/api/volunteers/osm-detail-01/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ followUpStatus: "NOT_STARTED", noteText: "   " }),
      }),
      env,
    );
    expect(emptyTextRes.status).toBe(400);

    // Cross-volunteer PATCH attempt must return 404
    const wrongOwnerPatch = await app.fetch(
      portalRequest(`http://127.0.0.1/api/volunteers/osm-detail-02/notes/${created.note.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ followUpStatus: "FACILITY_FIXING", noteText: "wrong target" }),
      }),
      env,
    );
    expect(wrongOwnerPatch.status).toBe(404);

    // Clear upstream request log before running sync lifecycle stress test
    requestLog.length = 0;

    // 1) Subsequent FULL_REFRESH fixing all defects (Auto-Resolve transition)
    nowMs = Date.parse("2026-11-26T12:00:00.000Z");
    fixtures = [
      {
        id: "osm-detail-01",
        subdistrictCode: "540601",
        updatedAt: "2026-11-26T11:30:00.000Z",
        detail: makeRichVolunteerDetail({
          phone: "0891112233",
          postal_code: "54120",
          updated_at: "2026-11-26T11:30:00.000Z",
        }),
      },
      fixtures[1]!,
    ];
    await runSync(app, env, "FULL_REFRESH");

    const detailAfterAutoResolve = (await (
      await app.fetch(portalRequest("http://127.0.0.1/api/volunteers/osm-detail-01"), env)
    ).json()) as VolunteerProfileDetailResponse;
    expect(detailAfterAutoResolve.defects.open).toHaveLength(0);
    expect(detailAfterAutoResolve.defects.resolved).toHaveLength(2);
    expect(detailAfterAutoResolve.trackingNotes).toHaveLength(1);
    expect(detailAfterAutoResolve.trackingNotes[0]).toMatchObject({
      id: created.note.id,
      followUpStatus: "AWAITING_SYNC_VERIFY",
      noteText: "รพ.สต. แจ้งว่าอัปเดตใน ThaiPHC เรียบร้อยแล้ว รอซิงก์ยืนยัน",
    });

    // 2) Disappear from ThaiPHC -> MISSING_IN_SOURCE transition preserves Tracking Note
    nowMs = Date.parse("2026-11-26T13:00:00.000Z");
    fixtures = [fixtures[1]!];
    await runSync(app, env, "INCREMENTAL");

    const detailWhenMissing = (await (
      await app.fetch(portalRequest("http://127.0.0.1/api/volunteers/osm-detail-01"), env)
    ).json()) as VolunteerProfileDetailResponse;
    expect(detailWhenMissing.presenceStatus).toBe("MISSING_IN_SOURCE");
    expect(detailWhenMissing.trackingNotes).toHaveLength(1);
    expect(detailWhenMissing.trackingNotes[0]?.id).toBe(created.note.id);

    // Verify ZERO note text or non-allowlisted ThaiPHC requests were ever sent upstream
    const serializedUpstreamRequests = JSON.stringify(requestLog);
    expect(serializedUpstreamRequests).not.toContain("รพ.สต.");
    expect(serializedUpstreamRequests).not.toContain("AWAITING_SYNC_VERIFY");
    expect(serializedUpstreamRequests).not.toContain("notes");
    expect(
      requestLog.every(
        (req) =>
          req.method === "GET" ||
          req.path === "/api/v1/auth/login/json" ||
          req.path === "/api/v1/auth/token/refresh",
      ),
    ).toBe(true);
  });
});
