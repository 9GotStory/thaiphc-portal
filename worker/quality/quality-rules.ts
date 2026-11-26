import {
  getQualityRuleDefinition,
  type QualityRuleCode,
  type QualityRuleSection,
  type QualitySeverity,
} from "../../shared/contracts.ts";
import type {
  NormalizedChildMember,
  NormalizedFamilyMember,
  NormalizedTraining,
  NormalizedVolunteerProfile,
} from "../sync/profile-normalizer.ts";

export type QualityDefectReason =
  | "MISSING_OR_PLACEHOLDER"
  | "MISSING_VALUE"
  | "INVALID_FORMAT"
  | "INVALID_CHECKSUM"
  | "INVALID_PHONE_FORMAT"
  | "INVALID_DATE"
  | "FUTURE_DATE"
  | "INVALID_POSTAL_CODE"
  | "INVALID_DUMMY_VALUE"
  | "BLOOD_TYPE_OTHER"
  | "NON_ACTIVE_VOLUNTEER_STATUS"
  | "MARRIED_WITHOUT_SPOUSE"
  | "CHILDREN_LIST_EMPTY"
  | "CHILDREN_COUNT_MISMATCH"
  | "TRAININGS_LIST_EMPTY";

export interface EvaluatedQualityDefect {
  ruleCode: QualityRuleCode;
  severity: QualitySeverity;
  section: QualityRuleSection;
  fieldName: string;
  labelTh: string;
  defectReason: QualityDefectReason;
}

export type QualityEvaluatableProfile = Pick<
  NormalizedVolunteerProfile,
  | "citizenId"
  | "prefixId"
  | "firstName"
  | "lastName"
  | "phone"
  | "gender"
  | "birthDate"
  | "maritalStatus"
  | "numberOfChildren"
  | "volunteerStatus"
  | "occupationId"
  | "educationId"
  | "bloodType"
  | "isSmartphoneOwner"
  | "addressNumber"
  | "villageNo"
  | "subdistrictId"
  | "postalCode"
  | "healthServiceId"
  | "osmShowbbody"
  | "bankId"
  | "bankAccountNumber"
  | "spouse"
  | "children"
  | "trainings"
> & {
  provinceId: string | null;
  districtId: string | null;
  // Explicitly excluded optional/derivable fields may exist on the profile and are ignored:
  // villageName, email, alley, street, profileImage
};

const PLACEHOLDER_TOKENS = new Set<string>([
  "unknown",
  "none",
  "null",
  "n/a",
  "na",
  "n.a.",
  "undefined",
  "nil",
  "ไม่มี",
  "ไม่ระบุ",
  "ไม่ทราบ",
]);

const PUNCTUATION_ONLY_RE = /^[-–—_./\\*#?]+$/;
const ALL_ZEROS_RE = /^0+$/;
const THAI_CITIZEN_ID_RE = /^\d{13}$/;
const THAI_PHONE_RE = /^0\d{8,9}$/;
const DUMMY_PHONE_RE = /^(?:0(\d)\1{7,8}|0\d(\d)\2{7})$/;
const THAI_POSTAL_CODE_RE = /^\d{5}$/;
const DUMMY_POSTAL_CODE_RE = /^(\d)\1{4}$/;
const DUMMY_REPEATED_DIGITS_RE = /^(\d)\1{3,}$/;
const ISO_DATE_STRICT_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;

const ALLOWANCE_ELIGIBLE_SHOWBBODY = new Set<string>(["1", "2"]);
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

export function isPlaceholderOrEmpty(value: string | null | undefined): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return true;
  }
  if (PUNCTUATION_ONLY_RE.test(trimmed)) {
    return true;
  }
  if (ALL_ZEROS_RE.test(trimmed)) {
    return true;
  }
  return PLACEHOLDER_TOKENS.has(trimmed.toLowerCase());
}

/**
 * Official Thai 13-digit National ID mod-11 checksum validation.
 */
export function isValidThaiCitizenId(raw: string): boolean {
  const trimmed = raw.trim();
  if (!THAI_CITIZEN_ID_RE.test(trimmed)) {
    return false;
  }
  if (ALL_ZEROS_RE.test(trimmed)) {
    return false;
  }

  let weightedSum = 0;
  for (let i = 0; i < 12; i += 1) {
    weightedSum += (trimmed.charCodeAt(i) - 48) * (13 - i);
  }
  const expectedCheckDigit = (11 - (weightedSum % 11)) % 10;
  const actualCheckDigit = trimmed.charCodeAt(12) - 48;
  return actualCheckDigit === expectedCheckDigit;
}

export function isValidThaiPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (!THAI_PHONE_RE.test(trimmed)) {
    return false;
  }
  if (ALL_ZEROS_RE.test(trimmed) || DUMMY_PHONE_RE.test(trimmed)) {
    return false;
  }
  return true;
}

