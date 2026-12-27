import type { D1Database } from "@cloudflare/workers-types";
import {
  getQualityDefectReasonLabelTh,
  getQualityRuleDefinition,
  isValidTrackingFollowUpStatus,
  SONG_GEOGRAPHIC_SCOPE,
  SONG_SUBDISTRICTS,
  UNASSIGNED_HEALTH_SERVICE_CODE,
  UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
  type FullAuditExportChild,
  type FullAuditExportDefect,
  type FullAuditExportFamilyMember,
  type FullAuditExportResponse,
  type FullAuditExportRow,
  type PresenceStatus,
  type QualityRuleCode,
  type QualityRuleSection,
  type QualitySeverity,
  type SafeHandoffExportDefect,
  type SafeHandoffExportResponse,
  type SafeHandoffExportRow,
  type TrackingFollowUpStatus,
  type VolunteerClubPositionDetail,
  type VolunteerElearningCourseDetail,
  type VolunteerExportMode,
  type VolunteerExportResponse,
  type VolunteerLatestNotePreview,
  type VolunteerOfficialPositionDetail,
  type VolunteerSeverityFilter,
  type VolunteerSpecialSkillDetail,
  type VolunteerTrainingDetail,
} from "../../shared/contracts.ts";
import { assertActionAllowed, recordLimitedAction } from "../audit/action-limits.ts";
import { writeAuditLog } from "../audit/audit-log.ts";
import { maskThaiCitizenId } from "../privacy/pii-mask.ts";
import {
  EFFECTIVE_HEALTH_SERVICE_EXPR,
  normalizeVillageNoKey,
  OPEN_DEFECT_COUNTS_JOIN,
} from "../quality/profile-sql.ts";
import { recordCitizenIdSearch } from "./citizen-id-search.ts";
import {
  buildVolunteerWhereClause,
  toAppliedFiltersSummary,
  validateVolunteerFilterQuery,
  VOLUNTEER_AUDIT_ORDER_BY_SQL,
  VolunteerQueryError,
  type RawVolunteerFilterQueryParams,
} from "./volunteer-filters.ts";
import {
  normalizeAllowanceStatus,
  resolveVolunteerFullName,
  trimOrNull,
} from "./volunteer-helpers.ts";

export interface RawVolunteerExportQueryParams extends RawVolunteerFilterQueryParams {
  mode?: string | null;
}

interface SafeProfileRow {
  osm_id: string;
  osm_code: string | null;
  citizen_id: string | null;
  prefix_id: string | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  subdistrict_id: string | null;
  village_no: string | null;
  village_name: string | null;
  village_code: string | null;
  effective_health_service_id: string;
  presence_status: PresenceStatus;
  open_critical: number;
  open_warning: number;
}

interface FullProfileRow extends SafeProfileRow {
  phone: string | null;
  email: string | null;
  gender: string | null;
  osm_year: string | null;
  osm_registered_date: string | null;
  birth_date: string | null;
  marital_status: string | null;
  number_of_children: number | null;
  occupation_id: string | null;
  education_id: string | null;
  blood_type: string | null;
  bank_id: string | null;
  bank_account_number: string | null;
  volunteer_status: string | null;
  is_smartphone_owner: number | null;
  address_number: string | null;
  alley: string | null;
  street: string | null;
  province_id: string | null;
  district_id: string | null;
  postal_code: string | null;
  is_active: number | null;
  approval_status: string | null;
  osm_status: string | null;
  osm_showbbody: string | null;
  new_registration_allowance_status: string | null;
  approval_date: string | null;
  detail_synced_at_utc: string | null;
}

interface ExportDefectDbRow {
  osm_id: string;
  rule_code: QualityRuleCode;
  severity: QualitySeverity;
  section: QualityRuleSection;
  field_name: string;
  defect_reason: string;
  first_detected_at_utc: string;
  last_detected_at_utc: string;
}

interface ExportLatestNoteDbRow {
  id: number;
  osm_id: string;
  follow_up_status: string;
  note_text: string;
  author_email: string;
  updated_at_utc: string;
}

interface ExportFamilyDbRow {
  osm_id: string;
  citizen_id: string | null;
  prefix_id: string | null;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  gender: string | null;
  birth_date: string | null;
  occupation_id: string | null;
  education_id: string | null;
  blood_type: string | null;
  is_same_address: number | null;
  address_number: string | null;
  alley: string | null;
  street: string | null;
  village_no: string | null;
  village_name: string | null;
  province_id: string | null;
  district_id: string | null;
  subdistrict_id: string | null;
  postal_code: string | null;
}

interface ExportChildDbRow extends ExportFamilyDbRow {
  order_of_children: number;
}

interface ExportOfficialPositionDbRow {
  id: number;
  osm_id: string;
  position_id: string | null;
  custom_title: string | null;
  record_id: string | null;
  name_th: string | null;
  legacy_code: string | null;
}

