import type { D1Database } from "@cloudflare/workers-types";
import {
  getQualityDefectReasonLabelTh,
  getQualityRuleDefinition,
  SONG_GEOGRAPHIC_SCOPE,
  SONG_SUBDISTRICTS,
  UNASSIGNED_HEALTH_SERVICE_CODE,
  UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
  type PresenceStatus,
  type QualityDefectStatus,
  type QualityRuleCode,
  type QualityRuleSection,
  type QualitySeverity,
  type TrackingNoteItem,
  type VolunteerActorInfo,
  type VolunteerChildDetail,
  type VolunteerClubPositionDetail,
  type VolunteerDetailDefectItem,
  type VolunteerElearningCourseDetail,
  type VolunteerFamilyMemberDetail,
  type VolunteerOfficialPositionDetail,
  type VolunteerProfileDetailResponse,
  type VolunteerSpecialSkillDetail,
  type VolunteerTrainingDetail,
} from "../../shared/contracts.ts";
import { maskBankAccountNumber, maskThaiCitizenId } from "../privacy/pii-mask.ts";
import {
  isQualityChecked,
  normalizeVillageNoKey,
  resolveSeverity,
} from "../quality/profile-sql.ts";
import {
  mapTrackingNoteRow,
  TRACKING_NOTE_COLUMNS,
  normalizeAllowanceStatus,
  resolveVolunteerFullName,
  trimOrNull,
  type TrackingNoteDbRow,
} from "./volunteer-helpers.ts";
import { buildProfileViewStatement } from "./profile-view.ts";
import {
  buildOpenRetirementQuery,
  mapOpenRetirementRow,
  type OpenRetirementDbRow,
} from "./retirements.ts";
import { VolunteerQueryError } from "./volunteer-list.ts";

interface ProfileDetailRow {
  osm_id: string;
  osm_code: string | null;
  citizen_id: string | null;
  prefix_id: string | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  profile_image: string | null;
  gender: string | null;
  osm_year: string | null;
  osm_registered_date: string | null;
  birth_date: string | null;
  marital_status: string | null;
  number_of_children: number | null;
  occupation_id: string | null;
  education_id: string | null;
  blood_type: string | null;
  health_service_id: string | null;
  bank_id: string | null;
  bank_account_number: string | null;
  volunteer_status: string | null;
  is_smartphone_owner: number | null;
  address_number: string | null;
  alley: string | null;
  street: string | null;
  village_no: string | null;
  village_name: string | null;
  village_code: string | null;
  province_id: string | null;
  district_id: string | null;
  subdistrict_id: string | null;
  postal_code: string | null;
  is_active: number | null;
  approval_status: string | null;
  osm_status: string | null;
  osm_showbbody: string | null;
  new_registration_allowance_status: string | null;
  source_created_at: string | null;
  source_updated_at: string | null;
  approval_date: string | null;
  created_by_json: string | null;
  updated_by_json: string | null;
  approved_by_json: string | null;
  elearning_meta_json: string | null;
  presence_status: Exclude<PresenceStatus, "RETIRED">;
  is_basic_record: 0 | 1;
  last_seen_run_id: string | null;
  detail_synced_at_utc: string | null;
  unexpected_fields_json: string;
}

interface FamilyRow {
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

interface ChildRow extends FamilyRow {
  order_of_children: number;
}

interface OfficialPositionRow {
  id: number;
  position_id: string | null;
  custom_title: string | null;
  record_id: string | null;
  name_th: string | null;
  legacy_code: string | null;
}

interface SpecialSkillRow {
  id: number;
  skill_id: string | null;
  custom_skill: string | null;
}

interface ClubPositionRow {
  id: number;
  club_position_id: string | null;
  appointed_level: string | null;
  term_start_year: string | null;
  term_end_year: string | null;
  appointed_date: string | null;
  image_path: string | null;
  certificate_path: string | null;
}

interface TrainingRow {
  id: number;
  record_id: string | null;
  course_id: string | null;
  course_name_th: string | null;
  legacy_code: string | null;
  trained_year: string | null;
  topic: string | null;
  channel: string | null;
  elearning_course_key: string | null;
}

interface ElearningCourseRow {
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

interface DefectRow {
  rule_code: QualityRuleCode;
  severity: QualitySeverity;
  section: QualityRuleSection;
  field_name: string;
  defect_reason: string;
  status: QualityDefectStatus;
  first_detected_at_utc: string;
  last_detected_at_utc: string;
  resolved_at_utc: string | null;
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

function toBooleanOrNull(value: number | null): boolean | null {
  if (value === null || value === undefined) {
    return null;
  }
  return value !== 0;
}

function parseJsonObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function parseStringArrayJson(raw: string | null): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string");
    }
    return [];
  } catch {
    return [];
  }
}

