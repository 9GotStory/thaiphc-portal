import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { buildQualityDefectSyncStatements } from "../quality/defect-store.ts";
import { evaluateVolunteerQuality } from "../quality/quality-rules.ts";
import {
  normalizeGenericLookups,
  normalizeHealthServiceLookups,
  normalizeSubdistrictLookups,
  normalizeVillageLookups,
  toBasicRecord,
  type NormalizedAssignmentItem,
  type NormalizedVolunteerProfile,
} from "./profile-normalizer.ts";
import type { LookupCatalogDefinition } from "./thaiphc-sync-gateway.ts";

// Keep well under Cloudflare D1's 100-bound-parameter-per-statement ceiling.
const QUEUE_INSERT_CHUNK_SIZE = 20; // 20 x 3 = 60 params
const RETIREMENT_INSERT_CHUNK_SIZE = 20; // 20 x 4 = 80 params
const IN_CLAUSE_CHUNK_SIZE = 80; // <= 81 params

export function buildLookupUpsertStatements(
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

  const rows = normalizeGenericLookups(payload);
  const stmts: D1PreparedStatement[] = [];
  // Replace lookup_banks atomically when non-empty so legacy 3-digit code rows are purged in favor of UUID keys
  if (def.key === "banks" && rows.length > 0) {
    stmts.push(db.prepare("DELETE FROM lookup_banks"));
  }
  for (const row of rows) {
    stmts.push(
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
  return stmts;
}

export function buildMarkMissingInSourceStatements(
  db: D1Database,
  osmIds: readonly string[],
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < osmIds.length; i += IN_CLAUSE_CHUNK_SIZE) {
    const chunk = osmIds.slice(i, i + IN_CLAUSE_CHUNK_SIZE);
    const placeholders = chunk.map(() => "?").join(", ");
    stmts.push(
      db
        .prepare(
          `UPDATE osm_profiles
           SET presence_status = 'MISSING_IN_SOURCE'
           WHERE osm_id IN (${placeholders})`,
        )
        .bind(...chunk),
    );
  }
  return stmts;
}

/** Opens a retirement for volunteers who have none open. An overlapping run may have opened it already. */
export function buildOpenRetirementStatements(
  db: D1Database,
  runId: string,
  detectedAtUtc: string,
  retired: readonly NormalizedAssignmentItem[],
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < retired.length; i += RETIREMENT_INSERT_CHUNK_SIZE) {
    const chunk = retired.slice(i, i + RETIREMENT_INSERT_CHUNK_SIZE);
    const placeholders = chunk.map(() => "(?, ?, ?, ?)").join(", ");
    stmts.push(
      db
        .prepare(
          `INSERT INTO volunteer_retirements (
             osm_id, detected_run_id, detected_at_utc, source_updated_at
           ) VALUES ${placeholders}
           ON CONFLICT DO NOTHING`,
        )
        .bind(...chunk.flatMap((item) => [item.osmId, runId, detectedAtUtc, item.updatedAt])),
    );
  }
  return stmts;
}

export function buildTouchRetirementStatement(
  db: D1Database,
  item: NormalizedAssignmentItem,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE volunteer_retirements
       SET source_updated_at = ?
       WHERE osm_id = ? AND ended_at_utc IS NULL`,
    )
    .bind(item.updatedAt, item.osmId);
}

/** For volunteers whom ThaiPHC lists as active again. */
export function buildEndRetirementStatements(
  db: D1Database,
  endedAtUtc: string,
  osmIds: readonly string[],
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < osmIds.length; i += IN_CLAUSE_CHUNK_SIZE) {
    const chunk = osmIds.slice(i, i + IN_CLAUSE_CHUNK_SIZE);
    const placeholders = chunk.map(() => "?").join(", ");
    stmts.push(
      db
        .prepare(
          `UPDATE volunteer_retirements
           SET ended_at_utc = ?
           WHERE ended_at_utc IS NULL AND osm_id IN (${placeholders})`,
        )
        .bind(endedAtUtc, ...chunk),
    );
  }
  return stmts;
}

export function buildTouchLastSeenStatements(
  db: D1Database,
  runId: string,
  osmIds: readonly string[],
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < osmIds.length; i += IN_CLAUSE_CHUNK_SIZE) {
    const chunk = osmIds.slice(i, i + IN_CLAUSE_CHUNK_SIZE);
    const placeholders = chunk.map(() => "?").join(", ");
    stmts.push(
      db
        .prepare(
          `UPDATE osm_profiles
           SET last_seen_run_id = ?
           WHERE osm_id IN (${placeholders})`,
        )
        .bind(runId, ...chunk),
    );
  }
  return stmts;
}

export function buildQueueInsertStatements(
  db: D1Database,
  runId: string,
  items: readonly NormalizedAssignmentItem[],
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < items.length; i += QUEUE_INSERT_CHUNK_SIZE) {
    const chunk = items.slice(i, i + QUEUE_INSERT_CHUNK_SIZE);
    const placeholders = chunk.map(() => "(?, ?, ?, 'PENDING', 0)").join(", ");
    const params: unknown[] = [];
    for (const item of chunk) {
      params.push(runId, item.osmId, item.updatedAt);
    }
    stmts.push(
      db
        .prepare(
          `INSERT INTO sync_queue (run_id, osm_id, assignment_updated_at, status, attempts)
           VALUES ${placeholders}`,
        )
        .bind(...params),
    );
  }
  return stmts;
}

/** Stores the full profile of an active volunteer and checks its Quality Rules. */
export function buildProfilePersistenceStatements(
  db: D1Database,
  profile: NormalizedVolunteerProfile,
  runId: string,
  syncedAtUtc: string,
  referenceNowMs: number = Date.parse(syncedAtUtc),
): D1PreparedStatement[] {
  const defects = evaluateVolunteerQuality(profile, referenceNowMs);
  return [
    ...buildProfileStatements(db, profile, { isBasicRecord: false }, runId, syncedAtUtc),
    ...buildQualityDefectSyncStatements(db, profile.osmId, defects, syncedAtUtc),
  ];
}

/** Stores a retired volunteer whom the portal did not know as a Basic Record, without Quality Rules. */
export function buildBasicRecordStatements(
  db: D1Database,
  profile: NormalizedVolunteerProfile,
  runId: string,
  syncedAtUtc: string,
): D1PreparedStatement[] {
  const basicRecord = toBasicRecord(profile);
  return buildProfileStatements(db, basicRecord, { isBasicRecord: true }, runId, syncedAtUtc);
}

function buildProfileStatements(
  db: D1Database,
  profile: NormalizedVolunteerProfile,
  { isBasicRecord }: { isBasicRecord: boolean },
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
           last_seen_run_id, detail_synced_at_utc, unexpected_fields_json, is_basic_record
         ) VALUES (
           ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
           ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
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
           presence_status = excluded.presence_status,
           last_seen_run_id = excluded.last_seen_run_id,
           detail_synced_at_utc = excluded.detail_synced_at_utc,
           unexpected_fields_json = excluded.unexpected_fields_json,
           is_basic_record = excluded.is_basic_record`,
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
        // A Basic Record is Retired, which osm_profiles stores as MISSING_IN_SOURCE.
        isBasicRecord ? "MISSING_IN_SOURCE" : "ACTIVE",
        runId,
        syncedAtUtc,
        JSON.stringify(profile.unexpectedFields),
        isBasicRecord ? 1 : 0,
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