interface ExportSpecialSkillDbRow {
  id: number;
  osm_id: string;
  skill_id: string | null;
  custom_skill: string | null;
}

interface ExportClubPositionDbRow {
  id: number;
  osm_id: string;
  club_position_id: string | null;
  appointed_level: string | null;
  term_start_year: string | null;
  term_end_year: string | null;
  appointed_date: string | null;
  image_path: string | null;
  certificate_path: string | null;
}

interface ExportTrainingDbRow {
  id: number;
  osm_id: string;
  record_id: string | null;
  course_id: string | null;
  course_name_th: string | null;
  legacy_code: string | null;
  trained_year: string | null;
  topic: string | null;
  channel: string | null;
  elearning_course_key: string | null;
}

interface ExportElearningDbRow {
  osm_id: string;
  course_key: string;
  label: string | null;
  note: string | null;
  selectable_until: string | null;
  curriculum_id: string | null;
  completed: number | null;
  completed_at: string | null;
  completed_lessons: number | null;
  total_lessons: number | null;
}

interface LookupCodeNameRow {
  code: string;
  name_th: string;
}

interface LookupSubdistrictRow {
  code: string;
  name_th: string;
  district_code: string | null;
  district_name_th: string | null;
  province_code: string | null;
  province_name_th: string | null;
}

interface LookupVillageRow {
  code: string;
  village_code_8digit: string | null;
  name_th: string;
  village_no: string | null;
  subdistrict_code: string | null;
}

interface FullLookupMaps {
  subdistricts: Map<string, string>;
  districts: Map<string, string>;
  provinces: Map<string, string>;
  villagesByCode: Map<string, LookupVillageRow>;
  villagesBySubdistrictNo: Map<string, LookupVillageRow>;
  healthServices: Map<string, string>;
  prefixes: Map<string, string>;
  occupations: Map<string, string>;
  educationLevels: Map<string, string>;
  banks: Map<string, string>;
  officialPositions: Map<string, string>;
  specialSkills: Map<string, string>;
  clubPositions: Map<string, string>;
  trainingCourses: Map<string, string>;
}

function validateExportMode(rawMode: string | null | undefined): VolunteerExportMode {
  const trimmed = trimOrNull(rawMode);
  if (trimmed !== "safe" && trimmed !== "full") {
    throw new VolunteerQueryError(
      400,
      "INVALID_EXPORT_MODE",
      'Export mode is required and must be either "safe" or "full".',
    );
  }
  return trimmed;
}

function toBooleanOrNull(value: number | null): boolean | null {
  if (value === null || value === undefined) {
    return null;
  }
  return value !== 0;
}

function lookupLabel(map: ReadonlyMap<string, string>, code: string | null): string | null {
  const trimmed = trimOrNull(code);
  if (!trimmed) {
    return null;
  }
  return map.get(trimmed) ?? null;
}

function resolveProvinceName(
  provinceId: string | null,
  provinceMap: ReadonlyMap<string, string>,
): string | null {
  const code = trimOrNull(provinceId);
  if (!code) {
    return null;
  }
  return (
    provinceMap.get(code) ??
    (code === SONG_GEOGRAPHIC_SCOPE.provinceCode ? SONG_GEOGRAPHIC_SCOPE.provinceNameTh : null)
  );
}

function resolveDistrictName(
  districtId: string | null,
  districtMap: ReadonlyMap<string, string>,
): string | null {
  const code = trimOrNull(districtId);
  if (!code) {
    return null;
  }
  return (
    districtMap.get(code) ??
    (code === SONG_GEOGRAPHIC_SCOPE.districtCode ? SONG_GEOGRAPHIC_SCOPE.districtNameTh : null)
  );
}

function buildLatestNotesMap(
  noteRows: readonly ExportLatestNoteDbRow[],
): Map<string, VolunteerLatestNotePreview> {
  const latestNoteByOsmId = new Map<string, VolunteerLatestNotePreview>();
  for (const note of noteRows) {
    if (!latestNoteByOsmId.has(note.osm_id)) {
      const followUpStatus: TrackingFollowUpStatus = isValidTrackingFollowUpStatus(
        note.follow_up_status,
      )
        ? note.follow_up_status
        : "NOT_STARTED";
      latestNoteByOsmId.set(note.osm_id, {
        id: note.id,
        followUpStatus,
        noteText: note.note_text,
        authorEmail: note.author_email,
        updatedAtUtc: note.updated_at_utc,
      });
    }
  }
  return latestNoteByOsmId;
}

