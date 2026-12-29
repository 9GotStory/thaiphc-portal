import { SONG_GEOGRAPHIC_SCOPE } from "../../shared/contracts.ts";

type JsonRecord = Record<string, unknown>;

export const KNOWN_PROFILE_TOP_LEVEL_KEYS = new Set<string>([
  "id",
  "osm_id",
  "osm_code",
  "osmCode",
  "citizen_id",
  "citizenId",
  "prefix_id",
  "prefixId",
  "prefix",
  "prefix_name_th",
  "first_name",
  "firstName",
  "last_name",
  "lastName",
  "full_name",
  "fullName",
  "phone",
  "email",
  "profile_image",
  "profileImage",
  "gender",
  "osm_year",
  "osmYear",
  "osm_registered_date",
  "osmRegisteredDate",
  "birth_date",
  "birthDate",
  "marital_status",
  "maritalStatus",
  "number_of_children",
  "numberOfChildren",
  "occupation_id",
  "occupationId",
  "occupation_name_th",
  "education_id",
  "educationId",
  "education_name_th",
  "blood_type",
  "bloodType",
  "health_service_id",
  "healthServiceId",
  "health_service_name_th",
  "bank_id",
  "bankId",
  "bank_name_th",
  "bank_account_number",
  "bankAccountNumber",
  "volunteer_status",
  "volunteerStatus",
  "is_smartphone_owner",
  "isSmartphoneOwner",
  "address_number",
  "addressNumber",
  "alley",
  "alley_name",
  "soi",
  "street",
  "street_name",
  "road",
  "village_no",
  "villageNo",
  "village_name",
  "villageName",
  "village_code",
  "villageCode",
  "province_id",
  "provinceId",
  "province_code",
  "provinceCode",
  "province_name_th",
  "district_id",
  "districtId",
  "district_code",
  "districtCode",
  "district_name_th",
  "subdistrict_id",
  "subdistrictId",
  "subdistrict_code",
  "subdistrictCode",
  "subdistrict_name_th",
  "postal_code",
  "postalCode",
  "is_active",
  "isActive",
  "approval_status",
  "approvalStatus",
  "osm_status",
  "osmStatus",
  "osm_showbbody",
  "osmShowbbody",
  "showbody",
  "new_registration_allowance_status",
  "newRegistrationAllowanceStatus",
  "created_at",
  "createdAt",
  "updated_at",
  "updatedAt",
  "approval_date",
  "approvalDate",
  "created_by",
  "createdBy",
  "created_by_name",
  "created_by_position_name",
  "created_by_scope_label",
  "created_by_scope_level",
  "updated_by",
  "updatedBy",
  "updated_by_name",
  "updated_by_position_name",
  "updated_by_scope_label",
  "updated_by_scope_level",
  "approval_by",
  "approval_by_name",
  "approval_by_position_name",
  "approval_by_scope_label",
  "approval_by_scope_level",
  "approved_by",
  "approvedBy",
  "spouse",
  "children",
  "official_positions",
  "officialPositions",
  "special_skills",
  "specialSkills",
  "club_positions",
  "clubPositions",
  "trainings",
  "elearning",
  "elearning_courses",
  "elearningCourses",
  "elearning_trainings",
]);

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function unwrapDataObject(payload: unknown): JsonRecord | null {
  if (!isRecord(payload)) {
    return null;
  }
  if (isRecord(payload.data)) {
    return payload.data;
  }
  return payload;
}

export function extractArrayPayload(payload: unknown): JsonRecord[] {
  if (Array.isArray(payload)) {
    return payload.filter(isRecord);
  }
  if (!isRecord(payload)) {
    return [];
  }
  if (Array.isArray(payload.items)) {
    return payload.items.filter(isRecord);
  }
  if (Array.isArray(payload.data)) {
    return payload.data.filter(isRecord);
  }
  if (isRecord(payload.data) && Array.isArray(payload.data.items)) {
    return payload.data.items.filter(isRecord);
  }
  return [];
}

/**
 * Preserves exact text (including leading zeros). Never coerces numeric strings to numbers.
 */
function readText(record: JsonRecord, keys: readonly string[]): string | null {
  for (const key of keys) {
    if (!(key in record)) {
      continue;
    }
    const val = record[key];
    if (val === null || val === undefined) {
      continue;
    }
    if (typeof val === "string") {
      return val;
    }
    if (typeof val === "number" && Number.isFinite(val)) {
      return String(val);
    }
  }
  return null;
}