export function isValidThaiPostalCode(raw: string): boolean {
  const trimmed = raw.trim();
  if (!THAI_POSTAL_CODE_RE.test(trimmed)) {
    return false;
  }
  if (ALL_ZEROS_RE.test(trimmed) || DUMMY_POSTAL_CODE_RE.test(trimmed)) {
    return false;
  }
  return true;
}

function formatBangkokIsoDate(nowMs: number): string {
  const bangkokDate = new Date(nowMs + BANGKOK_OFFSET_MS);
  const year = bangkokDate.getUTCFullYear();
  const month = String(bangkokDate.getUTCMonth() + 1).padStart(2, "0");
  const day = String(bangkokDate.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function validateBirthDate(
  raw: string,
  referenceNowMs: number,
): "VALID" | "INVALID_DATE" | "FUTURE_DATE" {
  const trimmed = raw.trim();
  const match = ISO_DATE_STRICT_RE.exec(trimmed);
  if (!match) {
    return "INVALID_DATE";
  }

  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);

  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
    return "INVALID_DATE";
  }

  const constructed = new Date(Date.UTC(year, month - 1, day));
  if (
    constructed.getUTCFullYear() !== year ||
    constructed.getUTCMonth() !== month - 1 ||
    constructed.getUTCDate() !== day
  ) {
    return "INVALID_DATE";
  }

  const isoDate = `${match[1]!}-${match[2]!}-${match[3]!}`;
  const todayBangkok = formatBangkokIsoDate(referenceNowMs);
  if (isoDate > todayBangkok) {
    return "FUTURE_DATE";
  }

  return "VALID";
}

function hasSpouseRecord(spouse: NormalizedFamilyMember | null): boolean {
  if (!spouse) {
    return false;
  }
  return (
    !isPlaceholderOrEmpty(spouse.firstName) ||
    !isPlaceholderOrEmpty(spouse.lastName) ||
    !isPlaceholderOrEmpty(spouse.citizenId)
  );
}

function createDefect(
  ruleCode: QualityRuleCode,
  defectReason: QualityDefectReason,
): EvaluatedQualityDefect {
  const def = getQualityRuleDefinition(ruleCode);
  return {
    ruleCode: def.ruleCode,
    severity: def.severity,
    section: def.section,
    fieldName: def.fieldName,
    labelTh: def.labelTh,
    defectReason,
  };
}

function checkRequiredText(
  defects: EvaluatedQualityDefect[],
  ruleCode: QualityRuleCode,
  value: string | null | undefined,
): void {
  if (isPlaceholderOrEmpty(value)) {
    defects.push(createDefect(ruleCode, "MISSING_OR_PLACEHOLDER"));
  }
}