function buildVillageMaps(villageRows: readonly LookupVillageRow[]): {
  villagesByCode: Map<string, LookupVillageRow>;
  villagesBySubdistrictNo: Map<string, LookupVillageRow>;
} {
  const villagesByCode = new Map<string, LookupVillageRow>();
  const villagesBySubdistrictNo = new Map<string, LookupVillageRow>();
  for (const v of villageRows) {
    villagesByCode.set(v.code.trim(), v);
    if (v.village_code_8digit) {
      villagesByCode.set(v.village_code_8digit.trim(), v);
    }
    const subCode = trimOrNull(v.subdistrict_code);
    const vKey = normalizeVillageNoKey(v.village_no);
    if (subCode && vKey) {
      villagesBySubdistrictNo.set(`${subCode}:${vKey}`, v);
    }
  }
  return { villagesByCode, villagesBySubdistrictNo };
}

function mapFullFamilyMember(
  row: ExportFamilyDbRow,
  lookups: FullLookupMaps,
): FullAuditExportFamilyMember {
  const subdistrictCode = trimOrNull(row.subdistrict_id);
  const vKey = normalizeVillageNoKey(row.village_no);
  const villageLookup =
    subdistrictCode && vKey
      ? lookups.villagesBySubdistrictNo.get(`${subdistrictCode}:${vKey}`)
      : undefined;

  return {
    citizenId: row.citizen_id,
    prefixId: row.prefix_id,
    prefixNameTh: lookupLabel(lookups.prefixes, row.prefix_id),
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone,
    gender: row.gender,
    birthDate: row.birth_date,
    occupationId: row.occupation_id,
    occupationNameTh: lookupLabel(lookups.occupations, row.occupation_id),
    educationId: row.education_id,
    educationNameTh: lookupLabel(lookups.educationLevels, row.education_id),
    bloodType: row.blood_type,
    isSameAddress: toBooleanOrNull(row.is_same_address),
    addressNumber: row.address_number,
    alley: row.alley,
    street: row.street,
    villageNo: row.village_no,
    villageName: row.village_name,
    villageNameTh: villageLookup?.name_th ?? trimOrNull(row.village_name),
    provinceId: row.province_id,
    provinceNameTh: resolveProvinceName(row.province_id, lookups.provinces),
    districtId: row.district_id,
    districtNameTh: resolveDistrictName(row.district_id, lookups.districts),
    subdistrictId: row.subdistrict_id,
    subdistrictNameTh: lookupLabel(lookups.subdistricts, row.subdistrict_id),
    postalCode: row.postal_code,
  };
}

export function formatMissingFieldsSummaryTh(
  defects: ReadonlyArray<{ severity: QualitySeverity; labelTh: string; defectReasonTh: string }>,
): string {
  if (defects.length === 0) {
    return "";
  }
  return defects
    .map((d, index) => `${index + 1}. [${d.severity}] ${d.labelTh} — ${d.defectReasonTh}`)
    .join("\n");
}

interface GeoAndHealthLookups {
  subdistricts: ReadonlyMap<string, string>;
  villagesByCode: ReadonlyMap<string, LookupVillageRow>;
  villagesBySubdistrictNo: ReadonlyMap<string, LookupVillageRow>;
  healthServices: ReadonlyMap<string, string>;
}

function resolveProfileSummaryMetadata(row: SafeProfileRow, lookups: GeoAndHealthLookups) {
  const subdistrictCode = row.subdistrict_id;
  const subdistrictNameTh = subdistrictCode
    ? (lookups.subdistricts.get(subdistrictCode) ?? subdistrictCode)
    : null;
  const vKey = normalizeVillageNoKey(row.village_no);
  const villageLookup =
    (row.village_code ? lookups.villagesByCode.get(row.village_code) : undefined) ??
    (subdistrictCode && vKey
      ? lookups.villagesBySubdistrictNo.get(`${subdistrictCode}:${vKey}`)
      : undefined);
  const villageNameTh = villageLookup?.name_th ?? row.village_name ?? null;
  const isHealthServiceUnassigned =
    row.effective_health_service_id === UNASSIGNED_HEALTH_SERVICE_CODE;
  const healthServiceNameTh = isHealthServiceUnassigned
    ? UNASSIGNED_HEALTH_SERVICE_LABEL_TH
    : (lookups.healthServices.get(row.effective_health_service_id) ??
      row.effective_health_service_id);
  const severity: VolunteerSeverityFilter =
    row.open_critical > 0 ? "CRITICAL" : row.open_warning > 0 ? "WARNING" : "CLEAN";

  return {
    subdistrictCode,
    subdistrictNameTh,
    villageNameTh,
    isHealthServiceUnassigned,
    healthServiceNameTh,
    severity,
  };
}

