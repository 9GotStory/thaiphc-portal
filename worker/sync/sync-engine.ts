import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type {
  ActiveSyncResponse,
  PlanSyncRequest,
  PlanSyncResponse,
  SyncMode,
  SyncRunStatus,
  SyncRunSummary,
  SyncStepResponse,
} from "../../shared/contracts.ts";
import type { WorkerEnv } from "../env.ts";
import {
  normalizeAssignmentsPage,
  normalizeGenericLookups,
  normalizeHealthServiceLookups,
  normalizeSubdistrictLookups,
  normalizeVillageLookups,
  normalizeVolunteerProfile,
  unwrapDataObject,
  type NormalizedAssignmentItem,
  type NormalizedVolunteerProfile,
} from "./profile-normalizer.ts";
import { decryptSyncSessionTokens, encryptSyncSessionTokens } from "./session-crypto.ts";
import {
  LOOKUP_CATALOG_DEFINITIONS,
  type LookupCatalogDefinition,
  type ThaiPhcSyncGateway,
} from "./thaiphc-sync-gateway.ts";

export const SYNC_STEP_BATCH_SIZE = 20;
export const SYNC_UPSTREAM_CONCURRENCY = 4;
export const SYNC_LOCK_TTL_MS = 15 * 60 * 1000;
export const TOKEN_REFRESH_BUFFER_MS = 90 * 1000;
const ASSIGNMENTS_PAGE_SIZE = 1000;
const MAX_ASSIGNMENT_PAGES = 10;
const QUEUE_INSERT_CHUNK_SIZE = 20;

export class SyncEngineError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: string;
  readonly activeRun?: SyncRunSummary;

  constructor(
    status: ContentfulStatusCode,
    code: string,
    message: string,
    activeRun?: SyncRunSummary,
  ) {
    super(message);
    this.name = "SyncEngineError";
    this.status = status;
    this.code = code;
    this.activeRun = activeRun;
  }
}

interface SyncRunDbRow {
  run_id: string;
  sync_mode: SyncMode;
  target_subdistrict_code: string | null;
  status: SyncRunStatus;
  started_by_email: string;
  total_in_source: number;
  unchanged_count: number;
  total_queued: number;
  processed_count: number;
  succeeded_count: number;
  failed_count: number;
  missing_in_source_count: number;
  unexpected_fields_json: string;
  started_at_utc: string;
  heartbeat_at_utc: string;
  finished_at_utc: string | null;
  error_summary: string | null;
}

interface SyncSessionDbRow {
  run_id: string;
  encrypted_payload: string;
  iv_b64: string;
  access_token_expires_at_utc: string;
}

interface ExistingProfileMetaRow {
  osm_id: string;
  source_updated_at: string | null;
  presence_status: "ACTIVE" | "MISSING_IN_SOURCE";
  detail_synced_at_utc: string | null;
}

interface QueueItemRow {
  osm_id: string;
  assignment_updated_at: string | null;
}

interface UpstreamCredentials {
  username: string;
  password: string;
  clientId: string;
  sessionEncKey: string;
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string");
    }
  } catch {
    // Fall back to empty array on corrupted JSON.
  }
  return [];
}

function toSyncRunSummary(row: SyncRunDbRow): SyncRunSummary {
  const remainingPending =
    row.status === "COMPLETED" ? 0 : Math.max(0, row.total_queued - row.processed_count);
  return {
    runId: row.run_id,
    syncMode: row.sync_mode,
    targetSubdistrictCode: row.target_subdistrict_code,
    status: row.status,
    startedByEmail: row.started_by_email,
    totalInSource: row.total_in_source,
    unchangedCount: row.unchanged_count,
    totalQueued: row.total_queued,
    processedCount: row.processed_count,
    succeededCount: row.succeeded_count,
    failedCount: row.failed_count,
    missingInSourceCount: row.missing_in_source_count,
    remainingPending,
    unexpectedFields: parseJsonStringArray(row.unexpected_fields_json),
    startedAtUtc: row.started_at_utc,
    heartbeatAtUtc: row.heartbeat_at_utc,
    finishedAtUtc: row.finished_at_utc,
    errorSummary: row.error_summary,
  };
}

function isRunStale(heartbeatAtUtc: string, nowMs: number): boolean {
  const heartbeatMs = Date.parse(heartbeatAtUtc);
  if (Number.isNaN(heartbeatMs)) {
    return true;
  }
  return nowMs - heartbeatMs >= SYNC_LOCK_TTL_MS;
}

function resolveRequiredSecrets(env: WorkerEnv): UpstreamCredentials {
  const username = env.THAIPHC_USERNAME?.trim() ?? "";
  const password = env.THAIPHC_PASSWORD?.trim() ?? "";
  const clientId = env.THAIPHC_CLIENT_ID?.trim() ?? "";
  if (!username || !password || !clientId) {
    throw new SyncEngineError(
      503,
      "UPSTREAM_CREDENTIALS_NOT_CONFIGURED",
      "ThaiPHC Worker Secrets (username, password, client_id) are not configured for this environment.",
    );
  }

  const sessionEncKey = env.SYNC_SESSION_ENC_KEY?.trim() ?? "";
  if (sessionEncKey.length < 16) {
    throw new SyncEngineError(
      503,
      "SYNC_SESSION_KEY_NOT_CONFIGURED",
      "Worker Secret SYNC_SESSION_ENC_KEY is not configured for encrypting sync sessions.",
    );
  }

  return { username, password, clientId, sessionEncKey };
}