function readNonEmptyText(record: JsonRecord, keys: readonly string[]): string | null {
  for (const key of keys) {
    if (!(key in record)) {
      continue;
    }
    const val = record[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
    if (typeof val === "number" && Number.isFinite(val)) {
      return String(val);
    }
  }
  return null;
}

function readInteger(record: JsonRecord, keys: readonly string[]): number | null {
  for (const key of keys) {
    if (!(key in record)) {
      continue;
    }
    const val = record[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      return Math.trunc(val);
    }
    if (typeof val === "string" && /^-?\d+$/.test(val.trim())) {
      return Number.parseInt(val.trim(), 10);
    }
  }
  return null;
}

function readBooleanInt(record: JsonRecord, keys: readonly string[]): number | null {
  for (const key of keys) {
    if (!(key in record)) {
      continue;
    }
    const val = record[key];
    if (typeof val === "boolean") {
      return val ? 1 : 0;
    }
    if (val === 1 || val === "1" || val === "true") {
      return 1;
    }
    if (val === 0 || val === "0" || val === "false") {
      return 0;
    }
  }
  return null;
}

function readJsonOrNull(record: JsonRecord, keys: readonly string[]): string | null {
  for (const key of keys) {
    if (!(key in record)) {
      continue;
    }
    const val = record[key];
    if (val !== null && val !== undefined) {
      return JSON.stringify(val);
    }
  }
  return null;
}

export function isWithinGeographicScope5406(record: JsonRecord): boolean {
  const province = readNonEmptyText(record, [
    "province_code",
    "provinceCode",
    "province_id",
    "provinceId",
  ]);
  const district = readNonEmptyText(record, [
    "district_code",
    "districtCode",
    "district_id",
    "districtId",
  ]);
  return (
    province === SONG_GEOGRAPHIC_SCOPE.provinceCode &&
    district === SONG_GEOGRAPHIC_SCOPE.districtCode
  );
}

export interface NormalizedAssignmentItem {
  osmId: string;
  subdistrictCode: string | null;
  updatedAt: string | null;
}

export interface NormalizedAssignmentsPage {
  items: NormalizedAssignmentItem[];
  reportedTotal: number | null;
  outOfScopeCount: number;
}

export function normalizeAssignmentsPage(payload: unknown): NormalizedAssignmentsPage {
  if (!isRecord(payload)) {
    return { items: [], reportedTotal: null, outOfScopeCount: 0 };
  }

  const container = isRecord(payload.data) ? payload.data : payload;
  const rawItems = Array.isArray(container.items)
    ? container.items
    : Array.isArray(payload.data)
      ? payload.data
      : [];

  const pagination = isRecord(container.pagination)
    ? container.pagination
    : isRecord(payload.pagination)
      ? payload.pagination
      : null;

  const rawTotal = pagination?.total ?? container.total ?? payload.total;
  const reportedTotal =
    typeof rawTotal === "number" && Number.isFinite(rawTotal) ? Math.trunc(rawTotal) : null;

  const items: NormalizedAssignmentItem[] = [];
  let outOfScopeCount = 0;

  for (const raw of rawItems) {
    if (!isRecord(raw)) {
      continue;
    }
    if (!isWithinGeographicScope5406(raw)) {
      outOfScopeCount += 1;
      continue;
    }
    const osmId = readNonEmptyText(raw, ["id", "osm_id", "osmId"]);
    if (!osmId) {
      continue;
    }
    items.push({
      osmId,
      subdistrictCode: readNonEmptyText(raw, [
        "subdistrict_code",
        "subdistrictCode",
        "subdistrict_id",
        "subdistrictId",
      ]),
      updatedAt: readNonEmptyText(raw, ["updatedAt", "updated_at"]),
    });
  }

  return { items, reportedTotal, outOfScopeCount };
}

export interface NormalizedSubdistrictLookup {
  code: string;
  nameTh: string;
  nameEn: string | null;
  postalCode: string | null;
  label: string | null;
  districtCode: string | null;
  districtNameTh: string | null;
  districtNameEn: string | null;
  provinceCode: string | null;
  provinceNameTh: string | null;
  provinceNameEn: string | null;
}

export interface NormalizedVillageLookup {
  code: string;
  villageCode8Digit: string | null;
  nameTh: string;
  nameEn: string | null;
  villageNo: string | null;
  metroStatus: string | null;
  label: string | null;
  subdistrictCode: string | null;
  subdistrictNameTh: string | null;
  subdistrictNameEn: string | null;
  districtCode: string | null;
  districtNameTh: string | null;
  districtNameEn: string | null;
  provinceCode: string | null;
  provinceNameTh: string | null;
  provinceNameEn: string | null;
  healthServiceCode: string | null;
  healthServiceNameTh: string | null;
  healthServiceNameEn: string | null;
}

export interface NormalizedHealthServiceLookup {
  code: string;
  nameTh: string;
  nameEn: string | null;
  legacy5DigitCode: string | null;
  legacy9DigitCode: string | null;
  villageNo: string | null;
  subdistrictCode: string | null;
  subdistrictNameTh: string | null;
  districtCode: string | null;
  provinceCode: string | null;
  healthServiceTypeId: string | null;
  healthServiceTypeNameTh: string | null;
  serviceAreasJson: string;
}

export interface NormalizedGenericLookup {
  code: string;
  nameTh: string;
  nameEn: string | null;
  label: string | null;
  rawJson: string;
}

export function normalizeSubdistrictLookups(payload: unknown): NormalizedSubdistrictLookup[] {
  const rows: NormalizedSubdistrictLookup[] = [];
  for (const item of extractArrayPayload(payload)) {
    const code = readNonEmptyText(item, ["code", "id", "subdistrict_code"]);
    if (!code) {
      continue;
    }
    const nameTh = readNonEmptyText(item, ["name_th", "nameTh", "label", "name"]) ?? code;
    rows.push({
      code,
      nameTh,
      nameEn: readText(item, ["name_en", "nameEn"]),
      postalCode: readText(item, ["postal_code", "postalCode"]),
      label: readText(item, ["label"]),
      districtCode: readText(item, ["district_code", "districtCode"]),
      districtNameTh: readText(item, ["district_name_th", "districtNameTh"]),
      districtNameEn: readText(item, ["district_name_en", "districtNameEn"]),
      provinceCode: readText(item, ["province_code", "provinceCode"]),
      provinceNameTh: readText(item, ["province_name_th", "provinceNameTh"]),
      provinceNameEn: readText(item, ["province_name_en", "provinceNameEn"]),
    });
  }
  return rows;
}

export function normalizeVillageLookups(payload: unknown): NormalizedVillageLookup[] {
  const rows: NormalizedVillageLookup[] = [];
  for (const item of extractArrayPayload(payload)) {
    const code = readNonEmptyText(item, ["code", "id", "village_code"]);
    if (!code) {
      continue;
    }
    const nameTh = readNonEmptyText(item, ["name_th", "nameTh", "label", "name"]) ?? code;
    rows.push({
      code,
      villageCode8Digit: readText(item, ["village_code_8digit", "villageCode8Digit"]),
      nameTh,
      nameEn: readText(item, ["name_en", "nameEn"]),
      villageNo: readText(item, ["village_no", "villageNo"]),
      metroStatus: readText(item, ["metro_status", "metroStatus"]),
      label: readText(item, ["label"]),
      subdistrictCode: readText(item, ["subdistrict_code", "subdistrictCode"]),
      subdistrictNameTh: readText(item, ["subdistrict_name_th", "subdistrictNameTh"]),
      subdistrictNameEn: readText(item, ["subdistrict_name_en", "subdistrictNameEn"]),
      districtCode: readText(item, ["district_code", "districtCode"]),
      districtNameTh: readText(item, ["district_name_th", "districtNameTh"]),
      districtNameEn: readText(item, ["district_name_en", "districtNameEn"]),
      provinceCode: readText(item, ["province_code", "provinceCode"]),
      provinceNameTh: readText(item, ["province_name_th", "provinceNameTh"]),
      provinceNameEn: readText(item, ["province_name_en", "provinceNameEn"]),
      healthServiceCode: readText(item, ["health_service_code", "healthServiceCode"]),
      healthServiceNameTh: readText(item, ["health_service_name_th", "healthServiceNameTh"]),
      healthServiceNameEn: readText(item, ["health_service_name_en", "healthServiceNameEn"]),
    });
  }
  return rows;
}

export function normalizeHealthServiceLookups(payload: unknown): NormalizedHealthServiceLookup[] {
  const rows: NormalizedHealthServiceLookup[] = [];
  for (const item of extractArrayPayload(payload)) {
    const code = readNonEmptyText(item, ["health_service_code", "code", "id"]);
    if (!code) {
      continue;
    }
    const subdistrictObj = isRecord(item.subdistrict) ? item.subdistrict : null;
    const districtObj = isRecord(item.district) ? item.district : null;
    const provinceObj = isRecord(item.province) ? item.province : null;
    const typeObj = isRecord(item.health_service_type) ? item.health_service_type : null;

    const nameTh =
      readNonEmptyText(item, ["health_service_name_th", "name_th", "nameTh", "label", "name"]) ??
      code;
    rows.push({
      code,
      nameTh,
      nameEn: readText(item, ["health_service_name_en", "name_en", "nameEn"]),
      legacy5DigitCode: readText(item, ["legacy_5digit_code", "legacy5DigitCode"]),
      legacy9DigitCode: readText(item, ["legacy_9digit_code", "legacy9DigitCode"]),
      villageNo: readText(item, ["village_no", "villageNo"]),
      subdistrictCode:
        readText(item, ["subdistrict_code", "subdistrictCode"]) ??
        (subdistrictObj ? readText(subdistrictObj, ["subdistrict_code", "code"]) : null),
      subdistrictNameTh:
        readText(item, ["subdistrict_name_th", "subdistrictNameTh"]) ??
        (subdistrictObj ? readText(subdistrictObj, ["subdistrict_name_th", "name_th"]) : null),
      districtCode:
        readText(item, ["district_code", "districtCode"]) ??
        (districtObj ? readText(districtObj, ["district_code", "code"]) : null),
      provinceCode:
        readText(item, ["province_code", "provinceCode"]) ??
        (provinceObj ? readText(provinceObj, ["province_code", "code"]) : null),
      healthServiceTypeId:
        readText(item, ["health_service_type_id"]) ??
        (typeObj ? readText(typeObj, ["id", "code"]) : null),
      healthServiceTypeNameTh:
        readText(item, ["health_service_type_name_th"]) ??
        (typeObj ? readText(typeObj, ["name_th", "label"]) : null),
      serviceAreasJson: Array.isArray(item.service_areas)
        ? JSON.stringify(item.service_areas)
        : "[]",
    });
  }
  return rows;
}

export function normalizeGenericLookups(payload: unknown): NormalizedGenericLookup[] {
  const rows: NormalizedGenericLookup[] = [];
  for (const item of extractArrayPayload(payload)) {
    const code = readNonEmptyText(item, ["id", "code", "course_key", "key"]);
    if (!code) {
      continue;
    }
    const nameTh =
      readNonEmptyText(item, ["name_th", "nameTh", "label", "title", "name", "course_name_th"]) ??
      code;
    rows.push({
      code,
      nameTh,
      nameEn: readText(item, ["name_en", "nameEn"]),
      label: readText(item, ["label"]),
      rawJson: JSON.stringify(item),
    });
  }
  return rows;
}

export interface NormalizedFamilyMember {
  citizenId: string | null;
  prefixId: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  gender: string | null;
  birthDate: string | null;
  occupationId: string | null;
  educationId: string | null;
  bloodType: string | null;
  isSameAddress: number | null;
  addressNumber: string | null;
  alley: string | null;
  street: string | null;
  villageNo: string | null;
  villageName: string | null;
  provinceId: string | null;
  districtId: string | null;
  subdistrictId: string | null;
  postalCode: string | null;
}

export interface NormalizedChildMember extends NormalizedFamilyMember {
  orderOfChildren: number;
}

export interface NormalizedOfficialPosition {
  positionId: string | null;
  customTitle: string | null;
  recordId: string | null;
  nameTh: string | null;
  legacyCode: string | null;
}

export interface NormalizedSpecialSkill {
  skillId: string | null;
  customSkill: string | null;
}

export interface NormalizedClubPosition {
  clubPositionId: string | null;
  appointedLevel: string | null;
  termStartYear: string | null;
  termEndYear: string | null;
  appointedDate: string | null;
  imagePath: string | null;
  certificatePath: string | null;
}

export interface NormalizedTraining {
  recordId: string | null;
  courseId: string | null;
  courseNameTh: string | null;
  legacyCode: string | null;
  trainedYear: string | null;
  topic: string | null;
  channel: string | null;
  elearningCourseKey: string | null;
}

export interface NormalizedElearningCourse {
  courseKey: string;
  label: string | null;
  note: string | null;
  selectableUntil: string | null;
  curriculumId: string | null;
  completed: number | null;
  completedAt: string | null;
  completedLessons: number | null;
  totalLessons: number | null;
}

export interface NormalizedVolunteerProfile {
  osmId: string;
  osmCode: string | null;
  citizenId: string | null;
  prefixId: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  profileImage: string | null;
  gender: string | null;
  osmYear: string | null;
  osmRegisteredDate: string | null;
  birthDate: string | null;
  maritalStatus: string | null;
  numberOfChildren: number | null;
  occupationId: string | null;
  educationId: string | null;
  bloodType: string | null;
  healthServiceId: string | null;
  bankId: string | null;
  bankAccountNumber: string | null;
  volunteerStatus: string | null;
  isSmartphoneOwner: number | null;
  addressNumber: string | null;
  alley: string | null;
  street: string | null;
  villageNo: string | null;
  villageName: string | null;
  villageCode: string | null;
  provinceId: string;
  districtId: string;
  subdistrictId: string | null;
  postalCode: string | null;
  isActive: number | null;
  approvalStatus: string | null;
  osmStatus: string | null;
  osmShowbbody: string | null;
  newRegistrationAllowanceStatus: string | null;
  sourceCreatedAt: string | null;
  sourceUpdatedAt: string | null;
  approvalDate: string | null;
  createdByJson: string | null;
  updatedByJson: string | null;
  approvedByJson: string | null;
  elearningMetaJson: string | null;
  unexpectedFields: string[];
  spouse: NormalizedFamilyMember | null;
  children: NormalizedChildMember[];
  officialPositions: NormalizedOfficialPosition[];
  specialSkills: NormalizedSpecialSkill[];
  clubPositions: NormalizedClubPosition[];
  trainings: NormalizedTraining[];
  elearningCourses: NormalizedElearningCourse[];
}

export type ProfileNormalizationResult =
  | { ok: true; profile: NormalizedVolunteerProfile }
  | { ok: false; errorCode: "INVALID_PROFILE_PAYLOAD" | "SCOPE_MISMATCH" | "OSM_ID_MISMATCH" };

function normalizeFamilyMember(record: JsonRecord): NormalizedFamilyMember {
  return {
    citizenId: readText(record, ["citizen_id", "citizenId"]),
    prefixId: readText(record, ["prefix_id", "prefixId"]),
    firstName: readText(record, ["first_name", "firstName"]),
    lastName: readText(record, ["last_name", "lastName"]),
    phone: readText(record, ["phone"]),
    gender: readText(record, ["gender"]),
    birthDate: readText(record, ["birth_date", "birthDate"]),
    occupationId: readText(record, ["occupation_id", "occupationId"]),
    educationId: readText(record, ["education_id", "educationId"]),
    bloodType: readText(record, ["blood_type", "bloodType"]),
    isSameAddress: readBooleanInt(record, ["is_same_address", "isSameAddress", "same_address"]),
    addressNumber: readText(record, ["address_number", "addressNumber"]),
    alley: readText(record, ["alley", "alley_name", "soi"]),
    street: readText(record, ["street", "street_name", "road"]),
    villageNo: readText(record, ["village_no", "villageNo"]),
    villageName: readText(record, ["village_name", "villageName"]),
    provinceId: readText(record, ["province_id", "provinceId", "province_code", "provinceCode"]),
    districtId: readText(record, ["district_id", "districtId", "district_code", "districtCode"]),
    subdistrictId: readText(record, [
      "subdistrict_id",
      "subdistrictId",
      "subdistrict_code",
      "subdistrictCode",
    ]),
    postalCode: readText(record, ["postal_code", "postalCode"]),
  };
}

function readRecordArray(record: JsonRecord, keys: readonly string[]): JsonRecord[] {
  for (const key of keys) {
    const val = record[key];
    if (Array.isArray(val)) {
      return val.filter(isRecord);
    }
  }
  return [];
}

function extractActorMetadataJson(
  record: JsonRecord,
  baseKeys: readonly string[],
  flatPrefix: "created_by" | "updated_by" | "approval_by",
): string | null {
  for (const key of baseKeys) {
    const val = record[key];
    if (isRecord(val)) {
      return JSON.stringify(val);
    }
  }

  const id = readText(record, baseKeys);
  const name = readText(record, [`${flatPrefix}_name`]);
  const positionName = readText(record, [`${flatPrefix}_position_name`]);
  const scopeLabel = readText(record, [`${flatPrefix}_scope_label`]);
  const scopeLevel = readText(record, [`${flatPrefix}_scope_level`]);

  const actor: JsonRecord = {};
  if (id !== null) actor.id = id;
  if (name !== null) actor.name = name;
  if (positionName !== null) actor.position_name = positionName;
  if (scopeLabel !== null) actor.scope_label = scopeLabel;
  if (scopeLevel !== null) actor.scope_level = scopeLevel;

  if (Object.keys(actor).length > 0) {
    return JSON.stringify(actor);
  }

  return readJsonOrNull(record, baseKeys);
}

function extractElearning(record: JsonRecord): {
  metaJson: string | null;
  courses: NormalizedElearningCourse[];
} {
  const rawElearning = record.elearning ?? record.elearning_trainings;
  let rawCourses: JsonRecord[] = [];
  let metaJson: string | null = null;

  if (isRecord(rawElearning)) {
    if (Array.isArray(rawElearning.courses)) {
      rawCourses = rawElearning.courses.filter(isRecord);
    }
    const metaCopy: JsonRecord = {};
    for (const [k, v] of Object.entries(rawElearning)) {
      if (k !== "courses") {
        metaCopy[k] = v;
      }
    }
    if (Object.keys(metaCopy).length > 0) {
      metaJson = JSON.stringify(metaCopy);
    }
  } else if (Array.isArray(rawElearning)) {
    rawCourses = rawElearning.filter(isRecord);
  }

  if (rawCourses.length === 0) {
    rawCourses = readRecordArray(record, [
      "elearning_courses",
      "elearningCourses",
      "elearning_trainings",
    ]);
  }

  const seenKeys = new Set<string>();
  const courses: NormalizedElearningCourse[] = [];
  for (let i = 0; i < rawCourses.length; i += 1) {
    const item = rawCourses[i]!;
    const rawKey =
      readNonEmptyText(item, ["course_key", "courseKey", "key", "id", "curriculum_id"]) ??
      `course-${i + 1}`;
    if (seenKeys.has(rawKey)) {
      continue;
    }
    seenKeys.add(rawKey);
    courses.push({
      courseKey: rawKey,
      label: readText(item, ["label", "name_th", "title"]),
      note: readText(item, ["note"]),
      selectableUntil: readText(item, ["selectable_until", "selectableUntil"]),
      curriculumId: readText(item, ["curriculum_id", "curriculumId"]),
      completed: readBooleanInt(item, ["completed", "is_completed"]),
      completedAt: readText(item, ["completed_at", "completedAt"]),
      completedLessons: readInteger(item, ["completed_lessons", "completedLessons"]),
      totalLessons: readInteger(item, ["total_lessons", "totalLessons"]),
    });
  }

  return { metaJson, courses };
}

export function normalizeVolunteerProfile(
  payload: unknown,
  expectedOsmId: string,
  assignmentUpdatedAt: string | null,
): ProfileNormalizationResult {
  const record = unwrapDataObject(payload);
  if (!record) {
    return { ok: false, errorCode: "INVALID_PROFILE_PAYLOAD" };
  }

  if (!isWithinGeographicScope5406(record)) {
    return { ok: false, errorCode: "SCOPE_MISMATCH" };
  }

  const payloadOsmId = readNonEmptyText(record, ["id", "osm_id", "osmId"]);
  if (payloadOsmId !== null && payloadOsmId !== expectedOsmId) {
    return { ok: false, errorCode: "OSM_ID_MISMATCH" };
  }
  const osmId = payloadOsmId ?? expectedOsmId;
  if (!osmId) {
    return { ok: false, errorCode: "INVALID_PROFILE_PAYLOAD" };
  }

  const unexpectedFields = Object.keys(record)
    .filter((key) => !KNOWN_PROFILE_TOP_LEVEL_KEYS.has(key))
    .sort()
    .slice(0, 50);

  const spouseRaw = isRecord(record.spouse) ? record.spouse : null;
  const spouse = spouseRaw ? normalizeFamilyMember(spouseRaw) : null;

  // Normalize children: null -> []
  const rawChildren = Array.isArray(record.children) ? record.children.filter(isRecord) : [];
  const usedOrders = new Set<number>();
  const children: NormalizedChildMember[] = rawChildren.map((child, idx) => {
    let order = readInteger(child, ["order_of_children", "orderOfChildren"]) ?? idx + 1;
    while (usedOrders.has(order)) {
      order += 1;
    }
    usedOrders.add(order);
    return {
      orderOfChildren: order,
      ...normalizeFamilyMember(child),
    };
  });

  const officialPositions: NormalizedOfficialPosition[] = readRecordArray(record, [
    "official_positions",
    "officialPositions",
  ]).map((item) => ({
    positionId: readText(item, ["position_id", "positionId", "id"]),
    customTitle: readText(item, ["custom_title", "customTitle"]),
    recordId: readText(item, ["record_id", "recordId"]),
    nameTh: readText(item, ["name_th", "nameTh"]),
    legacyCode: readText(item, ["legacy_code", "legacyCode"]),
  }));

  const specialSkills: NormalizedSpecialSkill[] = readRecordArray(record, [
    "special_skills",
    "specialSkills",
  ]).map((item) => ({
    skillId: readText(item, ["skill_id", "skillId", "id"]),
    customSkill: readText(item, ["custom_skill", "customSkill"]),
  }));

  const clubPositions: NormalizedClubPosition[] = readRecordArray(record, [
    "club_positions",
    "clubPositions",
  ]).map((item) => ({
    clubPositionId: readText(item, ["club_position_id", "clubPositionId", "id"]),
    appointedLevel: readText(item, ["appointed_level", "appointedLevel"]),
    termStartYear: readText(item, ["term_start_year", "termStartYear"]),
    termEndYear: readText(item, ["term_end_year", "termEndYear"]),
    appointedDate: readText(item, ["appointed_date", "appointedDate"]),
    imagePath: readText(item, ["image_path", "imagePath"]),
    certificatePath: readText(item, ["certificate_path", "certificatePath"]),
  }));

  const trainings: NormalizedTraining[] = readRecordArray(record, ["trainings"]).map((item) => ({
    recordId: readText(item, ["record_id", "recordId", "id"]),
    courseId: readText(item, ["course_id", "courseId"]),
    courseNameTh: readText(item, ["course_name_th", "courseNameTh"]),
    legacyCode: readText(item, ["legacy_code", "legacyCode"]),
    trainedYear: readText(item, ["trained_year", "trainedYear"]),
    topic: readText(item, ["topic"]),
    channel: readText(item, ["channel"]),
    elearningCourseKey: readText(item, ["elearning_course_key", "elearningCourseKey"]),
  }));

  const { metaJson: elearningMetaJson, courses: elearningCourses } = extractElearning(record);

  const detailUpdatedAt = readNonEmptyText(record, ["updated_at", "updatedAt"]);

  return {
    ok: true,
    profile: {
      osmId,
      osmCode: readText(record, ["osm_code", "osmCode"]),
      citizenId: readText(record, ["citizen_id", "citizenId"]),
      prefixId: readText(record, ["prefix_id", "prefixId"]),
      firstName: readText(record, ["first_name", "firstName"]),
      lastName: readText(record, ["last_name", "lastName"]),
      fullName: readText(record, ["full_name", "fullName"]),
      phone: readText(record, ["phone"]),
      email: readText(record, ["email"]),
      profileImage: readText(record, ["profile_image", "profileImage"]),
      gender: readText(record, ["gender"]),
      osmYear: readText(record, ["osm_year", "osmYear"]),
      osmRegisteredDate: readText(record, ["osm_registered_date", "osmRegisteredDate"]),
      birthDate: readText(record, ["birth_date", "birthDate"]),
      maritalStatus: readText(record, ["marital_status", "maritalStatus"]),
      numberOfChildren: readInteger(record, ["number_of_children", "numberOfChildren"]),
      occupationId: readText(record, ["occupation_id", "occupationId"]),
      educationId: readText(record, ["education_id", "educationId"]),
      bloodType: readText(record, ["blood_type", "bloodType"]),
      healthServiceId: readText(record, ["health_service_id", "healthServiceId"]),
      bankId: readText(record, ["bank_id", "bankId"]),
      bankAccountNumber: readText(record, ["bank_account_number", "bankAccountNumber"]),
      volunteerStatus: readText(record, ["volunteer_status", "volunteerStatus"]),
      isSmartphoneOwner: readBooleanInt(record, ["is_smartphone_owner", "isSmartphoneOwner"]),
      addressNumber: readText(record, ["address_number", "addressNumber"]),
      alley: readText(record, ["alley", "alley_name", "soi"]),
      street: readText(record, ["street", "street_name", "road"]),
      villageNo: readText(record, ["village_no", "villageNo"]),
      villageName: readText(record, ["village_name", "villageName"]),
      villageCode: readText(record, ["village_code", "villageCode"]),
      provinceId: SONG_GEOGRAPHIC_SCOPE.provinceCode,
      districtId: SONG_GEOGRAPHIC_SCOPE.districtCode,
      subdistrictId: readText(record, [
        "subdistrict_id",
        "subdistrictId",
        "subdistrict_code",
        "subdistrictCode",
      ]),
      postalCode: readText(record, ["postal_code", "postalCode"]),
      isActive: readBooleanInt(record, ["is_active", "isActive"]),
      approvalStatus: readText(record, ["approval_status", "approvalStatus"]),
      osmStatus: readText(record, ["osm_status", "osmStatus"]),
      osmShowbbody: readText(record, ["osm_showbbody", "osmShowbbody", "showbody"]),
      newRegistrationAllowanceStatus: readText(record, [
        "new_registration_allowance_status",
        "newRegistrationAllowanceStatus",
      ]),
      sourceCreatedAt: readText(record, ["created_at", "createdAt"]),
      sourceUpdatedAt: assignmentUpdatedAt ?? detailUpdatedAt,
      approvalDate: readText(record, ["approval_date", "approvalDate"]),
      createdByJson: extractActorMetadataJson(record, ["created_by", "createdBy"], "created_by"),
      updatedByJson: extractActorMetadataJson(record, ["updated_by", "updatedBy"], "updated_by"),
      approvedByJson: extractActorMetadataJson(
        record,
        ["approval_by", "approved_by", "approvedBy"],
        "approval_by",
      ),
      elearningMetaJson,
      unexpectedFields,
      spouse,
      children,
      officialPositions,
      specialSkills,
      clubPositions,
      trainings,
      elearningCourses,
    },
  };
}

/**
 * The data that a Basic Record keeps. It names every field, so that one added later is left out until
 * someone decides to keep it.
 */
export function toBasicRecord(profile: NormalizedVolunteerProfile): NormalizedVolunteerProfile {
  return {
    osmId: profile.osmId,
    osmCode: profile.osmCode,
    citizenId: profile.citizenId,
    prefixId: profile.prefixId,
    firstName: profile.firstName,
    lastName: profile.lastName,
    fullName: profile.fullName,
    birthDate: profile.birthDate,
    osmYear: profile.osmYear,
    osmRegisteredDate: profile.osmRegisteredDate,
    healthServiceId: profile.healthServiceId,
    villageNo: profile.villageNo,
    villageName: profile.villageName,
    villageCode: profile.villageCode,
    provinceId: profile.provinceId,
    districtId: profile.districtId,
    subdistrictId: profile.subdistrictId,
    isActive: profile.isActive,
    approvalStatus: profile.approvalStatus,
    osmStatus: profile.osmStatus,
    approvalDate: profile.approvalDate,
    sourceCreatedAt: profile.sourceCreatedAt,
    sourceUpdatedAt: profile.sourceUpdatedAt,
    unexpectedFields: profile.unexpectedFields,
    officialPositions: profile.officialPositions,
    specialSkills: profile.specialSkills,
    clubPositions: profile.clubPositions.map((position) => ({
      ...position,
      imagePath: null,
      certificatePath: null,
    })),
    trainings: profile.trainings,
    elearningCourses: profile.elearningCourses,
    // Not kept
    phone: null,
    email: null,
    profileImage: null,
    gender: null,
    maritalStatus: null,
    numberOfChildren: null,
    occupationId: null,
    educationId: null,
    bloodType: null,
    bankId: null,
    bankAccountNumber: null,
    volunteerStatus: null,
    isSmartphoneOwner: null,
    addressNumber: null,
    alley: null,
    street: null,
    postalCode: null,
    osmShowbbody: null,
    newRegistrationAllowanceStatus: null,
    createdByJson: null,
    updatedByJson: null,
    approvedByJson: null,
    elearningMetaJson: null,
    spouse: null,
    children: [],
  };
}