export function evaluateVolunteerQuality(
  profile: QualityEvaluatableProfile,
  referenceNowMs: number = Date.now(),
): EvaluatedQualityDefect[] {
  const defects: EvaluatedQualityDefect[] = [];

  // 1. citizen_id (required + 13-digit Thai mod-11 checksum)
  if (isPlaceholderOrEmpty(profile.citizenId)) {
    defects.push(createDefect("CRITICAL_CITIZEN_ID", "MISSING_OR_PLACEHOLDER"));
  } else if (!THAI_CITIZEN_ID_RE.test(profile.citizenId!.trim())) {
    defects.push(createDefect("CRITICAL_CITIZEN_ID", "INVALID_FORMAT"));
  } else if (!isValidThaiCitizenId(profile.citizenId!)) {
    defects.push(createDefect("CRITICAL_CITIZEN_ID", "INVALID_CHECKSUM"));
  }

  // 2–4. prefix_id, first_name, last_name
  checkRequiredText(defects, "CRITICAL_PREFIX_ID", profile.prefixId);
  checkRequiredText(defects, "CRITICAL_FIRST_NAME", profile.firstName);
  checkRequiredText(defects, "CRITICAL_LAST_NAME", profile.lastName);

  // 5. phone (required + 9–10 digits starting with 0, non-dummy)
  if (isPlaceholderOrEmpty(profile.phone)) {
    defects.push(createDefect("CRITICAL_PHONE", "MISSING_OR_PLACEHOLDER"));
  } else if (!isValidThaiPhone(profile.phone!)) {
    defects.push(createDefect("CRITICAL_PHONE", "INVALID_PHONE_FORMAT"));
  }

  // 6. gender
  checkRequiredText(defects, "CRITICAL_GENDER", profile.gender);

  // 7. birth_date (required + valid calendar non-future date)
  if (isPlaceholderOrEmpty(profile.birthDate)) {
    defects.push(createDefect("CRITICAL_BIRTH_DATE", "MISSING_OR_PLACEHOLDER"));
  } else {
    const birthDateStatus = validateBirthDate(profile.birthDate!, referenceNowMs);
    if (birthDateStatus !== "VALID") {
      defects.push(createDefect("CRITICAL_BIRTH_DATE", birthDateStatus));
    }
  }

  // 8–12. marital_status, volunteer_status, occupation_id, education_id, blood_type (non-empty and not "unknown")
  checkRequiredText(defects, "CRITICAL_MARITAL_STATUS", profile.maritalStatus);
  checkRequiredText(defects, "CRITICAL_VOLUNTEER_STATUS", profile.volunteerStatus);
  checkRequiredText(defects, "CRITICAL_OCCUPATION_ID", profile.occupationId);
  checkRequiredText(defects, "CRITICAL_EDUCATION_ID", profile.educationId);
  checkRequiredText(defects, "CRITICAL_BLOOD_TYPE", profile.bloodType);

  // 13. is_smartphone_owner (must be non-null; 0/false is valid)
  if (profile.isSmartphoneOwner === null || profile.isSmartphoneOwner === undefined) {
    defects.push(createDefect("CRITICAL_IS_SMARTPHONE_OWNER", "MISSING_VALUE"));
  }

  // 14–18. address_number, village_no, province_id, district_id, subdistrict_id
  checkRequiredText(defects, "CRITICAL_ADDRESS_NUMBER", profile.addressNumber);
  checkRequiredText(defects, "CRITICAL_VILLAGE_NO", profile.villageNo);
  checkRequiredText(defects, "CRITICAL_PROVINCE_ID", profile.provinceId);
  checkRequiredText(defects, "CRITICAL_DISTRICT_ID", profile.districtId);
  checkRequiredText(defects, "CRITICAL_SUBDISTRICT_ID", profile.subdistrictId);

  // 19. postal_code (required + 5 ASCII digits, non-dummy)
  if (isPlaceholderOrEmpty(profile.postalCode)) {
    defects.push(createDefect("CRITICAL_POSTAL_CODE", "MISSING_OR_PLACEHOLDER"));
  } else if (!isValidThaiPostalCode(profile.postalCode!)) {
    defects.push(createDefect("CRITICAL_POSTAL_CODE", "INVALID_POSTAL_CODE"));
  }

  // 20. health_service_id
  checkRequiredText(defects, "CRITICAL_HEALTH_SERVICE_ID", profile.healthServiceId);

  // 21–22. Allowance-eligible (osm_showbbody in "1", "2") bank_id & bank_account_number
  const showbbody = profile.osmShowbbody?.trim() ?? "";
  if (ALLOWANCE_ELIGIBLE_SHOWBBODY.has(showbbody)) {
    checkRequiredText(defects, "CRITICAL_BANK_ID", profile.bankId);
    if (isPlaceholderOrEmpty(profile.bankAccountNumber)) {
      defects.push(createDefect("CRITICAL_BANK_ACCOUNT_NUMBER", "MISSING_OR_PLACEHOLDER"));
    } else if (DUMMY_REPEATED_DIGITS_RE.test(profile.bankAccountNumber!.trim())) {
      defects.push(createDefect("CRITICAL_BANK_ACCOUNT_NUMBER", "INVALID_DUMMY_VALUE"));
    }
  }

  // Warning 1: blood_type = "other" (non-standard migrated value; empty/"unknown" is CRITICAL above)
  if (
    !isPlaceholderOrEmpty(profile.bloodType) &&
    profile.bloodType!.trim().toLowerCase() === "other"
  ) {
    defects.push(createDefect("WARNING_BLOOD_TYPE_OTHER", "BLOOD_TYPE_OTHER"));
  }

  // Warning 2: volunteer_status on an active approved volunteer is not "already_volunteer"
  if (
    !isPlaceholderOrEmpty(profile.volunteerStatus) &&
    profile.volunteerStatus!.trim().toLowerCase() !== "already_volunteer"
  ) {
    defects.push(createDefect("WARNING_VOLUNTEER_STATUS_MISMATCH", "NON_ACTIVE_VOLUNTEER_STATUS"));
  }

  // Warning 3: marital_status = "married" without spouse
  if (
    profile.maritalStatus?.trim().toLowerCase() === "married" &&
    !hasSpouseRecord(profile.spouse)
  ) {
    defects.push(createDefect("WARNING_SPOUSE_MISSING", "MARRIED_WITHOUT_SPOUSE"));
  }

  // Warning 2: number_of_children > 0 with empty or mismatched children list
  const declaredChildren = profile.numberOfChildren ?? 0;
  const children: readonly NormalizedChildMember[] = profile.children ?? [];
  if (declaredChildren > 0) {
    if (children.length === 0) {
      defects.push(createDefect("WARNING_CHILDREN_MISMATCH", "CHILDREN_LIST_EMPTY"));
    } else if (children.length !== declaredChildren) {
      defects.push(createDefect("WARNING_CHILDREN_MISMATCH", "CHILDREN_COUNT_MISMATCH"));
    }
  }

  // Warning 3: empty trainings
  const trainings: readonly NormalizedTraining[] = profile.trainings ?? [];
  if (trainings.length === 0) {
    defects.push(createDefect("WARNING_TRAININGS_EMPTY", "TRAININGS_LIST_EMPTY"));
  }

  return defects;
}