function extractTokenResponse(payload: unknown): {
  accessToken: string;
  refreshToken: string | null;
  expiresInSeconds: number;
} | null {
  const obj = unwrapDataObject(payload);
  if (!obj) {
    return null;
  }
  const accessToken =
    typeof obj.access_token === "string" && obj.access_token.trim().length > 0
      ? obj.access_token.trim()
      : null;
  if (!accessToken) {
    return null;
  }
  const refreshToken =
    typeof obj.refresh_token === "string" && obj.refresh_token.trim().length > 0
      ? obj.refresh_token.trim()
      : null;
  const expiresInSeconds =
    typeof obj.expires_in === "number" && Number.isFinite(obj.expires_in) && obj.expires_in > 0
      ? obj.expires_in
      : 600;
  return { accessToken, refreshToken, expiresInSeconds };
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await worker(items[currentIndex]!);
    }
  }

  const workerCount = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

function buildLookupUpsertStatements(
  db: D1Database,
  def: LookupCatalogDefinition,
  payload: unknown,
  syncedAtUtc: string,
): D1PreparedStatement[] {
  if (def.key === "subdistricts") {
    return normalizeSubdistrictLookups(payload).map((row) =>
      db
        .prepare(
          `INSERT INTO lookup_subdistricts (
             code, name_th, name_en, postal_code, label,
             district_code, district_name_th, district_name_en,
             province_code, province_name_th, province_name_en, synced_at_utc
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(code) DO UPDATE SET
             name_th = excluded.name_th,
             name_en = excluded.name_en,
             postal_code = excluded.postal_code,
             label = excluded.label,
             district_code = excluded.district_code,
             district_name_th = excluded.district_name_th,
             district_name_en = excluded.district_name_en,
             province_code = excluded.province_code,
             province_name_th = excluded.province_name_th,
             province_name_en = excluded.province_name_en,
             synced_at_utc = excluded.synced_at_utc`,
        )
        .bind(
          row.code,
          row.nameTh,
          row.nameEn,
          row.postalCode,
          row.label,
          row.districtCode,
          row.districtNameTh,
          row.districtNameEn,
          row.provinceCode,
          row.provinceNameTh,
          row.provinceNameEn,
          syncedAtUtc,
        ),
    );
  }

  if (def.key === "villages") {
    return normalizeVillageLookups(payload).map((row) =>
      db
        .prepare(
          `INSERT INTO lookup_villages (
             code, village_code_8digit, name_th, name_en, village_no, metro_status, label,
             subdistrict_code, subdistrict_name_th, subdistrict_name_en,
             district_code, district_name_th, district_name_en,
             province_code, province_name_th, province_name_en,
             health_service_code, health_service_name_th, health_service_name_en, synced_at_utc
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(code) DO UPDATE SET
             village_code_8digit = excluded.village_code_8digit,
             name_th = excluded.name_th,
             name_en = excluded.name_en,
             village_no = excluded.village_no,
             metro_status = excluded.metro_status,
             label = excluded.label,
             subdistrict_code = excluded.subdistrict_code,
             subdistrict_name_th = excluded.subdistrict_name_th,
             subdistrict_name_en = excluded.subdistrict_name_en,
             district_code = excluded.district_code,
             district_name_th = excluded.district_name_th,
             district_name_en = excluded.district_name_en,
             province_code = excluded.province_code,
             province_name_th = excluded.province_name_th,
             province_name_en = excluded.province_name_en,
             health_service_code = excluded.health_service_code,
             health_service_name_th = excluded.health_service_name_th,
             health_service_name_en = excluded.health_service_name_en,
             synced_at_utc = excluded.synced_at_utc`,
        )
        .bind(
          row.code,
          row.villageCode8Digit,
          row.nameTh,
          row.nameEn,
          row.villageNo,
          row.metroStatus,
          row.label,
          row.subdistrictCode,
          row.subdistrictNameTh,
          row.subdistrictNameEn,
          row.districtCode,
          row.districtNameTh,
          row.districtNameEn,
          row.provinceCode,
          row.provinceNameTh,
          row.provinceNameEn,
          row.healthServiceCode,
          row.healthServiceNameTh,
          row.healthServiceNameEn,
          syncedAtUtc,
        ),
    );
  }

  if (def.key === "health_services") {
    return normalizeHealthServiceLookups(payload).map((row) =>
      db
        .prepare(
          `INSERT INTO lookup_health_services (
             code, name_th, name_en, legacy_5digit_code, legacy_9digit_code, village_no,
             subdistrict_code, subdistrict_name_th, district_code, province_code,
             health_service_type_id, health_service_type_name_th, service_areas_json, synced_at_utc
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(code) DO UPDATE SET
             name_th = excluded.name_th,
             name_en = excluded.name_en,
             legacy_5digit_code = excluded.legacy_5digit_code,
             legacy_9digit_code = excluded.legacy_9digit_code,
             village_no = excluded.village_no,
             subdistrict_code = excluded.subdistrict_code,
             subdistrict_name_th = excluded.subdistrict_name_th,
             district_code = excluded.district_code,
             province_code = excluded.province_code,
             health_service_type_id = excluded.health_service_type_id,
             health_service_type_name_th = excluded.health_service_type_name_th,
             service_areas_json = excluded.service_areas_json,
             synced_at_utc = excluded.synced_at_utc`,
        )
        .bind(
          row.code,
          row.nameTh,
          row.nameEn,
          row.legacy5DigitCode,
          row.legacy9DigitCode,
          row.villageNo,
          row.subdistrictCode,
          row.subdistrictNameTh,
          row.districtCode,
          row.provinceCode,
          row.healthServiceTypeId,
          row.healthServiceTypeNameTh,
          row.serviceAreasJson,
          syncedAtUtc,
        ),
    );
  }

  return normalizeGenericLookups(def.key, payload).map((row) =>
    db
      .prepare(
        `INSERT INTO ${def.tableName} (code, name_th, name_en, label, raw_json, synced_at_utc)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(code) DO UPDATE SET
           name_th = excluded.name_th,
           name_en = excluded.name_en,
           label = excluded.label,
           raw_json = excluded.raw_json,
           synced_at_utc = excluded.synced_at_utc`,
      )
      .bind(row.code, row.nameTh, row.nameEn, row.label, row.rawJson, syncedAtUtc),
  );
}