function parseActorInfo(raw: string | null): VolunteerActorInfo | null {
  const obj = parseJsonObject(raw);
  if (!obj) {
    return null;
  }
  const readStr = (keys: readonly string[]): string | null => {
    for (const key of keys) {
      const val = obj[key];
      if (typeof val === "string" && val.trim().length > 0) {
        return val.trim();
      }
      if (typeof val === "number" && Number.isFinite(val)) {
        return String(val);
      }
    }
    return null;
  };

  const info: VolunteerActorInfo = {
    id: readStr(["id", "user_id", "userId"]),
    name: readStr(["name", "full_name", "fullName", "username"]),
    positionName: readStr(["position_name", "positionName"]),
    scopeLabel: readStr(["scope_label", "scopeLabel"]),
    scopeLevel: readStr(["scope_level", "scopeLevel"]),
  };

  if (
    info.id === null &&
    info.name === null &&
    info.positionName === null &&
    info.scopeLabel === null &&
    info.scopeLevel === null
  ) {
    return null;
  }
  return info;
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

interface LookupMaps {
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

function mapFamilyMember(row: FamilyRow, lookups: LookupMaps): VolunteerFamilyMemberDetail {
  const citizenIdMasked = maskThaiCitizenId(row.citizen_id);
  const subdistrictCode = trimOrNull(row.subdistrict_id);
  const vKey = normalizeVillageNoKey(row.village_no);
  const villageLookup =
    subdistrictCode && vKey
      ? lookups.villagesBySubdistrictNo.get(`${subdistrictCode}:${vKey}`)
      : undefined;

  return {
    citizenIdMasked,
    hasCitizenId: citizenIdMasked !== null,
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

/** Returns one Volunteer Profile, and records the Profile View before returning it. */
export async function getVolunteerProfileDetail(
  db: D1Database,
  rawOsmId: string,
  actorEmail: string,
  now: () => number = Date.now,
): Promise<VolunteerProfileDetailResponse> {
  const osmId = rawOsmId.trim();
  if (!osmId) {
    throw new VolunteerQueryError(400, "INVALID_OSM_ID", "Volunteer osmId is required.");
  }

  // Batch 1: Core profile + all 7 child relational tables + quality defects + tracking notes (1 D1 subrequest)
  const volunteerBatch = await db.batch([
    db.prepare("SELECT * FROM osm_profiles WHERE osm_id = ?").bind(osmId),
    db.prepare("SELECT * FROM osm_spouses WHERE osm_id = ?").bind(osmId),
    db
      .prepare("SELECT * FROM osm_children WHERE osm_id = ? ORDER BY order_of_children ASC")
      .bind(osmId),
    db.prepare("SELECT * FROM osm_official_positions WHERE osm_id = ? ORDER BY id ASC").bind(osmId),
    db.prepare("SELECT * FROM osm_special_skills WHERE osm_id = ? ORDER BY id ASC").bind(osmId),
    db.prepare("SELECT * FROM osm_club_positions WHERE osm_id = ? ORDER BY id ASC").bind(osmId),
    db
      .prepare("SELECT * FROM osm_trainings WHERE osm_id = ? ORDER BY trained_year DESC, id ASC")
      .bind(osmId),
    db
      .prepare("SELECT * FROM osm_elearning_courses WHERE osm_id = ? ORDER BY course_key ASC")
      .bind(osmId),
    db
      .prepare(
        `SELECT rule_code, severity, section, field_name, defect_reason, status,
                first_detected_at_utc, last_detected_at_utc, resolved_at_utc
         FROM quality_defects
         WHERE osm_id = ?
         ORDER BY
           CASE WHEN severity = 'CRITICAL' THEN 0 ELSE 1 END ASC,
           rule_code ASC`,
      )
      .bind(osmId),
    db
      .prepare(
        `SELECT ${TRACKING_NOTE_COLUMNS}
         FROM tracking_notes
         WHERE osm_id = ?
         ORDER BY updated_at_utc DESC, id DESC`,
      )
      .bind(osmId),
    buildOpenRetirementQuery(db, osmId),
  ]);

  const profileRows = (volunteerBatch[0]?.results ?? []) as unknown as ProfileDetailRow[];
  const profile = profileRows[0];
  if (!profile) {
    throw new VolunteerQueryError(
      404,
      "VOLUNTEER_NOT_FOUND",
      `Volunteer profile "${osmId}" was not found.`,
    );
  }

  const spouseRow = ((volunteerBatch[1]?.results ?? []) as unknown as FamilyRow[])[0] ?? null;
  const childrenRows = (volunteerBatch[2]?.results ?? []) as unknown as ChildRow[];
  const officialPositionRows = (volunteerBatch[3]?.results ??
    []) as unknown as OfficialPositionRow[];
  const specialSkillRows = (volunteerBatch[4]?.results ?? []) as unknown as SpecialSkillRow[];
  const clubPositionRows = (volunteerBatch[5]?.results ?? []) as unknown as ClubPositionRow[];
  const trainingRows = (volunteerBatch[6]?.results ?? []) as unknown as TrainingRow[];
  const elearningRows = (volunteerBatch[7]?.results ?? []) as unknown as ElearningCourseRow[];
  const defectRows = (volunteerBatch[8]?.results ?? []) as unknown as DefectRow[];
  const noteRows = (volunteerBatch[9]?.results ?? []) as unknown as TrackingNoteDbRow[];
  const retirementRow =
    ((volunteerBatch[10]?.results ?? []) as unknown as OpenRetirementDbRow[])[0] ?? null;

  // Batch 2: All 11 Profile Lookup tables + the Profile View audit entry in 1 atomic D1 batch (1 D1 subrequest)
  // If the entry cannot be written, the batch throws and the profile is not returned.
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
    buildProfileViewStatement(db, osmId, actorEmail, now()),
  ]);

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

  const villagesByCode = new Map<string, LookupVillageRow>();
  const villagesBySubdistrictNo = new Map<string, LookupVillageRow>();
  for (const v of villageLookupRows) {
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

  const lookups: LookupMaps = {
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

  const presenceStatus = retirementRow ? "RETIRED" : profile.presence_status;
  const isBasicRecord = profile.is_basic_record === 1;
  const isChecked = isQualityChecked({
    presence_status: presenceStatus,
    is_basic_record: profile.is_basic_record,
  });
  const openDefects: VolunteerDetailDefectItem[] = [];
  const resolvedDefects: VolunteerDetailDefectItem[] = [];
  let hasOpenHealthServiceDefect = false;

  for (const row of defectRows) {
    if (row.status === "OPEN" && row.rule_code === "CRITICAL_HEALTH_SERVICE_ID") {
      hasOpenHealthServiceDefect = true;
    }
    if (!isChecked) {
      continue;
    }
    const def = getQualityRuleDefinition(row.rule_code);
    const item: VolunteerDetailDefectItem = {
      ruleCode: def.ruleCode,
      severity: def.severity,
      section: def.section,
      fieldName: def.fieldName,
      labelTh: def.labelTh,
      defectReason: row.defect_reason,
      defectReasonTh: getQualityDefectReasonLabelTh(row.defect_reason),
      status: row.status,
      firstDetectedAtUtc: row.first_detected_at_utc,
      lastDetectedAtUtc: row.last_detected_at_utc,
      resolvedAtUtc: row.resolved_at_utc,
    };

    if (row.status === "OPEN") {
      openDefects.push(item);
    } else {
      resolvedDefects.push(item);
    }
  }

  // Sort resolved defects with most recently resolved first
  resolvedDefects.sort((a, b) => (b.resolvedAtUtc ?? "").localeCompare(a.resolvedAtUtc ?? ""));

  const openCriticalCount = openDefects.filter((d) => d.severity === "CRITICAL").length;
  const openWarningCount = openDefects.filter((d) => d.severity === "WARNING").length;
  const severity = resolveSeverity(openCriticalCount, openWarningCount, isChecked);

  const subdistrictCode = trimOrNull(profile.subdistrict_id);
  const vKey = normalizeVillageNoKey(profile.village_no);
  const villageCodeTrimmed = trimOrNull(profile.village_code);
  const villageLookup =
    (villageCodeTrimmed ? lookups.villagesByCode.get(villageCodeTrimmed) : undefined) ??
    (subdistrictCode && vKey
      ? lookups.villagesBySubdistrictNo.get(`${subdistrictCode}:${vKey}`)
      : undefined);

  const rawHealthServiceId = trimOrNull(profile.health_service_id);
  const isHealthServiceUnassigned = !rawHealthServiceId || hasOpenHealthServiceDefect;
  const healthServiceCode = isHealthServiceUnassigned
    ? UNASSIGNED_HEALTH_SERVICE_CODE
    : rawHealthServiceId;
  const healthServiceNameTh = isHealthServiceUnassigned
    ? UNASSIGNED_HEALTH_SERVICE_LABEL_TH
    : (lookups.healthServices.get(rawHealthServiceId) ?? rawHealthServiceId);

  const citizenIdMasked = maskThaiCitizenId(profile.citizen_id);
  const bankAccountNumberMasked = maskBankAccountNumber(profile.bank_account_number);

  const spouse = spouseRow ? mapFamilyMember(spouseRow, lookups) : null;
  const children: VolunteerChildDetail[] = childrenRows.map((child) => ({
    orderOfChildren: child.order_of_children,
    ...mapFamilyMember(child, lookups),
  }));

  const officialPositions: VolunteerOfficialPositionDetail[] = officialPositionRows.map((row) => ({
    id: row.id,
    positionId: row.position_id,
    positionNameTh:
      lookupLabel(lookups.officialPositions, row.position_id) ??
      trimOrNull(row.name_th) ??
      trimOrNull(row.custom_title),
    customTitle: row.custom_title,
    recordId: row.record_id,
    legacyCode: row.legacy_code,
  }));

  const specialSkills: VolunteerSpecialSkillDetail[] = specialSkillRows.map((row) => ({
    id: row.id,
    skillId: row.skill_id,
    skillNameTh: lookupLabel(lookups.specialSkills, row.skill_id) ?? trimOrNull(row.custom_skill),
    customSkill: row.custom_skill,
  }));

  const clubPositions: VolunteerClubPositionDetail[] = clubPositionRows.map((row) => ({
    id: row.id,
    clubPositionId: row.club_position_id,
    clubPositionNameTh: lookupLabel(lookups.clubPositions, row.club_position_id),
    appointedLevel: row.appointed_level,
    termStartYear: row.term_start_year,
    termEndYear: row.term_end_year,
    appointedDate: row.appointed_date,
    imagePath: row.image_path,
    certificatePath: row.certificate_path,
  }));

  const trainings: VolunteerTrainingDetail[] = trainingRows.map((row) => ({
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
  }));

  const elearningCourses: VolunteerElearningCourseDetail[] = elearningRows.map((row) => ({
    courseKey: row.course_key,
    label: row.label,
    note: row.note,
    selectableUntil: row.selectable_until,
    curriculumId: row.curriculum_id,
    completed: toBooleanOrNull(row.completed),
    completedAt: row.completed_at,
    completedLessons: row.completed_lessons,
    totalLessons: row.total_lessons,
  }));

  const trackingNotes: TrackingNoteItem[] = noteRows.map(mapTrackingNoteRow);

  return {
    osmId: profile.osm_id,
    osmCode: profile.osm_code,
    fullName: resolveVolunteerFullName(profile, lookups.prefixes),
    presenceStatus,
    retirement: retirementRow ? mapOpenRetirementRow(retirementRow) : null,
    isBasicRecord,
    severity,
    openCriticalCount,
    openWarningCount,
    general: {
      citizenIdMasked,
      hasCitizenId: citizenIdMasked !== null,
      prefixId: profile.prefix_id,
      prefixNameTh: lookupLabel(lookups.prefixes, profile.prefix_id),
      firstName: profile.first_name,
      lastName: profile.last_name,
      phone: profile.phone,
      email: profile.email,
      profileImage: profile.profile_image,
      gender: profile.gender,
      osmYear: profile.osm_year,
      osmRegisteredDate: profile.osm_registered_date,
      birthDate: profile.birth_date,
      maritalStatus: profile.marital_status,
      numberOfChildren: profile.number_of_children,
      occupationId: profile.occupation_id,
      occupationNameTh: lookupLabel(lookups.occupations, profile.occupation_id),
      educationId: profile.education_id,
      educationNameTh: lookupLabel(lookups.educationLevels, profile.education_id),
      bloodType: profile.blood_type,
      volunteerStatus: profile.volunteer_status,
      isSmartphoneOwner: toBooleanOrNull(profile.is_smartphone_owner),
    },
    address: {
      addressNumber: profile.address_number,
      alley: profile.alley,
      street: profile.street,
      villageNo: profile.village_no,
      villageName: profile.village_name,
      villageCode: profile.village_code,
      villageNameTh: villageLookup?.name_th ?? trimOrNull(profile.village_name),
      subdistrictId: profile.subdistrict_id,
      subdistrictNameTh: lookupLabel(lookups.subdistricts, profile.subdistrict_id),
      districtId: profile.district_id,
      districtNameTh: resolveDistrictName(profile.district_id, lookups.districts),
      provinceId: profile.province_id,
      provinceNameTh: resolveProvinceName(profile.province_id, lookups.provinces),
      postalCode: profile.postal_code,
      healthServiceId: profile.health_service_id,
      healthServiceCode,
      healthServiceNameTh,
      isHealthServiceUnassigned,
    },
    spouse,
    children,
    officialPositions,
    specialSkills,
    clubPositions,
    trainings,
    elearning: {
      meta: parseJsonObject(profile.elearning_meta_json),
      courses: elearningCourses,
    },
    allowanceAndSystem: {
      allowanceStatus: isBasicRecord ? null : normalizeAllowanceStatus(profile.osm_showbbody),
      osmShowbbody: profile.osm_showbbody,
      newRegistrationAllowanceStatus: profile.new_registration_allowance_status,
      bankId: profile.bank_id,
      bankNameTh: lookupLabel(lookups.banks, profile.bank_id),
      bankAccountNumberMasked,
      hasBankAccountNumber: bankAccountNumberMasked !== null,
      isActive: toBooleanOrNull(profile.is_active),
      approvalStatus: profile.approval_status,
      osmStatus: profile.osm_status,
      approvalDate: profile.approval_date,
      sourceCreatedAt: profile.source_created_at,
      sourceUpdatedAt: profile.source_updated_at,
      createdBy: parseActorInfo(profile.created_by_json),
      updatedBy: parseActorInfo(profile.updated_by_json),
      approvedBy: parseActorInfo(profile.approved_by_json),
      lastSeenRunId: profile.last_seen_run_id,
      detailSyncedAtUtc: profile.detail_synced_at_utc,
      unexpectedFields: parseStringArrayJson(profile.unexpected_fields_json),
    },
    defects: {
      open: openDefects,
      resolved: resolvedDefects,
    },
    trackingNotes,
  };
}