export async function exportVolunteers(
  db: D1Database,
  rawQuery: RawVolunteerExportQueryParams,
  actorEmail: string,
  nowFn: () => number = Date.now,
): Promise<VolunteerExportResponse> {
  const mode = validateExportMode(rawQuery.mode);
  const query = validateVolunteerFilterQuery(rawQuery);
  const exportedAtMs = nowFn();
  if (mode === "full") {
    // Refuse early, before reading the profiles or recording a search that will show nothing.
    await assertActionAllowed(db, actorEmail, "EXPORT_FULL", exportedAtMs);
  }
  await recordCitizenIdSearch(db, query, actorEmail, exportedAtMs);
  const { whereSql, params } = buildVolunteerWhereClause(query);
  const appliedFilters = toAppliedFiltersSummary(query);
  const exportedAtUtc = new Date(exportedAtMs).toISOString();

  // Only include OPEN_DEFECT_COUNTS_JOIN inside the child-table subquery when filtering by severity,
  // avoiding redundant full-table quality_defects scans across child queries on D1 Free Plan.
  const matchingOsmIdsSubquery =
    query.severity !== null
      ? `SELECT p.osm_id FROM osm_profiles p ${OPEN_DEFECT_COUNTS_JOIN} ${whereSql}`
      : `SELECT p.osm_id FROM osm_profiles p ${whereSql}`;

  if (mode === "safe") {
    // Strictly safe columns only: never SELECT bank_account_number, bank_id, osm_spouses, or osm_children
    const batch = await db.batch([
      db
        .prepare(
          `SELECT
             p.osm_id,
             p.osm_code,
             p.citizen_id,
             p.prefix_id,
             p.first_name,
             p.last_name,
             p.full_name,
             NULLIF(TRIM(p.subdistrict_id), '') AS subdistrict_id,
             NULLIF(TRIM(p.village_no), '') AS village_no,
             NULLIF(TRIM(p.village_name), '') AS village_name,
             NULLIF(TRIM(p.village_code), '') AS village_code,
             ${EFFECTIVE_HEALTH_SERVICE_EXPR} AS effective_health_service_id,
             p.presence_status,
             COALESCE(d.open_critical, 0) AS open_critical,
             COALESCE(d.open_warning, 0) AS open_warning
           FROM osm_profiles p
           ${OPEN_DEFECT_COUNTS_JOIN}
           ${whereSql}
           ${VOLUNTEER_AUDIT_ORDER_BY_SQL}`,
        )
        .bind(...params),
      db
        .prepare(
          `SELECT qd.osm_id, qd.rule_code, qd.severity, qd.section, qd.field_name, qd.defect_reason,
                  qd.first_detected_at_utc, qd.last_detected_at_utc
           FROM quality_defects qd
           WHERE qd.status = 'OPEN'
             AND qd.osm_id IN (${matchingOsmIdsSubquery})
           ORDER BY
             CASE WHEN qd.severity = 'CRITICAL' THEN 0 ELSE 1 END ASC,
             qd.rule_code ASC`,
        )
        .bind(...params),
      db
        .prepare(
          `SELECT tn.id, tn.osm_id, tn.follow_up_status, tn.note_text, tn.author_email, tn.updated_at_utc
           FROM tracking_notes tn
           WHERE tn.osm_id IN (${matchingOsmIdsSubquery})
           ORDER BY tn.updated_at_utc DESC, tn.id DESC`,
        )
        .bind(...params),
      db.prepare("SELECT code, name_th FROM lookup_subdistricts"),
      db.prepare(
        "SELECT code, village_code_8digit, name_th, village_no, subdistrict_code FROM lookup_villages",
      ),
      db.prepare("SELECT code, name_th FROM lookup_health_services"),
      db.prepare("SELECT code, name_th FROM lookup_prefixes"),
    ]);

    const profileRows = (batch[0]?.results ?? []) as unknown as SafeProfileRow[];
    const defectRows = (batch[1]?.results ?? []) as unknown as ExportDefectDbRow[];
    const noteRows = (batch[2]?.results ?? []) as unknown as ExportLatestNoteDbRow[];
    const subdistrictRows = (batch[3]?.results ?? []) as unknown as LookupCodeNameRow[];
    const villageRows = (batch[4]?.results ?? []) as unknown as LookupVillageRow[];
    const healthServiceRows = (batch[5]?.results ?? []) as unknown as LookupCodeNameRow[];
    const prefixRows = (batch[6]?.results ?? []) as unknown as LookupCodeNameRow[];

    const subdistrictMap = new Map<string, string>(
      SONG_SUBDISTRICTS.map((s) => [s.code, s.nameTh]),
    );
    for (const row of subdistrictRows) {
      subdistrictMap.set(row.code.trim(), row.name_th);
    }

    const { villagesByCode, villagesBySubdistrictNo } = buildVillageMaps(villageRows);
    const healthServiceMap = new Map<string, string>(
      healthServiceRows.map((r) => [r.code.trim(), r.name_th]),
    );
    const prefixMap = new Map<string, string>(prefixRows.map((r) => [r.code.trim(), r.name_th]));

    const defectsByOsmId = new Map<string, SafeHandoffExportDefect[]>();
    for (const row of defectRows) {
      const def = getQualityRuleDefinition(row.rule_code);
      const list = defectsByOsmId.get(row.osm_id) ?? [];
      list.push({
        ruleCode: def.ruleCode,
        severity: def.severity,
        labelTh: def.labelTh,
        defectReason: row.defect_reason,
        defectReasonTh: getQualityDefectReasonLabelTh(row.defect_reason),
      });
      defectsByOsmId.set(row.osm_id, list);
    }

    const latestNoteByOsmId = buildLatestNotesMap(noteRows);

    const geoLookups: GeoAndHealthLookups = {
      subdistricts: subdistrictMap,
      villagesByCode,
      villagesBySubdistrictNo,
      healthServices: healthServiceMap,
    };

    const items: SafeHandoffExportRow[] = profileRows.map((row) => {
      const resolved = resolveProfileSummaryMetadata(row, geoLookups);
      const openDefects = defectsByOsmId.get(row.osm_id) ?? [];

      return {
        osmId: row.osm_id,
        osmCode: row.osm_code,
        fullName: resolveVolunteerFullName(row, prefixMap),
        citizenIdMasked: maskThaiCitizenId(row.citizen_id),
        subdistrictCode: resolved.subdistrictCode,
        subdistrictNameTh: resolved.subdistrictNameTh,
        villageNo: row.village_no,
        villageCode: row.village_code,
        villageNameTh: resolved.villageNameTh,
        healthServiceCode: row.effective_health_service_id,
        healthServiceNameTh: resolved.healthServiceNameTh,
        isHealthServiceUnassigned: resolved.isHealthServiceUnassigned,
        presenceStatus: row.presence_status,
        severity: resolved.severity,
        openCriticalCount: row.open_critical,
        openWarningCount: row.open_warning,
        openDefects,
        missingFieldsSummaryTh: formatMissingFieldsSummaryTh(openDefects),
        latestNote: latestNoteByOsmId.get(row.osm_id) ?? null,
      };
    });

    await writeAuditLog(db, {
      actorEmail,
      actionType: "EXPORT_SAFE",
      targetId: "volunteers:safe",
      metadata: {
        mode: "safe",
        rowCount: items.length,
        appliedFilters,
      },
      createdAtUtc: exportedAtUtc,
    });

    const response: SafeHandoffExportResponse = {
      mode: "safe",
      exportedAtUtc,
      total: items.length,
      appliedFilters,
      items,
    };
    return response;
  }

  // mode === "full": Batch 1 (1 D1 subrequest) fetches all filtered core profiles + 7 child tables + defects + notes
  const dataBatch = await db.batch([
    db
      .prepare(
        `SELECT
           p.osm_id,
           p.osm_code,
           p.citizen_id,
           p.prefix_id,
           p.first_name,
           p.last_name,
           p.full_name,
           p.phone,
           p.email,
           p.gender,
           p.osm_year,
           p.osm_registered_date,
           p.birth_date,
           p.marital_status,
           p.number_of_children,
           p.occupation_id,
           p.education_id,
           p.blood_type,
           p.bank_id,
           p.bank_account_number,
           p.volunteer_status,
           p.is_smartphone_owner,
           p.address_number,
           p.alley,
           p.street,
           NULLIF(TRIM(p.village_no), '') AS village_no,
           NULLIF(TRIM(p.village_name), '') AS village_name,
           NULLIF(TRIM(p.village_code), '') AS village_code,
           NULLIF(TRIM(p.province_id), '') AS province_id,
           NULLIF(TRIM(p.district_id), '') AS district_id,
           NULLIF(TRIM(p.subdistrict_id), '') AS subdistrict_id,
           p.postal_code,
           ${EFFECTIVE_HEALTH_SERVICE_EXPR} AS effective_health_service_id,
           p.is_active,
           p.approval_status,
           p.osm_status,
           p.osm_showbbody,
           p.new_registration_allowance_status,
           p.approval_date,
           p.presence_status,
           p.detail_synced_at_utc,
           COALESCE(d.open_critical, 0) AS open_critical,
           COALESCE(d.open_warning, 0) AS open_warning
         FROM osm_profiles p
         ${OPEN_DEFECT_COUNTS_JOIN}
         ${whereSql}
         ${VOLUNTEER_AUDIT_ORDER_BY_SQL}`,
      )
      .bind(...params),
    db
      .prepare(`SELECT * FROM osm_spouses WHERE osm_id IN (${matchingOsmIdsSubquery})`)
      .bind(...params),
    db
      .prepare(
        `SELECT * FROM osm_children
         WHERE osm_id IN (${matchingOsmIdsSubquery})
         ORDER BY osm_id ASC, order_of_children ASC`,
      )
      .bind(...params),
    db
      .prepare(
        `SELECT * FROM osm_official_positions
         WHERE osm_id IN (${matchingOsmIdsSubquery})
         ORDER BY osm_id ASC, id ASC`,
      )
      .bind(...params),
    db
      .prepare(
        `SELECT * FROM osm_special_skills
         WHERE osm_id IN (${matchingOsmIdsSubquery})
         ORDER BY osm_id ASC, id ASC`,
      )
      .bind(...params),
    db
      .prepare(
        `SELECT * FROM osm_club_positions
         WHERE osm_id IN (${matchingOsmIdsSubquery})
         ORDER BY osm_id ASC, id ASC`,
      )
      .bind(...params),
    db
      .prepare(
        `SELECT * FROM osm_trainings
         WHERE osm_id IN (${matchingOsmIdsSubquery})
         ORDER BY osm_id ASC, trained_year DESC, id ASC`,
      )
      .bind(...params),
    db
      .prepare(
        `SELECT * FROM osm_elearning_courses
         WHERE osm_id IN (${matchingOsmIdsSubquery})
         ORDER BY osm_id ASC, course_key ASC`,
      )
      .bind(...params),
    db
      .prepare(
        `SELECT qd.osm_id, qd.rule_code, qd.severity, qd.section, qd.field_name, qd.defect_reason,
                qd.first_detected_at_utc, qd.last_detected_at_utc
         FROM quality_defects qd
         WHERE qd.status = 'OPEN'
           AND qd.osm_id IN (${matchingOsmIdsSubquery})
         ORDER BY
           CASE WHEN qd.severity = 'CRITICAL' THEN 0 ELSE 1 END ASC,
           qd.rule_code ASC`,
      )
      .bind(...params),
    db
      .prepare(
        `SELECT tn.id, tn.osm_id, tn.follow_up_status, tn.note_text, tn.author_email, tn.updated_at_utc
         FROM tracking_notes tn
         WHERE tn.osm_id IN (${matchingOsmIdsSubquery})
         ORDER BY tn.updated_at_utc DESC, tn.id DESC`,
      )
      .bind(...params),
  ]);

  // Batch 2 (1 D1 subrequest): All 11 Profile Lookup tables
  const lookupBatch = await db.batch([
    db.prepare(
      "SELECT code, name_th, district_code, district_name_th, province_code, province_name_th FROM lookup_subdistricts",
    ),
    db.prepare(
      "SELECT code, village_code_8digit, name_th, village_no, subdistrict_code FROM lookup_villages",
    ),
    db.prepare("SELECT code, name_th FROM lookup_health_services"),
    db.prepare("SELECT code, name_th FROM lookup_prefixes"),
    db.prepare("SELECT code, name_th FROM lookup_occupations"),
    db.prepare("SELECT code, name_th FROM lookup_education_levels"),
    db.prepare("SELECT code, name_th FROM lookup_banks"),
    db.prepare("SELECT code, name_th FROM lookup_official_positions"),
    db.prepare("SELECT code, name_th FROM lookup_special_skills"),
    db.prepare("SELECT code, name_th FROM lookup_club_positions"),
    db.prepare("SELECT code, name_th FROM lookup_training_courses"),
  ]);

  const profileRows = (dataBatch[0]?.results ?? []) as unknown as FullProfileRow[];
  const spouseRows = (dataBatch[1]?.results ?? []) as unknown as ExportFamilyDbRow[];
  const childRows = (dataBatch[2]?.results ?? []) as unknown as ExportChildDbRow[];
  const officialPositionRows = (dataBatch[3]?.results ??
    []) as unknown as ExportOfficialPositionDbRow[];
  const specialSkillRows = (dataBatch[4]?.results ?? []) as unknown as ExportSpecialSkillDbRow[];
  const clubPositionRows = (dataBatch[5]?.results ?? []) as unknown as ExportClubPositionDbRow[];
  const trainingRows = (dataBatch[6]?.results ?? []) as unknown as ExportTrainingDbRow[];
  const elearningRows = (dataBatch[7]?.results ?? []) as unknown as ExportElearningDbRow[];
  const defectRows = (dataBatch[8]?.results ?? []) as unknown as ExportDefectDbRow[];
  const noteRows = (dataBatch[9]?.results ?? []) as unknown as ExportLatestNoteDbRow[];

  const subdistrictLookupRows = (lookupBatch[0]?.results ??
    []) as unknown as LookupSubdistrictRow[];
  const villageLookupRows = (lookupBatch[1]?.results ?? []) as unknown as LookupVillageRow[];
  const toCodeMap = (idx: number): Map<string, string> => {
    const rows = (lookupBatch[idx]?.results ?? []) as unknown as LookupCodeNameRow[];
    return new Map(rows.map((r) => [r.code.trim(), r.name_th]));
  };

  const subdistrictMap = new Map<string, string>(SONG_SUBDISTRICTS.map((s) => [s.code, s.nameTh]));
  const districtMap = new Map<string, string>([
    [SONG_GEOGRAPHIC_SCOPE.districtCode, SONG_GEOGRAPHIC_SCOPE.districtNameTh],
  ]);
  const provinceMap = new Map<string, string>([
    [SONG_GEOGRAPHIC_SCOPE.provinceCode, SONG_GEOGRAPHIC_SCOPE.provinceNameTh],
  ]);
  for (const row of subdistrictLookupRows) {
    subdistrictMap.set(row.code.trim(), row.name_th);
    if (row.district_code && row.district_name_th) {
      districtMap.set(row.district_code.trim(), row.district_name_th);
    }
    if (row.province_code && row.province_name_th) {
      provinceMap.set(row.province_code.trim(), row.province_name_th);
    }
  }

  const { villagesByCode, villagesBySubdistrictNo } = buildVillageMaps(villageLookupRows);

  const lookups: FullLookupMaps = {
    subdistricts: subdistrictMap,
    districts: districtMap,
    provinces: provinceMap,
    villagesByCode,
    villagesBySubdistrictNo,
    healthServices: toCodeMap(2),
    prefixes: toCodeMap(3),
    occupations: toCodeMap(4),
    educationLevels: toCodeMap(5),
    banks: toCodeMap(6),
    officialPositions: toCodeMap(7),
    specialSkills: toCodeMap(8),
    clubPositions: toCodeMap(9),
    trainingCourses: toCodeMap(10),
  };

  const spouseByOsmId = new Map<string, FullAuditExportFamilyMember>();
  for (const row of spouseRows) {
    spouseByOsmId.set(row.osm_id, mapFullFamilyMember(row, lookups));
  }

  const childrenByOsmId = new Map<string, FullAuditExportChild[]>();
  for (const row of childRows) {
    const list = childrenByOsmId.get(row.osm_id) ?? [];
    list.push({
      orderOfChildren: row.order_of_children,
      ...mapFullFamilyMember(row, lookups),
    });
    childrenByOsmId.set(row.osm_id, list);
  }

  const officialPositionsByOsmId = new Map<string, VolunteerOfficialPositionDetail[]>();
  for (const row of officialPositionRows) {
    const list = officialPositionsByOsmId.get(row.osm_id) ?? [];
    list.push({
      id: row.id,
      positionId: row.position_id,
      positionNameTh:
        lookupLabel(lookups.officialPositions, row.position_id) ??
        trimOrNull(row.name_th) ??
        trimOrNull(row.custom_title),
      customTitle: row.custom_title,
      recordId: row.record_id,
      legacyCode: row.legacy_code,
    });
    officialPositionsByOsmId.set(row.osm_id, list);
  }

  const specialSkillsByOsmId = new Map<string, VolunteerSpecialSkillDetail[]>();
  for (const row of specialSkillRows) {
    const list = specialSkillsByOsmId.get(row.osm_id) ?? [];
    list.push({
      id: row.id,
      skillId: row.skill_id,
      skillNameTh: lookupLabel(lookups.specialSkills, row.skill_id) ?? trimOrNull(row.custom_skill),
      customSkill: row.custom_skill,
    });
    specialSkillsByOsmId.set(row.osm_id, list);
  }

  const clubPositionsByOsmId = new Map<string, VolunteerClubPositionDetail[]>();
  for (const row of clubPositionRows) {
    const list = clubPositionsByOsmId.get(row.osm_id) ?? [];
    list.push({
      id: row.id,
      clubPositionId: row.club_position_id,
      clubPositionNameTh: lookupLabel(lookups.clubPositions, row.club_position_id),
      appointedLevel: row.appointed_level,
      termStartYear: row.term_start_year,
      termEndYear: row.term_end_year,
      appointedDate: row.appointed_date,
      imagePath: row.image_path,
      certificatePath: row.certificate_path,
    });
    clubPositionsByOsmId.set(row.osm_id, list);
  }

  const trainingsByOsmId = new Map<string, VolunteerTrainingDetail[]>();
  for (const row of trainingRows) {
    const list = trainingsByOsmId.get(row.osm_id) ?? [];
    list.push({
      id: row.id,
      recordId: row.record_id,
      courseId: row.course_id,
      courseNameTh:
        lookupLabel(lookups.trainingCourses, row.course_id) ?? trimOrNull(row.course_name_th),
      legacyCode: row.legacy_code,
      trainedYear: row.trained_year,
      topic: row.topic,
      channel: row.channel,
      elearningCourseKey: row.elearning_course_key,
    });
    trainingsByOsmId.set(row.osm_id, list);
  }

  const elearningByOsmId = new Map<string, VolunteerElearningCourseDetail[]>();
  for (const row of elearningRows) {
    const list = elearningByOsmId.get(row.osm_id) ?? [];
    list.push({
      courseKey: row.course_key,
      label: row.label,
      note: row.note,
      selectableUntil: row.selectable_until,
      curriculumId: row.curriculum_id,
      completed: toBooleanOrNull(row.completed),
      completedAt: row.completed_at,
      completedLessons: row.completed_lessons,
      totalLessons: row.total_lessons,
    });
    elearningByOsmId.set(row.osm_id, list);
  }

  const defectsByOsmId = new Map<string, FullAuditExportDefect[]>();
  for (const row of defectRows) {
    const def = getQualityRuleDefinition(row.rule_code);
    const list = defectsByOsmId.get(row.osm_id) ?? [];
    list.push({
      ruleCode: def.ruleCode,
      severity: def.severity,
      section: def.section,
      fieldName: def.fieldName,
      labelTh: def.labelTh,
      defectReason: row.defect_reason,
      defectReasonTh: getQualityDefectReasonLabelTh(row.defect_reason),
      firstDetectedAtUtc: row.first_detected_at_utc,
      lastDetectedAtUtc: row.last_detected_at_utc,
    });
    defectsByOsmId.set(row.osm_id, list);
  }

  const latestNoteByOsmId = buildLatestNotesMap(noteRows);

  const items: FullAuditExportRow[] = profileRows.map((row) => {
    const resolved = resolveProfileSummaryMetadata(row, lookups);
    const openDefects = defectsByOsmId.get(row.osm_id) ?? [];

    return {
      osmId: row.osm_id,
      osmCode: row.osm_code,
      fullName: resolveVolunteerFullName(row, lookups.prefixes),
      citizenId: row.citizen_id,
      prefixId: row.prefix_id,
      prefixNameTh: lookupLabel(lookups.prefixes, row.prefix_id),
      firstName: row.first_name,
      lastName: row.last_name,
      phone: row.phone,
      email: row.email,
      gender: row.gender,
      birthDate: row.birth_date,
      maritalStatus: row.marital_status,
      numberOfChildren: row.number_of_children,
      occupationId: row.occupation_id,
      occupationNameTh: lookupLabel(lookups.occupations, row.occupation_id),
      educationId: row.education_id,
      educationNameTh: lookupLabel(lookups.educationLevels, row.education_id),
      bloodType: row.blood_type,
      volunteerStatus: row.volunteer_status,
      isSmartphoneOwner: toBooleanOrNull(row.is_smartphone_owner),
      osmYear: row.osm_year,
      osmRegisteredDate: row.osm_registered_date,
      addressNumber: row.address_number,
      alley: row.alley,
      street: row.street,
      villageNo: row.village_no,
      villageName: row.village_name,
      villageCode: row.village_code,
      villageNameTh: resolved.villageNameTh,
      subdistrictCode: resolved.subdistrictCode,
      subdistrictNameTh: resolved.subdistrictNameTh,
      districtId: row.district_id,
      districtNameTh: resolveDistrictName(row.district_id, lookups.districts),
      provinceId: row.province_id,
      provinceNameTh: resolveProvinceName(row.province_id, lookups.provinces),
      postalCode: row.postal_code,
      healthServiceCode: row.effective_health_service_id,
      healthServiceNameTh: resolved.healthServiceNameTh,
      isHealthServiceUnassigned: resolved.isHealthServiceUnassigned,
      allowanceStatus: normalizeAllowanceStatus(row.osm_showbbody),
      osmShowbbody: row.osm_showbbody,
      newRegistrationAllowanceStatus: row.new_registration_allowance_status,
      bankId: row.bank_id,
      bankNameTh: lookupLabel(lookups.banks, row.bank_id),
      bankAccountNumber: row.bank_account_number,
      isActive: toBooleanOrNull(row.is_active),
      approvalStatus: row.approval_status,
      osmStatus: row.osm_status,
      approvalDate: row.approval_date,
      presenceStatus: row.presence_status,
      detailSyncedAtUtc: row.detail_synced_at_utc,
      severity: resolved.severity,
      openCriticalCount: row.open_critical,
      openWarningCount: row.open_warning,
      missingFieldsSummaryTh: formatMissingFieldsSummaryTh(openDefects),
      latestNote: latestNoteByOsmId.get(row.osm_id) ?? null,
      spouse: spouseByOsmId.get(row.osm_id) ?? null,
      children: childrenByOsmId.get(row.osm_id) ?? [],
      officialPositions: officialPositionsByOsmId.get(row.osm_id) ?? [],
      specialSkills: specialSkillsByOsmId.get(row.osm_id) ?? [],
      clubPositions: clubPositionsByOsmId.get(row.osm_id) ?? [],
      trainings: trainingsByOsmId.get(row.osm_id) ?? [],
      elearningCourses: elearningByOsmId.get(row.osm_id) ?? [],
      openDefects,
    };
  });

  await recordLimitedAction(
    db,
    {
      actorEmail,
      actionType: "EXPORT_FULL",
      targetId: "volunteers:full",
      metadata: {
        mode: "full",
        rowCount: items.length,
        appliedFilters,
      },
    },
    exportedAtMs,
  );

  const response: FullAuditExportResponse = {
    mode: "full",
    exportedAtUtc,
    total: items.length,
    appliedFilters,
    items,
  };
  return response;
}