function buildProfilePersistenceStatements(
  db: D1Database,
  profile: NormalizedVolunteerProfile,
  runId: string,
  syncedAtUtc: string,
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];

  // Use INSERT ... ON CONFLICT DO UPDATE (never INSERT OR REPLACE) so FK children like future
  // tracking_notes and quality_defects are preserved across sync runs.
  stmts.push(
    db
      .prepare(
        `INSERT INTO osm_profiles (
           osm_id, osm_code, citizen_id, prefix_id, first_name, last_name, full_name,
           phone, email, profile_image, gender, osm_year, osm_registered_date, birth_date,
           marital_status, number_of_children, occupation_id, education_id, blood_type,
           health_service_id, bank_id, bank_account_number, volunteer_status,
           is_smartphone_owner, address_number, alley, street, village_no, village_name,
           village_code, province_id, district_id, subdistrict_id, postal_code, is_active,
           approval_status, osm_status, osm_showbbody, new_registration_allowance_status,
           source_created_at, source_updated_at, approval_date, created_by_json,
           updated_by_json, approved_by_json, elearning_meta_json, presence_status,
           last_seen_run_id, detail_synced_at_utc, unexpected_fields_json
         ) VALUES (
           ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
           ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?
         )
         ON CONFLICT(osm_id) DO UPDATE SET
           osm_code = excluded.osm_code,
           citizen_id = excluded.citizen_id,
           prefix_id = excluded.prefix_id,
           first_name = excluded.first_name,
           last_name = excluded.last_name,
           full_name = excluded.full_name,
           phone = excluded.phone,
           email = excluded.email,
           profile_image = excluded.profile_image,
           gender = excluded.gender,
           osm_year = excluded.osm_year,
           osm_registered_date = excluded.osm_registered_date,
           birth_date = excluded.birth_date,
           marital_status = excluded.marital_status,
           number_of_children = excluded.number_of_children,
           occupation_id = excluded.occupation_id,
           education_id = excluded.education_id,
           blood_type = excluded.blood_type,
           health_service_id = excluded.health_service_id,
           bank_id = excluded.bank_id,
           bank_account_number = excluded.bank_account_number,
           volunteer_status = excluded.volunteer_status,
           is_smartphone_owner = excluded.is_smartphone_owner,
           address_number = excluded.address_number,
           alley = excluded.alley,
           street = excluded.street,
           village_no = excluded.village_no,
           village_name = excluded.village_name,
           village_code = excluded.village_code,
           province_id = excluded.province_id,
           district_id = excluded.district_id,
           subdistrict_id = excluded.subdistrict_id,
           postal_code = excluded.postal_code,
           is_active = excluded.is_active,
           approval_status = excluded.approval_status,
           osm_status = excluded.osm_status,
           osm_showbbody = excluded.osm_showbbody,
           new_registration_allowance_status = excluded.new_registration_allowance_status,
           source_created_at = excluded.source_created_at,
           source_updated_at = excluded.source_updated_at,
           approval_date = excluded.approval_date,
           created_by_json = excluded.created_by_json,
           updated_by_json = excluded.updated_by_json,
           approved_by_json = excluded.approved_by_json,
           elearning_meta_json = excluded.elearning_meta_json,
           presence_status = 'ACTIVE',
           last_seen_run_id = excluded.last_seen_run_id,
           detail_synced_at_utc = excluded.detail_synced_at_utc,
           unexpected_fields_json = excluded.unexpected_fields_json`,
      )
      .bind(
        profile.osmId,
        profile.osmCode,
        profile.citizenId,
        profile.prefixId,
        profile.firstName,
        profile.lastName,
        profile.fullName,
        profile.phone,
        profile.email,
        profile.profileImage,
        profile.gender,
        profile.osmYear,
        profile.osmRegisteredDate,
        profile.birthDate,
        profile.maritalStatus,
        profile.numberOfChildren,
        profile.occupationId,
        profile.educationId,
        profile.bloodType,
        profile.healthServiceId,
        profile.bankId,
        profile.bankAccountNumber,
        profile.volunteerStatus,
        profile.isSmartphoneOwner,
        profile.addressNumber,
        profile.alley,
        profile.street,
        profile.villageNo,
        profile.villageName,
        profile.villageCode,
        profile.provinceId,
        profile.districtId,
        profile.subdistrictId,
        profile.postalCode,
        profile.isActive,
        profile.approvalStatus,
        profile.osmStatus,
        profile.osmShowbbody,
        profile.newRegistrationAllowanceStatus,
        profile.sourceCreatedAt,
        profile.sourceUpdatedAt,
        profile.approvalDate,
        profile.createdByJson,
        profile.updatedByJson,
        profile.approvedByJson,
        profile.elearningMetaJson,
        runId,
        syncedAtUtc,
        JSON.stringify(profile.unexpectedFields),
      ),
  );

  // Replace 1-to-0..1 spouse
  stmts.push(db.prepare("DELETE FROM osm_spouses WHERE osm_id = ?").bind(profile.osmId));
  if (profile.spouse) {
    const s = profile.spouse;
    stmts.push(
      db
        .prepare(
          `INSERT INTO osm_spouses (
             osm_id, citizen_id, prefix_id, first_name, last_name, phone, gender, birth_date,
             occupation_id, education_id, blood_type, is_same_address, address_number, alley,
             street, village_no, village_name, province_id, district_id, subdistrict_id, postal_code
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          profile.osmId,
          s.citizenId,
          s.prefixId,
          s.firstName,
          s.lastName,
          s.phone,
          s.gender,
          s.birthDate,
          s.occupationId,
          s.educationId,
          s.bloodType,
          s.isSameAddress,
          s.addressNumber,
          s.alley,
          s.street,
          s.villageNo,
          s.villageName,
          s.provinceId,
          s.districtId,
          s.subdistrictId,
          s.postalCode,
        ),
    );
  }

  // Replace children
  stmts.push(db.prepare("DELETE FROM osm_children WHERE osm_id = ?").bind(profile.osmId));
  for (const c of profile.children) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO osm_children (
             osm_id, order_of_children, citizen_id, prefix_id, first_name, last_name, phone,
             gender, birth_date, occupation_id, education_id, blood_type, is_same_address,
             address_number, alley, street, village_no, village_name, province_id,
             district_id, subdistrict_id, postal_code
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          profile.osmId,
          c.orderOfChildren,
          c.citizenId,
          c.prefixId,
          c.firstName,
          c.lastName,
          c.phone,
          c.gender,
          c.birthDate,
          c.occupationId,
          c.educationId,
          c.bloodType,
          c.isSameAddress,
          c.addressNumber,
          c.alley,
          c.street,
          c.villageNo,
          c.villageName,
          c.provinceId,
          c.districtId,
          c.subdistrictId,
          c.postalCode,
        ),
    );
  }

  // Replace official positions
  stmts.push(db.prepare("DELETE FROM osm_official_positions WHERE osm_id = ?").bind(profile.osmId));
  for (const pos of profile.officialPositions) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO osm_official_positions (
             osm_id, position_id, custom_title, record_id, name_th, legacy_code
           ) VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          profile.osmId,
          pos.positionId,
          pos.customTitle,
          pos.recordId,
          pos.nameTh,
          pos.legacyCode,
        ),
    );
  }

  // Replace special skills
  stmts.push(db.prepare("DELETE FROM osm_special_skills WHERE osm_id = ?").bind(profile.osmId));
  for (const skill of profile.specialSkills) {
    stmts.push(
      db
        .prepare(`INSERT INTO osm_special_skills (osm_id, skill_id, custom_skill) VALUES (?, ?, ?)`)
        .bind(profile.osmId, skill.skillId, skill.customSkill),
    );
  }

  // Replace club positions
  stmts.push(db.prepare("DELETE FROM osm_club_positions WHERE osm_id = ?").bind(profile.osmId));
  for (const club of profile.clubPositions) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO osm_club_positions (
             osm_id, club_position_id, appointed_level, term_start_year, term_end_year,
             appointed_date, image_path, certificate_path
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          profile.osmId,
          club.clubPositionId,
          club.appointedLevel,
          club.termStartYear,
          club.termEndYear,
          club.appointedDate,
          club.imagePath,
          club.certificatePath,
        ),
    );
  }

  // Replace trainings
  stmts.push(db.prepare("DELETE FROM osm_trainings WHERE osm_id = ?").bind(profile.osmId));
  for (const training of profile.trainings) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO osm_trainings (
             osm_id, record_id, course_id, course_name_th, legacy_code,
             trained_year, topic, channel, elearning_course_key
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          profile.osmId,
          training.recordId,
          training.courseId,
          training.courseNameTh,
          training.legacyCode,
          training.trainedYear,
          training.topic,
          training.channel,
          training.elearningCourseKey,
        ),
    );
  }

  // Replace e-learning courses
  stmts.push(db.prepare("DELETE FROM osm_elearning_courses WHERE osm_id = ?").bind(profile.osmId));
  for (const course of profile.elearningCourses) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO osm_elearning_courses (
             osm_id, course_key, label, note, selectable_until, curriculum_id,
             completed, completed_at, completed_lessons, total_lessons
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          profile.osmId,
          course.courseKey,
          course.label,
          course.note,
          course.selectableUntil,
          course.curriculumId,
          course.completed,
          course.completedAt,
          course.completedLessons,
          course.totalLessons,
        ),
    );
  }

  return stmts;
}

export async function getActiveSyncRun(
  db: D1Database,
  nowFn: () => number = Date.now,
): Promise<ActiveSyncResponse> {
  const row = await db
    .prepare(
      `SELECT * FROM sync_runs
       WHERE status IN ('RUNNING', 'PAUSED')
       ORDER BY heartbeat_at_utc DESC
       LIMIT 1`,
    )
    .first<SyncRunDbRow>();

  if (!row) {
    return { activeRun: null, isStale: false };
  }

  return {
    activeRun: toSyncRunSummary(row),
    isStale: row.status === "RUNNING" && isRunStale(row.heartbeat_at_utc, nowFn()),
  };
}

export async function listSyncRuns(db: D1Database, limit = 20): Promise<SyncRunSummary[]> {
  const safeLimit = Math.max(1, Math.min(limit, 100));
  const result = await db
    .prepare(
      `SELECT * FROM sync_runs
       ORDER BY started_at_utc DESC
       LIMIT ?`,
    )
    .bind(safeLimit)
    .all<SyncRunDbRow>();

  return result.results.map(toSyncRunSummary);
}

async function failPlannedRun(
  db: D1Database,
  runId: string,
  nowIso: string,
  errorCode: string,
): Promise<void> {
  await db.batch([
    db
      .prepare(
        `UPDATE sync_runs
         SET status = 'FAILED', finished_at_utc = ?, heartbeat_at_utc = ?, error_summary = ?
         WHERE run_id = ?`,
      )
      .bind(nowIso, nowIso, errorCode, runId),
    db.prepare("DELETE FROM sync_sessions WHERE run_id = ?").bind(runId),
  ]);
}

export async function planManualSync(
  db: D1Database,
  gateway: ThaiPhcSyncGateway,
  env: WorkerEnv,
  operatorEmail: string,
  request: PlanSyncRequest,
  nowFn: () => number = Date.now,
): Promise<PlanSyncResponse> {
  const mode: SyncMode = request.mode ?? "INCREMENTAL";
  if (mode !== "INCREMENTAL") {
    throw new SyncEngineError(
      400,
      "UNSUPPORTED_SYNC_MODE",
      `Sync mode "${mode}" is not supported yet. Only INCREMENTAL is enabled.`,
    );
  }

  const credentials = resolveRequiredSecrets(env);
  const nowMs = nowFn();
  const nowIso = new Date(nowMs).toISOString();

  // Single Active Sync Lock check
  const activeRow = await db
    .prepare(
      `SELECT * FROM sync_runs
       WHERE status = 'RUNNING'
       ORDER BY heartbeat_at_utc DESC
       LIMIT 1`,
    )
    .first<SyncRunDbRow>();

  if (activeRow) {
    if (!isRunStale(activeRow.heartbeat_at_utc, nowMs)) {
      throw new SyncEngineError(
        409,
        "SYNC_ALREADY_RUNNING",
        `Another Manual Sync run (${activeRow.run_id}) started by ${activeRow.started_by_email} is currently active.`,
        toSyncRunSummary(activeRow),
      );
    }
    // Stale lock recovery: mark expired run FAILED and purge its session before acquiring lock
    await failPlannedRun(db, activeRow.run_id, nowIso, "STALE_LOCK_EXPIRED");
  }

  const runId = `sync_${crypto.randomUUID()}`;

  // Claim lock immediately so concurrent requests observe RUNNING status
  await db
    .prepare(
      `INSERT INTO sync_runs (
         run_id, sync_mode, target_subdistrict_code, status, started_by_email,
         started_at_utc, heartbeat_at_utc
       ) VALUES (?, ?, NULL, 'RUNNING', ?, ?, ?)`,
    )
    .bind(runId, mode, operatorEmail, nowIso, nowIso)
    .run();

  try {
    // 1. Authenticate once via Worker Secrets
    const loginResult = await gateway.loginJson(
      credentials.username,
      credentials.password,
      credentials.clientId,
    );
    const loginTokens = loginResult.ok ? extractTokenResponse(loginResult.json) : null;
    if (!loginResult.ok || !loginTokens || !loginTokens.refreshToken) {
      const code = !loginResult.ok
        ? (loginResult.errorCode ?? "UPSTREAM_LOGIN_FAILED")
        : "MISSING_UPSTREAM_TOKENS";
      throw new SyncEngineError(
        502,
        `UPSTREAM_LOGIN_${code}`,
        "Failed to authenticate against ThaiPHC upstream API.",
      );
    }

    const expiresAtIso = new Date(nowFn() + loginTokens.expiresInSeconds * 1000).toISOString();
    const encrypted = await encryptSyncSessionTokens(
      {
        accessToken: loginTokens.accessToken,
        refreshToken: loginTokens.refreshToken,
      },
      credentials.sessionEncKey,
    );

    await db
      .prepare(
        `INSERT INTO sync_sessions (
           run_id, encrypted_payload, iv_b64, access_token_expires_at_utc,
           created_at_utc, updated_at_utc
         ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(runId, encrypted.encryptedPayload, encrypted.ivB64, expiresAtIso, nowIso, nowIso)
      .run();

    // 2. Refresh all 11 Profile Lookup catalogs
    const lookupResults = await runWithConcurrency(
      LOOKUP_CATALOG_DEFINITIONS,
      SYNC_UPSTREAM_CONCURRENCY,
      async (def) => ({
        def,
        res: await gateway.fetchLookup(loginTokens.accessToken, def.key),
      }),
    );

    const lookupStmts: D1PreparedStatement[] = [];
    for (const { def, res } of lookupResults) {
      if (!res.ok) {
        throw new SyncEngineError(
          502,
          `LOOKUP_FETCH_FAILED_${def.key.toUpperCase()}`,
          `Failed to refresh Profile Lookup catalog "${def.key}" (${res.errorCode ?? "UNKNOWN"}).`,
        );
      }
      lookupStmts.push(...buildLookupUpsertStatements(db, def, res.json, nowIso));
    }
    if (lookupStmts.length > 0) {
      await db.batch(lookupStmts);
    }

    // 3. Fetch complete active approved 54 / 5406 assignments index (pageSize=1000)
    const activeById = new Map<string, NormalizedAssignmentItem>();
    let reportedTotal: number | null = null;
    let totalRawReceived = 0;

    for (let page = 1; page <= MAX_ASSIGNMENT_PAGES; page += 1) {
      const pageRes = await gateway.fetchAssignmentsPage(
        loginTokens.accessToken,
        page,
        ASSIGNMENTS_PAGE_SIZE,
      );
      if (!pageRes.ok) {
        throw new SyncEngineError(
          502,
          `ASSIGNMENTS_FETCH_FAILED_${pageRes.errorCode ?? "UNKNOWN"}`,
          `Failed to fetch ThaiPHC assignments page ${page}.`,
        );
      }

      const normalized = normalizeAssignmentsPage(pageRes.json);
      if (normalized.outOfScopeCount > 0) {
        throw new SyncEngineError(
          502,
          "SCOPE_VIOLATION",
          `Assignments index returned ${normalized.outOfScopeCount} record(s) outside Geographic Scope (54 / 5406).`,
        );
      }

      if (normalized.reportedTotal !== null) {
        reportedTotal = normalized.reportedTotal;
      }

      totalRawReceived += normalized.items.length;
      for (const item of normalized.items) {
        activeById.set(item.osmId, item);
      }

      if (normalized.items.length === 0) {
        break;
      }
      if (reportedTotal !== null && totalRawReceived >= reportedTotal) {
        break;
      }
      if (normalized.items.length < ASSIGNMENTS_PAGE_SIZE) {
        break;
      }
    }

    if (reportedTotal === null || activeById.size !== reportedTotal) {
      throw new SyncEngineError(
        502,
        "INCOMPLETE_ASSIGNMENTS_INDEX",
        `Assignments index completeness check failed (received ${activeById.size}, reported total ${reportedTotal ?? "unknown"}).`,
      );
    }

    // 4. Compare against existing D1 osm_profiles
    const existingRows = await db
      .prepare(
        `SELECT osm_id, source_updated_at, presence_status, detail_synced_at_utc
         FROM osm_profiles`,
      )
      .all<ExistingProfileMetaRow>();

    const existingMap = new Map<string, ExistingProfileMetaRow>(
      existingRows.results.map((r) => [r.osm_id, r]),
    );

    const newlyMissingIds: string[] = [];
    let totalMissingInSource = 0;

    for (const existing of existingRows.results) {
      if (!activeById.has(existing.osm_id)) {
        totalMissingInSource += 1;
        if (existing.presence_status === "ACTIVE") {
          newlyMissingIds.push(existing.osm_id);
        }
      }
    }

    const toEnqueue: NormalizedAssignmentItem[] = [];
    const unchangedIds: string[] = [];

    for (const item of activeById.values()) {
      const existing = existingMap.get(item.osmId);
      const needsSync =
        !existing ||
        existing.detail_synced_at_utc === null ||
        existing.presence_status === "MISSING_IN_SOURCE" ||
        (item.updatedAt !== null && item.updatedAt !== existing.source_updated_at);

      if (needsSync) {
        toEnqueue.push(item);
      } else {
        unchangedIds.push(item.osmId);
      }
    }

    // 5. Atomically persist Missing-in-Source flags, Sync Queue, run counters, and audit_logs
    const finishNowIso = new Date(nowFn()).toISOString();
    const batchStmts: D1PreparedStatement[] = [];

    for (const osmId of newlyMissingIds) {
      batchStmts.push(
        db
          .prepare(
            `UPDATE osm_profiles
             SET presence_status = 'MISSING_IN_SOURCE'
             WHERE osm_id = ?`,
          )
          .bind(osmId),
      );
    }

    for (const osmId of unchangedIds) {
      batchStmts.push(
        db
          .prepare(
            `UPDATE osm_profiles
             SET last_seen_run_id = ?
             WHERE osm_id = ?`,
          )
          .bind(runId, osmId),
      );
    }

    // Multi-row inserts (20 rows x 4 params = 80 params < D1 100-param limit)
    for (let i = 0; i < toEnqueue.length; i += QUEUE_INSERT_CHUNK_SIZE) {
      const chunk = toEnqueue.slice(i, i + QUEUE_INSERT_CHUNK_SIZE);
      const placeholders = chunk.map(() => "(?, ?, ?, 'PENDING', 0)").join(", ");
      const params: unknown[] = [];
      for (const item of chunk) {
        params.push(runId, item.osmId, item.updatedAt);
      }
      batchStmts.push(
        db
          .prepare(
            `INSERT INTO sync_queue (run_id, osm_id, assignment_updated_at, status, attempts)
             VALUES ${placeholders}`,
          )
          .bind(...params),
      );
    }

    const isImmediatelyDone = toEnqueue.length === 0;
    batchStmts.push(
      db
        .prepare(
          `UPDATE sync_runs
           SET total_in_source = ?,
               unchanged_count = ?,
               total_queued = ?,
               missing_in_source_count = ?,
               status = ?,
               heartbeat_at_utc = ?,
               finished_at_utc = ?
           WHERE run_id = ?`,
        )
        .bind(
          activeById.size,
          unchangedIds.length,
          toEnqueue.length,
          totalMissingInSource,
          isImmediatelyDone ? "COMPLETED" : "RUNNING",
          finishNowIso,
          isImmediatelyDone ? finishNowIso : null,
          runId,
        ),
    );

    batchStmts.push(
      db
        .prepare(
          `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
           VALUES (?, 'SYNC_START', ?, ?, ?)`,
        )
        .bind(
          operatorEmail,
          runId,
          JSON.stringify({
            syncMode: mode,
            totalInSource: activeById.size,
            totalQueued: toEnqueue.length,
            unchangedCount: unchangedIds.length,
            missingInSourceCount: totalMissingInSource,
            lookupsRefreshed: LOOKUP_CATALOG_DEFINITIONS.length,
          }),
          finishNowIso,
        ),
    );

    if (isImmediatelyDone) {
      batchStmts.push(db.prepare("DELETE FROM sync_sessions WHERE run_id = ?").bind(runId));
      batchStmts.push(
        db
          .prepare(
            `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
             VALUES (?, 'SYNC_COMPLETE', ?, ?, ?)`,
          )
          .bind(
            operatorEmail,
            runId,
            JSON.stringify({
              syncMode: mode,
              totalQueued: 0,
              processedCount: 0,
              succeededCount: 0,
              failedCount: 0,
              missingInSourceCount: totalMissingInSource,
            }),
            finishNowIso,
          ),
      );
    }

    try {
      await db.batch(batchStmts);
    } catch {
      throw new SyncEngineError(
        500,
        "SYNC_BATCH_COMMIT_FAILED",
        "Failed to commit sync batch atomically; all changes were rolled back.",
      );
    }

    const updatedRow = await db
      .prepare("SELECT * FROM sync_runs WHERE run_id = ?")
      .bind(runId)
      .first<SyncRunDbRow>();

    if (!updatedRow) {
      throw new SyncEngineError(
        500,
        "SYNC_RUN_READBACK_FAILED",
        "Planned sync run could not be loaded.",
      );
    }

    return {
      run: toSyncRunSummary(updatedRow),
      lookupsRefreshed: LOOKUP_CATALOG_DEFINITIONS.length,
      done: isImmediatelyDone,
    };
  } catch (error) {
    const errorCode = error instanceof SyncEngineError ? error.code : "PLAN_UNEXPECTED_ERROR";
    await failPlannedRun(db, runId, new Date(nowFn()).toISOString(), errorCode);
    throw error;
  }
}

export async function stepManualSync(
  db: D1Database,
  gateway: ThaiPhcSyncGateway,
  env: WorkerEnv,
  operatorEmail: string,
  runId: string,
  nowFn: () => number = Date.now,
): Promise<SyncStepResponse> {
  const credentials = resolveRequiredSecrets(env);

  const runRow = await db
    .prepare("SELECT * FROM sync_runs WHERE run_id = ?")
    .bind(runId)
    .first<SyncRunDbRow>();

  if (!runRow) {
    throw new SyncEngineError(404, "SYNC_RUN_NOT_FOUND", `Sync run "${runId}" was not found.`);
  }

  if (runRow.status !== "RUNNING") {
    throw new SyncEngineError(
      409,
      "SYNC_RUN_NOT_RUNNING",
      `Sync run "${runId}" is in status "${runRow.status}" and cannot execute a step.`,
    );
  }

  const sessionRow = await db
    .prepare(
      `SELECT run_id, encrypted_payload, iv_b64, access_token_expires_at_utc
       FROM sync_sessions WHERE run_id = ?`,
    )
    .bind(runId)
    .first<SyncSessionDbRow>();

  if (!sessionRow) {
    throw new SyncEngineError(
      409,
      "SYNC_SESSION_MISSING",
      `Encrypted upstream session for run "${runId}" is missing or expired.`,
    );
  }

  let tokens = await decryptSyncSessionTokens(
    {
      encryptedPayload: sessionRow.encrypted_payload,
      ivB64: sessionRow.iv_b64,
    },
    credentials.sessionEncKey,
  );
  let accessTokenExpiresAtMs = Date.parse(sessionRow.access_token_expires_at_utc);
  let tokenRefreshed = false;
  let activeRefreshPromise: Promise<string> | null = null;

  async function refreshOrRelogin(): Promise<string> {
    if (activeRefreshPromise) {
      return activeRefreshPromise;
    }

    activeRefreshPromise = (async () => {
      let nextAccessToken: string;
      let nextRefreshToken: string;
      let expiresInSeconds: number;

      const refreshRes = await gateway.refreshToken(tokens.refreshToken, credentials.clientId);
      const refreshed = refreshRes.ok ? extractTokenResponse(refreshRes.json) : null;
      if (refreshRes.ok && refreshed) {
        nextAccessToken = refreshed.accessToken;
        nextRefreshToken = refreshed.refreshToken ?? tokens.refreshToken;
        expiresInSeconds = refreshed.expiresInSeconds;
      } else {
        // Fallback to JSON login if refresh token rejected (e.g. 401)
        const loginRes = await gateway.loginJson(
          credentials.username,
          credentials.password,
          credentials.clientId,
        );
        const loggedIn = loginRes.ok ? extractTokenResponse(loginRes.json) : null;
        if (!loginRes.ok || !loggedIn) {
          throw new SyncEngineError(
            502,
            "UPSTREAM_TOKEN_REFRESH_FAILED",
            "Failed to refresh ThaiPHC access token and login fallback failed.",
          );
        }
        nextAccessToken = loggedIn.accessToken;
        nextRefreshToken = loggedIn.refreshToken ?? tokens.refreshToken;
        expiresInSeconds = loggedIn.expiresInSeconds;
      }

      const nowMs = nowFn();
      const nowIso = new Date(nowMs).toISOString();
      const nextExpiresAtMs = nowMs + expiresInSeconds * 1000;
      const nextExpiresAtIso = new Date(nextExpiresAtMs).toISOString();

      tokens = { accessToken: nextAccessToken, refreshToken: nextRefreshToken };
      accessTokenExpiresAtMs = nextExpiresAtMs;
      tokenRefreshed = true;

      const encrypted = await encryptSyncSessionTokens(tokens, credentials.sessionEncKey);
      await db
        .prepare(
          `UPDATE sync_sessions
           SET encrypted_payload = ?, iv_b64 = ?, access_token_expires_at_utc = ?, updated_at_utc = ?
           WHERE run_id = ?`,
        )
        .bind(encrypted.encryptedPayload, encrypted.ivB64, nextExpiresAtIso, nowIso, runId)
        .run();

      return tokens.accessToken;
    })();

    try {
      return await activeRefreshPromise;
    } finally {
      activeRefreshPromise = null;
    }
  }

  // Proactive refresh when within 90s of the 10-minute access token TTL
  if (
    Number.isNaN(accessTokenExpiresAtMs) ||
    accessTokenExpiresAtMs - nowFn() <= TOKEN_REFRESH_BUFFER_MS
  ) {
    await refreshOrRelogin();
  }

  // Query pending count and next 20 items
  const pendingCountRow = await db
    .prepare("SELECT COUNT(*) AS cnt FROM sync_queue WHERE run_id = ? AND status = 'PENDING'")
    .bind(runId)
    .first<{ cnt: number }>();
  const pendingBefore = pendingCountRow?.cnt ?? 0;

  const queueResult = await db
    .prepare(
      `SELECT osm_id, assignment_updated_at
       FROM sync_queue
       WHERE run_id = ? AND status = 'PENDING'
       ORDER BY osm_id ASC
       LIMIT ?`,
    )
    .bind(runId, SYNC_STEP_BATCH_SIZE)
    .all<QueueItemRow>();

  const batchItems = queueResult.results;

  interface ProcessedQueueResult {
    osmId: string;
    ok: boolean;
    profile?: NormalizedVolunteerProfile;
    errorCode?: string;
  }

  const processedResults = await runWithConcurrency(
    batchItems,
    SYNC_UPSTREAM_CONCURRENCY,
    async (item): Promise<ProcessedQueueResult> => {
      let currentToken = tokens.accessToken;
      let res = await gateway.fetchVolunteerProfile(currentToken, item.osm_id);

      if (!res.ok && res.httpStatus === 401) {
        currentToken =
          tokens.accessToken !== currentToken ? tokens.accessToken : await refreshOrRelogin();
        res = await gateway.fetchVolunteerProfile(currentToken, item.osm_id);
      }

      if (!res.ok) {
        return {
          osmId: item.osm_id,
          ok: false,
          errorCode: res.errorCode ?? "UPSTREAM_FETCH_FAILED",
        };
      }

      const normalized = normalizeVolunteerProfile(
        res.json,
        item.osm_id,
        item.assignment_updated_at,
      );
      if (!normalized.ok) {
        return {
          osmId: item.osm_id,
          ok: false,
          errorCode: normalized.errorCode,
        };
      }

      return {
        osmId: item.osm_id,
        ok: true,
        profile: normalized.profile,
      };
    },
  );

  // Build ONE atomic env.DB.batch() transaction for all volunteer, child, queue, run, and audit updates
  const commitNowIso = new Date(nowFn()).toISOString();
  const batchStmts: D1PreparedStatement[] = [];
  let batchSucceeded = 0;
  let batchFailed = 0;
  const mergedUnexpectedFields = new Set<string>(
    parseJsonStringArray(runRow.unexpected_fields_json),
  );

  for (const result of processedResults) {
    if (result.ok && result.profile) {
      batchSucceeded += 1;
      for (const field of result.profile.unexpectedFields) {
        mergedUnexpectedFields.add(field);
      }
      batchStmts.push(
        ...buildProfilePersistenceStatements(db, result.profile, runId, commitNowIso),
      );
      batchStmts.push(
        db
          .prepare(
            `UPDATE sync_queue
             SET status = 'DONE', attempts = attempts + 1, last_error_code = NULL, processed_at_utc = ?
             WHERE run_id = ? AND osm_id = ?`,
          )
          .bind(commitNowIso, runId, result.osmId),
      );
    } else {
      batchFailed += 1;
      batchStmts.push(
        db
          .prepare(
            `UPDATE sync_queue
             SET status = 'FAILED', attempts = attempts + 1, last_error_code = ?, processed_at_utc = ?
             WHERE run_id = ? AND osm_id = ?`,
          )
          .bind(result.errorCode ?? "UNKNOWN_ERROR", commitNowIso, runId, result.osmId),
      );
    }
  }

  const batchProcessed = batchItems.length;
  const remainingPending = Math.max(0, pendingBefore - batchProcessed);
  const done = remainingPending === 0;
  const nextProcessedCount = runRow.processed_count + batchProcessed;
  const nextSucceededCount = runRow.succeeded_count + batchSucceeded;
  const nextFailedCount = runRow.failed_count + batchFailed;
  const sortedUnexpectedFields = Array.from(mergedUnexpectedFields).sort();

  batchStmts.push(
    db
      .prepare(
        `UPDATE sync_runs
         SET processed_count = ?,
             succeeded_count = ?,
             failed_count = ?,
             unexpected_fields_json = ?,
             status = ?,
             heartbeat_at_utc = ?,
             finished_at_utc = ?
         WHERE run_id = ?`,
      )
      .bind(
        nextProcessedCount,
        nextSucceededCount,
        nextFailedCount,
        JSON.stringify(sortedUnexpectedFields),
        done ? "COMPLETED" : "RUNNING",
        commitNowIso,
        done ? commitNowIso : null,
        runId,
      ),
  );

  if (done) {
    batchStmts.push(db.prepare("DELETE FROM sync_sessions WHERE run_id = ?").bind(runId));
    batchStmts.push(
      db
        .prepare(
          `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
           VALUES (?, 'SYNC_COMPLETE', ?, ?, ?)`,
        )
        .bind(
          operatorEmail,
          runId,
          JSON.stringify({
            syncMode: runRow.sync_mode,
            totalQueued: runRow.total_queued,
            processedCount: nextProcessedCount,
            succeededCount: nextSucceededCount,
            failedCount: nextFailedCount,
            missingInSourceCount: runRow.missing_in_source_count,
            unexpectedFieldCount: sortedUnexpectedFields.length,
          }),
          commitNowIso,
        ),
    );
  }

  try {
    await db.batch(batchStmts);
  } catch {
    throw new SyncEngineError(
      500,
      "SYNC_BATCH_COMMIT_FAILED",
      "Failed to commit sync batch atomically; all changes were rolled back.",
    );
  }

  const updatedRow = await db
    .prepare("SELECT * FROM sync_runs WHERE run_id = ?")
    .bind(runId)
    .first<SyncRunDbRow>();

  if (!updatedRow) {
    throw new SyncEngineError(
      500,
      "SYNC_RUN_READBACK_FAILED",
      "Updated sync run could not be loaded.",
    );
  }

  return {
    run: toSyncRunSummary(updatedRow),
    batchProcessed,
    batchSucceeded,
    batchFailed,
    remainingPending,
    done,
    tokenRefreshed,
  };
}
