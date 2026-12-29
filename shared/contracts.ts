export type AppEnvironment = "local" | "staging" | "production";

export type AuthMode = "cloudflare_access" | "local_dev";

/** The only list of allowed action types: the database accepts any text (ADR-0005). */
export type AuditActionType =
  | "SYNC_START"
  | "SYNC_COMPLETE"
  | "SYNC_PAUSE"
  | "SYNC_AUTO_PAUSE"
  | "SYNC_FAIL"
  | "SYNC_TAKEOVER"
  | "PROFILE_VIEW"
  | "CITIZEN_ID_SEARCH"
  | "PII_REVEAL"
  | "EXPORT_SAFE"
  | "EXPORT_FULL"
  | "NOTE_UPSERT"
  | "RETIREMENT_REASON_RECORD"
  | "GATE0_PROBE";

export interface GeographicScopeInfo {
  provinceCode: "54";
  provinceNameTh: "แพร่";
  districtCode: "5406";
  districtNameTh: "สอง";
}

export const SONG_GEOGRAPHIC_SCOPE: GeographicScopeInfo = {
  provinceCode: "54",
  provinceNameTh: "แพร่",
  districtCode: "5406",
  districtNameTh: "สอง",
};

export interface SongSubdistrictInfo {
  code: "540601" | "540602" | "540603" | "540604" | "540605" | "540606" | "540607" | "540608";
  nameTh: string;
  nameEn: string;
}

export const SONG_SUBDISTRICTS: readonly SongSubdistrictInfo[] = [
  { code: "540601", nameTh: "บ้านหนุน", nameEn: "Ban Nun" },
  { code: "540602", nameTh: "บ้านกลาง", nameEn: "Ban Klang" },
  { code: "540603", nameTh: "ห้วยหม้าย", nameEn: "Huai Mai" },
  { code: "540604", nameTh: "ทุ่งน้าว", nameEn: "Thung Nao" },
  { code: "540605", nameTh: "หัวเมือง", nameEn: "Hua Mueang" },
  { code: "540606", nameTh: "สะเอียบ", nameEn: "Sa-iap" },
  { code: "540607", nameTh: "แดนชุมพล", nameEn: "Daen Chumphon" },
  { code: "540608", nameTh: "เตาปูน", nameEn: "Tao Pun" },
] as const;

const SONG_SUBDISTRICT_CODE_SET = new Set<string>(SONG_SUBDISTRICTS.map((s) => s.code));

export function isValidSongSubdistrictCode(code: string): code is SongSubdistrictInfo["code"] {
  return SONG_SUBDISTRICT_CODE_SET.has(code);
}

export function getSongSubdistrictLabel(code: string | null | undefined): string | null {
  if (!code) {
    return null;
  }
  const found = SONG_SUBDISTRICTS.find((s) => s.code === code);
  return found ? `${found.code} ${found.nameTh}` : code;
}

export interface OperatorSessionResponse {
  operator: {
    email: string;
    authMode: AuthMode;
  };
  environment: {
    appEnv: AppEnvironment;
    geographicScope: GeographicScopeInfo;
    gate0ProbeEnabled: boolean;
  };
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    /** Set when a limit was reached: the earliest time at which another attempt succeeds. */
    retryAtUtc?: string;
  };
}

export interface Gate0StepDiagnostic {
  ok: boolean;
  httpStatus: number | null;
  latencyMs: number;
  responseBytes: number;
  errorCode: string | null;
}

export interface Gate0LoginDiagnostic extends Gate0StepDiagnostic {
  hasAccessToken: boolean;
  hasRefreshToken: boolean;
  expiresInSeconds: number | null;
}

export interface Gate0AssignmentsDiagnostic extends Gate0StepDiagnostic {
  returnedCount: number;
  reportedTotal: number | null;
  inScopeCount: number;
  outOfScopeCount: number;
  sampleProfileAvailable: boolean;
}

export interface Gate0ProfileSchemaChecks {
  hasCoreIdentity: boolean;
  withinGeographicScope5406: boolean;
  hasSpouseField: boolean;
  hasChildrenField: boolean;
  hasOfficialPositionsField: boolean;
  hasSpecialSkillsField: boolean;
  hasClubPositionsField: boolean;
  hasTrainingsField: boolean;
  hasElearningField: boolean;
  unexpectedTopLevelKeys: string[];
}

export interface Gate0SingleProfileDiagnostic extends Gate0StepDiagnostic {
  schemaChecks: Gate0ProfileSchemaChecks | null;
}

export interface Gate0ProbeReport {
  executedAtUtc: string;
  overallStatus: "PASS" | "FAIL";
  goNoGoRecommendation: "GO_CANDIDATE" | "NO_GO";
  upstreamOrigin: "https://api-thaiphc.hss.moph.go.th";
  readOnlyEnforced: true;
  redirectsDisabled: true;
  totalLatencyMs: number;
  subrequestCount: number;
  steps: {
    login: Gate0LoginDiagnostic;
    assignments: Gate0AssignmentsDiagnostic;
    singleProfile: Gate0SingleProfileDiagnostic;
  };
}

export type SyncMode = "INCREMENTAL" | "SUBDISTRICT_REFRESH" | "FULL_REFRESH";

export type SyncRunStatus = "RUNNING" | "PAUSED" | "COMPLETED" | "FAILED";

/**
 * RETIRED: ThaiPHC lists the volunteer as พ้นสภาพ. MISSING_IN_SOURCE: absent from the active list, and
 * ThaiPHC does not list them as retired.
 */
export type PresenceStatus = "ACTIVE" | "MISSING_IN_SOURCE" | "RETIRED";

export interface SyncRunSummary {
  runId: string;
  syncMode: SyncMode;
  targetSubdistrictCode: string | null;
  status: SyncRunStatus;
  startedByEmail: string;
  totalInSource: number;
  unchangedCount: number;
  totalQueued: number;
  processedCount: number;
  succeededCount: number;
  failedCount: number;
  /** Leaves out the retired volunteers, which `retiredCount` holds. */
  missingInSourceCount: number;
  retiredCount: number;
  remainingPending: number;
  unexpectedFields: string[];
  startedAtUtc: string;
  heartbeatAtUtc: string;
  finishedAtUtc: string | null;
  errorSummary: string | null;
}

export interface PlanSyncRequest {
  mode?: SyncMode;
  targetSubdistrictCode?: string;
}

export interface PlanSyncResponse {
  run: SyncRunSummary;
  lookupsRefreshed: number;
  done: boolean;
}

export interface StepSyncRequest {
  /**
   * Whether an operator asked to resume the run. Without it, a step changes nothing on a paused run
   * and returns it, so a console that is still running cannot undo someone else's pause.
   */
  resume?: boolean;
}

export interface SyncStepResponse {
  run: SyncRunSummary;
  batchProcessed: number;
  batchSucceeded: number;
  batchFailed: number;
  remainingPending: number;
  done: boolean;
  tokenRefreshed: boolean;
}

export interface ActiveSyncResponse {
  activeRun: SyncRunSummary | null;
  isStale: boolean;
}

export interface SyncRunsResponse {
  runs: SyncRunSummary[];
}

export interface PauseSyncResponse {
  run: SyncRunSummary;
}

export interface RetryFailedSyncResponse {
  run: SyncRunSummary;
  requeuedCount: number;
}

export interface SyncQueueFailureItem {
  runId: string;
  osmId: string;
  volunteerName: string | null;
  osmCode: string | null;
  subdistrictCode: string | null;
  attempts: number;
  lastErrorCode: string;
  processedAtUtc: string | null;
}

export interface SyncRunFailuresResponse {
  runId: string;
  failures: SyncQueueFailureItem[];
}

export type QualitySeverity = "CRITICAL" | "WARNING";

export type QualityDefectStatus = "OPEN" | "RESOLVED";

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

export const QUALITY_DEFECT_REASON_LABELS_TH: Readonly<Record<QualityDefectReason, string>> = {
  MISSING_OR_PLACEHOLDER: "ไม่ระบุข้อมูลหรือใช้ค่าแทน (เช่น -, unknown, 0000)",
  MISSING_VALUE: "ไม่ระบุข้อมูล",
  INVALID_FORMAT: "รูปแบบไม่ถูกต้อง (ต้องเป็นตัวเลข 13 หลัก)",
  INVALID_CHECKSUM: "เลขประจำตัวประชาชนไม่ผ่านหลักตรวจสอบ (Mod-11)",
  INVALID_PHONE_FORMAT: "รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง (ต้องเป็นตัวเลข 9–10 หลักขึ้นต้นด้วย 0)",
  INVALID_DATE: "รูปแบบวันเดือนปีเกิดไม่ถูกต้อง",
  FUTURE_DATE: "วันเดือนปีเกิดเป็นวันที่ในอนาคต",
  INVALID_POSTAL_CODE: "รหัสไปรษณีย์ไม่ถูกต้อง (ต้องเป็นตัวเลข 5 หลัก)",
  INVALID_DUMMY_VALUE: "เลขบัญชีธนาคารเป็นค่าซ้ำ/ค่าหลอกไม่ถูกต้อง",
  BLOOD_TYPE_OTHER: 'หมู่เลือดระบุเป็น "อื่นๆ" (other) ควรตรวจสอบให้ตรงหมู่เลือดจริง',
  NON_ACTIVE_VOLUNTEER_STATUS: "สถานะการเป็น อสม. ไม่ตรงสถานะปฏิบัติงานจริง (ไม่ใช่ already_volunteer)",
  MARRIED_WITHOUT_SPOUSE: "ระบุสถานภาพสมรสแต่ไม่พบข้อมูลคู่สมรสในแท็บ 1.2",
  CHILDREN_LIST_EMPTY: "ระบุจำนวนบุตรมากกว่า 0 แต่ไม่พบรายการบุตรในแท็บ 1.3",
  CHILDREN_COUNT_MISMATCH: "จำนวนรายการบุตรในแท็บ 1.3 ไม่ตรงกับจำนวนบุตรที่ระบุ",
  TRAININGS_LIST_EMPTY: "ไม่พบประวัติการอบรมในแท็บ 5",
};

export function getQualityDefectReasonLabelTh(reason: string): string {
  if (reason in QUALITY_DEFECT_REASON_LABELS_TH) {
    return QUALITY_DEFECT_REASON_LABELS_TH[reason as QualityDefectReason];
  }
  return reason;
}

export type QualityRuleSection =
  | "tab1_general"
  | "tab1_address"
  | "tab1_spouse"
  | "tab1_children"
  | "tab5_trainings"
  | "tab6_allowance";

export type QualityRuleCode =
  | "CRITICAL_CITIZEN_ID"
  | "CRITICAL_PREFIX_ID"
  | "CRITICAL_FIRST_NAME"
  | "CRITICAL_LAST_NAME"
  | "CRITICAL_PHONE"
  | "CRITICAL_GENDER"
  | "CRITICAL_BIRTH_DATE"
  | "CRITICAL_MARITAL_STATUS"
  | "CRITICAL_VOLUNTEER_STATUS"
  | "CRITICAL_OCCUPATION_ID"
  | "CRITICAL_EDUCATION_ID"
  | "CRITICAL_BLOOD_TYPE"
  | "CRITICAL_IS_SMARTPHONE_OWNER"
  | "CRITICAL_ADDRESS_NUMBER"
  | "CRITICAL_VILLAGE_NO"
  | "CRITICAL_PROVINCE_ID"
  | "CRITICAL_DISTRICT_ID"
  | "CRITICAL_SUBDISTRICT_ID"
  | "CRITICAL_POSTAL_CODE"
  | "CRITICAL_HEALTH_SERVICE_ID"
  | "CRITICAL_BANK_ID"
  | "CRITICAL_BANK_ACCOUNT_NUMBER"
  | "WARNING_BLOOD_TYPE_OTHER"
  | "WARNING_VOLUNTEER_STATUS_MISMATCH"
  | "WARNING_SPOUSE_MISSING"
  | "WARNING_CHILDREN_MISMATCH"
  | "WARNING_TRAININGS_EMPTY";

export interface QualityRuleDefinition {
  ruleCode: QualityRuleCode;
  severity: QualitySeverity;
  section: QualityRuleSection;
  fieldName: string;
  labelTh: string;
}

export const QUALITY_RULE_CATALOG: readonly QualityRuleDefinition[] = [
  {
    ruleCode: "CRITICAL_CITIZEN_ID",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "citizen_id",
    labelTh: "เลขประจำตัวประชาชน",
  },
  {
    ruleCode: "CRITICAL_PREFIX_ID",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "prefix_id",
    labelTh: "คำนำหน้าชื่อ",
  },
  {
    ruleCode: "CRITICAL_FIRST_NAME",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "first_name",
    labelTh: "ชื่อ",
  },
  {
    ruleCode: "CRITICAL_LAST_NAME",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "last_name",
    labelTh: "นามสกุล",
  },
  {
    ruleCode: "CRITICAL_PHONE",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "phone",
    labelTh: "เบอร์โทรศัพท์",
  },
  {
    ruleCode: "CRITICAL_GENDER",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "gender",
    labelTh: "เพศ",
  },
  {
    ruleCode: "CRITICAL_BIRTH_DATE",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "birth_date",
    labelTh: "วันเดือนปีเกิด",
  },
  {
    ruleCode: "CRITICAL_MARITAL_STATUS",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "marital_status",
    labelTh: "สถานภาพสมรส",
  },
  {
    ruleCode: "CRITICAL_VOLUNTEER_STATUS",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "volunteer_status",
    labelTh: "สถานะการเป็น อสม.",
  },
  {
    ruleCode: "CRITICAL_OCCUPATION_ID",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "occupation_id",
    labelTh: "อาชีพ",
  },
  {
    ruleCode: "CRITICAL_EDUCATION_ID",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "education_id",
    labelTh: "ระดับการศึกษา",
  },
  {
    ruleCode: "CRITICAL_BLOOD_TYPE",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "blood_type",
    labelTh: "หมู่เลือด",
  },
  {
    ruleCode: "CRITICAL_IS_SMARTPHONE_OWNER",
    severity: "CRITICAL",
    section: "tab1_general",
    fieldName: "is_smartphone_owner",
    labelTh: "การใช้สมาร์ทโฟน",
  },
  {
    ruleCode: "CRITICAL_ADDRESS_NUMBER",
    severity: "CRITICAL",
    section: "tab1_address",
    fieldName: "address_number",
    labelTh: "บ้านเลขที่",
  },
  {
    ruleCode: "CRITICAL_VILLAGE_NO",
    severity: "CRITICAL",
    section: "tab1_address",
    fieldName: "village_no",
    labelTh: "หมู่ที่",
  },
  {
    ruleCode: "CRITICAL_PROVINCE_ID",
    severity: "CRITICAL",
    section: "tab1_address",
    fieldName: "province_id",
    labelTh: "จังหวัด",
  },
  {
    ruleCode: "CRITICAL_DISTRICT_ID",
    severity: "CRITICAL",
    section: "tab1_address",
    fieldName: "district_id",
    labelTh: "อำเภอ",
  },
  {
    ruleCode: "CRITICAL_SUBDISTRICT_ID",
    severity: "CRITICAL",
    section: "tab1_address",
    fieldName: "subdistrict_id",
    labelTh: "ตำบล",
  },
  {
    ruleCode: "CRITICAL_POSTAL_CODE",
    severity: "CRITICAL",
    section: "tab1_address",
    fieldName: "postal_code",
    labelTh: "รหัสไปรษณีย์",
  },
  {
    ruleCode: "CRITICAL_HEALTH_SERVICE_ID",
    severity: "CRITICAL",
    section: "tab1_address",
    fieldName: "health_service_id",
    labelTh: "สังกัดหน่วยบริการ",
  },
  {
    ruleCode: "CRITICAL_BANK_ID",
    severity: "CRITICAL",
    section: "tab6_allowance",
    fieldName: "bank_id",
    labelTh: "ธนาคาร (รับค่าป่วยการ)",
  },
  {
    ruleCode: "CRITICAL_BANK_ACCOUNT_NUMBER",
    severity: "CRITICAL",
    section: "tab6_allowance",
    fieldName: "bank_account_number",
    labelTh: "เลขบัญชีธนาคาร (รับค่าป่วยการ)",
  },
  {
    ruleCode: "WARNING_BLOOD_TYPE_OTHER",
    severity: "WARNING",
    section: "tab1_general",
    fieldName: "blood_type",
    labelTh: 'หมู่เลือดระบุ "อื่นๆ" (other)',
  },
  {
    ruleCode: "WARNING_VOLUNTEER_STATUS_MISMATCH",
    severity: "WARNING",
    section: "tab1_general",
    fieldName: "volunteer_status",
    labelTh: "สถานะการเป็น อสม. ไม่ตรงสถานะปฏิบัติงาน",
  },
  {
    ruleCode: "WARNING_SPOUSE_MISSING",
    severity: "WARNING",
    section: "tab1_spouse",
    fieldName: "spouse",
    labelTh: "ข้อมูลคู่สมรส",
  },
  {
    ruleCode: "WARNING_CHILDREN_MISMATCH",
    severity: "WARNING",
    section: "tab1_children",
    fieldName: "children",
    labelTh: "ข้อมูลบุตร",
  },
  {
    ruleCode: "WARNING_TRAININGS_EMPTY",
    severity: "WARNING",
    section: "tab5_trainings",
    fieldName: "trainings",
    labelTh: "ประวัติการอบรม",
  },
] as const;

const QUALITY_RULE_BY_CODE = new Map<QualityRuleCode, QualityRuleDefinition>(
  QUALITY_RULE_CATALOG.map((rule) => [rule.ruleCode, rule]),
);

export function getQualityRuleDefinition(ruleCode: QualityRuleCode): QualityRuleDefinition {
  const found = QUALITY_RULE_BY_CODE.get(ruleCode);
  if (!found) {
    throw new Error(`Unknown quality rule code: ${ruleCode}`);
  }
  return found;
}

export const UNASSIGNED_HEALTH_SERVICE_CODE = "UNASSIGNED";
export const UNASSIGNED_HEALTH_SERVICE_LABEL_TH = "ยังไม่ระบุหน่วยบริการ (Unassigned)";

export interface DashboardSummaryFilters {
  subdistrictCode?: string | null;
  healthServiceCode?: string | null;
}

export interface DashboardKpis {
  activeTotal: number;
  cleanCount: number;
  cleanPercent: number;
  criticalCount: number;
  criticalPercent: number;
  warningOnlyCount: number;
  warningOnlyPercent: number;
  missingInSourceCount: number;
}

export interface DashboardTopMissingField {
  ruleCode: QualityRuleCode;
  severity: QualitySeverity;
  section: QualityRuleSection;
  fieldName: string;
  labelTh: string;
  affectedCount: number;
  affectedPercent: number;
}

export interface DashboardSubdistrictMetric {
  subdistrictCode: SongSubdistrictInfo["code"];
  subdistrictNameTh: string;
  activeTotal: number;
  cleanCount: number;
  cleanPercent: number;
  criticalCount: number;
  warningOnlyCount: number;
  missingInSourceCount: number;
}

export interface DashboardHealthServiceMetric {
  healthServiceCode: string;
  healthServiceNameTh: string;
  primarySubdistrictCode: string | null;
  primarySubdistrictNameTh: string | null;
  isUnassigned: boolean;
  activeTotal: number;
  cleanCount: number;
  cleanPercent: number;
  criticalCount: number;
  warningOnlyCount: number;
  missingInSourceCount: number;
}

export interface DashboardFilterHealthServiceOption {
  code: string;
  nameTh: string;
  subdistrictCode: string | null;
  isUnassigned: boolean;
}

export interface DashboardLastSyncInfo {
  runId: string;
  syncMode: SyncMode;
  status: SyncRunStatus;
  startedAtUtc: string;
  finishedAtUtc: string | null;
}

export interface DashboardSummaryResponse {
  hasData: boolean;
  totalDistrictProfiles: number;
  filters: {
    subdistrictCode: string | null;
    healthServiceCode: string | null;
  };
  lastSync: DashboardLastSyncInfo | null;
  kpis: DashboardKpis;
  topMissingFields: DashboardTopMissingField[];
  subdistricts: DashboardSubdistrictMetric[];
  healthServices: DashboardHealthServiceMetric[];
  filterOptions: {
    healthServices: DashboardFilterHealthServiceOption[];
  };
}

export type VolunteerSeverityFilter = "CLEAN" | "CRITICAL" | "WARNING";
/** NOT_CHECKED: a Retired volunteer or a Basic Record, to whom Quality Rules do not apply. */
export type VolunteerSeverity = VolunteerSeverityFilter | "NOT_CHECKED";

export type AllowanceStatusCode = "1" | "2" | "0";

export interface AllowanceStatusOption {
  code: AllowanceStatusCode;
  labelTh: string;
}

export const ALLOWANCE_STATUS_OPTIONS: readonly AllowanceStatusOption[] = [
  { code: "1", labelTh: "ได้รับสิทธิ์" },
  { code: "2", labelTh: "รอรับ" },
  { code: "0", labelTh: "ไม่รับ" },
] as const;

export function isValidAllowanceStatusCode(value: string): value is AllowanceStatusCode {
  return value === "1" || value === "2" || value === "0";
}

export type TrackingFollowUpStatus =
  "NOT_STARTED" | "NOTIFIED_FACILITY" | "FACILITY_FIXING" | "AWAITING_SYNC_VERIFY";

export const TRACKING_FOLLOW_UP_STATUS_LABELS: Readonly<Record<TrackingFollowUpStatus, string>> = {
  NOT_STARTED: "ยังไม่ติดตาม",
  NOTIFIED_FACILITY: "แจ้ง รพ.สต. แล้ว",
  FACILITY_FIXING: "รพ.สต. กำลังแก้ไข",
  AWAITING_SYNC_VERIFY: "รอซิงก์ยืนยัน",
};

export function isValidTrackingFollowUpStatus(value: string): value is TrackingFollowUpStatus {
  return value in TRACKING_FOLLOW_UP_STATUS_LABELS;
}

export function getTrackingFollowUpLabel(status: TrackingFollowUpStatus): string {
  return TRACKING_FOLLOW_UP_STATUS_LABELS[status];
}

export type VolunteerPageSize = 25 | 50 | 100;

export const ALLOWED_VOLUNTEER_PAGE_SIZES: readonly VolunteerPageSize[] = [25, 50, 100] as const;

export function isValidQualityRuleCode(value: string): value is QualityRuleCode {
  return QUALITY_RULE_BY_CODE.has(value as QualityRuleCode);
}

export interface VolunteerAuditDrilldownFilter {
  subdistrictCode?: string;
  healthServiceCode?: string;
  severity?: VolunteerSeverityFilter;
  ruleCode?: QualityRuleCode;
  presenceStatus?: PresenceStatus;
}

// For example GA0006419. Too short to hold a citizen ID, because exports copy it into the audit log.
const HEALTH_SERVICE_CODE_RE = /^(?:[A-Z]{2})?\d{5,9}$/;

export function isValidHealthServiceFilterCode(value: string): boolean {
  return value === UNASSIGNED_HEALTH_SERVICE_CODE || HEALTH_SERVICE_CODE_RE.test(value);
}

export const MAX_VOLUNTEER_SEARCH_LENGTH = 100;

/**
 * Returns the 13 digits when the search text is a complete citizen ID, with or without dashes
 * or spaces. Anything less is not treated as a citizen ID, so it cannot be used to guess one.
 */
export function parseCompleteCitizenId(searchText: string): string | null {
  const compact = searchText.replace(/[-\s]/g, "");
  return /^\d{13}$/.test(compact) ? compact : null;
}

export interface VolunteerListFilters {
  subdistrictCode?: string | null;
  villageNo?: string | null;
  healthServiceCode?: string | null;
  severity?: VolunteerSeverityFilter | null;
  ruleCode?: QualityRuleCode | null;
  /** Without a value, every volunteer except the retired ones. */
  presenceStatus?: PresenceStatus | null;
  allowanceStatus?: AllowanceStatusCode | null;
  hasNote?: boolean | null;
  q?: string | null;
  page?: number;
  pageSize?: VolunteerPageSize;
}

export interface VolunteerListDefectSummary {
  ruleCode: QualityRuleCode;
  severity: QualitySeverity;
  labelTh: string;
}

export interface VolunteerLatestNotePreview {
  id: number;
  followUpStatus: TrackingFollowUpStatus;
  noteText: string;
  authorEmail: string;
  updatedAtUtc: string;
}

export interface VolunteerAuditListItem {
  osmId: string;
  osmCode: string | null;
  fullName: string;
  citizenIdMasked: string | null;
  subdistrictCode: string | null;
  subdistrictNameTh: string | null;
  villageNo: string | null;
  villageCode: string | null;
  villageNameTh: string | null;
  healthServiceCode: string;
  healthServiceNameTh: string;
  isHealthServiceUnassigned: boolean;
  presenceStatus: PresenceStatus;
  /** Null for a Basic Record, which does not hold it. */
  allowanceStatus: AllowanceStatusCode | null;
  severity: VolunteerSeverity;
  openCriticalCount: number;
  openWarningCount: number;
  openDefects: VolunteerListDefectSummary[];
  latestNote: VolunteerLatestNotePreview | null;
  detailSyncedAtUtc: string | null;
}

export interface VolunteerVillageFilterOption {
  subdistrictCode: string;
  villageNo: string;
  villageCode: string | null;
  villageNameTh: string | null;
}

export interface VolunteerListResponse {
  items: VolunteerAuditListItem[];
  pagination: {
    page: number;
    pageSize: VolunteerPageSize;
    total: number;
    totalPages: number;
    /** Every volunteer in the portal except the retired ones. */
    districtTotal: number;
  };
  appliedFilters: {
    subdistrictCode: string | null;
    villageNo: string | null;
    healthServiceCode: string | null;
    severity: VolunteerSeverityFilter | null;
    ruleCode: QualityRuleCode | null;
    presenceStatus: PresenceStatus | null;
    allowanceStatus: AllowanceStatusCode | null;
    hasNote: boolean | null;
    hasSearchQuery: boolean;
  };
  filterOptions: {
    villages: VolunteerVillageFilterOption[];
    healthServices: DashboardFilterHealthServiceOption[];
  };
}

export interface VolunteerDetailDefectItem {
  ruleCode: QualityRuleCode;
  severity: QualitySeverity;
  section: QualityRuleSection;
  fieldName: string;
  labelTh: string;
  defectReason: string;
  defectReasonTh: string;
  status: QualityDefectStatus;
  firstDetectedAtUtc: string;
  lastDetectedAtUtc: string;
  resolvedAtUtc: string | null;
}

export interface TrackingNoteItem {
  id: number;
  osmId: string;
  followUpStatus: TrackingFollowUpStatus;
  noteText: string;
  /** Whoever saved the current version: the last editor when `updatedAtUtc` differs from `createdAtUtc`. */
  authorEmail: string;
  /** Null when not known: the note was edited before earlier versions were kept. */
  originalAuthorEmail: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface UpsertTrackingNoteRequest {
  followUpStatus?: TrackingFollowUpStatus;
  noteText: string;
}

export interface UpdateTrackingNoteRequest {
  followUpStatus?: TrackingFollowUpStatus;
  noteText?: string;
}

export interface TrackingNoteMutationResponse {
  note: TrackingNoteItem;
}

/** The reasons that ThaiPHC offers when it retires a volunteer, in its order and wording. */
export const RETIREMENT_REASON_LABELS_TH = {
  died: "ตาย",
  resigned: "ลาออก",
  moved_or_absent:
    "ย้ายที่อยู่ หรืออยู่ในหมู่บ้านไม่ถึง 6 เดือน หรืออยู่ในหมู่บ้านแต่ไม่เคยปฏิบัติงานหรือปฏิบัติงานไม่เป็นไปตามเกณฑ์ที่กำหนด",
  sick_or_disabled: "ป่วย / พิการ",
  never_participated_in_osm_activities: "ไม่เคยร่วมกิจกรรมของ อสม. เลย",
  community_requests_removal: "ประชาคมลงมติให้ออก",
  behavior_damaging_reputation: "มีพฤติกรรมที่ก่อให้เกิดความเสียหาย นำความเสื่อมเสียศักดิ์ศรี อสม.",
} as const;

export type RetirementReasonCode = keyof typeof RETIREMENT_REASON_LABELS_TH;

export const RETIREMENT_REASON_CODES = Object.keys(
  RETIREMENT_REASON_LABELS_TH,
) as readonly RetirementReasonCode[];

export function isValidRetirementReasonCode(value: string): value is RetirementReasonCode {
  return Object.hasOwn(RETIREMENT_REASON_LABELS_TH, value);
}

/** Recorded by an operator. ThaiPHC does not return a reason. */
export interface RetirementReason {
  code: RetirementReasonCode;
  recordedByEmail: string;
  recordedAtUtc: string;
}

export interface RecordRetirementReasonRequest {
  reasonCode: RetirementReasonCode;
}

export interface RecordRetirementReasonResponse {
  reason: RetirementReason;
}

export interface VolunteerRetirement {
  /** ThaiPHC's last change to the record, which is not necessarily the retirement date. */
  sourceUpdatedAt: string | null;
  reason: RetirementReason | null;
}

export interface VolunteerActorInfo {
  id: string | null;
  name: string | null;
  positionName: string | null;
  scopeLabel: string | null;
  scopeLevel: string | null;
}

export interface VolunteerFamilyMemberDetail {
  citizenIdMasked: string | null;
  hasCitizenId: boolean;
  prefixId: string | null;
  prefixNameTh: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  gender: string | null;
  birthDate: string | null;
  occupationId: string | null;
  occupationNameTh: string | null;
  educationId: string | null;
  educationNameTh: string | null;
  bloodType: string | null;
  isSameAddress: boolean | null;
  addressNumber: string | null;
  alley: string | null;
  street: string | null;
  villageNo: string | null;
  villageName: string | null;
  villageNameTh: string | null;
  provinceId: string | null;
  provinceNameTh: string | null;
  districtId: string | null;
  districtNameTh: string | null;
  subdistrictId: string | null;
  subdistrictNameTh: string | null;
  postalCode: string | null;
}

export interface VolunteerChildDetail extends VolunteerFamilyMemberDetail {
  orderOfChildren: number;
}

export interface VolunteerOfficialPositionDetail {
  id: number;
  positionId: string | null;
  positionNameTh: string | null;
  customTitle: string | null;
  recordId: string | null;
  legacyCode: string | null;
}

export interface VolunteerSpecialSkillDetail {
  id: number;
  skillId: string | null;
  skillNameTh: string | null;
  customSkill: string | null;
}

export interface VolunteerClubPositionDetail {
  id: number;
  clubPositionId: string | null;
  clubPositionNameTh: string | null;
  appointedLevel: string | null;
  termStartYear: string | null;
  termEndYear: string | null;
  appointedDate: string | null;
  imagePath: string | null;
  certificatePath: string | null;
}

export interface VolunteerTrainingDetail {
  id: number;
  recordId: string | null;
  courseId: string | null;
  courseNameTh: string | null;
  legacyCode: string | null;
  trainedYear: string | null;
  topic: string | null;
  channel: string | null;
  elearningCourseKey: string | null;
}

export interface VolunteerElearningCourseDetail {
  courseKey: string;
  label: string | null;
  note: string | null;
  selectableUntil: string | null;
  curriculumId: string | null;
  completed: boolean | null;
  completedAt: string | null;
  completedLessons: number | null;
  totalLessons: number | null;
}

export interface VolunteerProfileDetailResponse {
  osmId: string;
  osmCode: string | null;
  fullName: string;
  presenceStatus: PresenceStatus;
  /** Null unless `presenceStatus` is RETIRED. */
  retirement: VolunteerRetirement | null;
  /** The volunteer retired before the portal knew them, so it holds basic data only. */
  isBasicRecord: boolean;
  severity: VolunteerSeverity;
  openCriticalCount: number;
  openWarningCount: number;
  general: {
    citizenIdMasked: string | null;
    hasCitizenId: boolean;
    prefixId: string | null;
    prefixNameTh: string | null;
    firstName: string | null;
    lastName: string | null;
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
    occupationNameTh: string | null;
    educationId: string | null;
    educationNameTh: string | null;
    bloodType: string | null;
    volunteerStatus: string | null;
    isSmartphoneOwner: boolean | null;
  };
  address: {
    addressNumber: string | null;
    alley: string | null;
    street: string | null;
    villageNo: string | null;
    villageName: string | null;
    villageCode: string | null;
    villageNameTh: string | null;
    subdistrictId: string | null;
    subdistrictNameTh: string | null;
    districtId: string | null;
    districtNameTh: string | null;
    provinceId: string | null;
    provinceNameTh: string | null;
    postalCode: string | null;
    healthServiceId: string | null;
    healthServiceCode: string;
    healthServiceNameTh: string;
    isHealthServiceUnassigned: boolean;
  };
  spouse: VolunteerFamilyMemberDetail | null;
  children: VolunteerChildDetail[];
  officialPositions: VolunteerOfficialPositionDetail[];
  specialSkills: VolunteerSpecialSkillDetail[];
  clubPositions: VolunteerClubPositionDetail[];
  trainings: VolunteerTrainingDetail[];
  elearning: {
    meta: Record<string, unknown> | null;
    courses: VolunteerElearningCourseDetail[];
  };
  allowanceAndSystem: {
    /** Null for a Basic Record, which does not hold it. */
    allowanceStatus: AllowanceStatusCode | null;
    osmShowbbody: string | null;
    newRegistrationAllowanceStatus: string | null;
    bankId: string | null;
    bankNameTh: string | null;
    bankAccountNumberMasked: string | null;
    hasBankAccountNumber: boolean;
    isActive: boolean | null;
    approvalStatus: string | null;
    osmStatus: string | null;
    approvalDate: string | null;
    sourceCreatedAt: string | null;
    sourceUpdatedAt: string | null;
    createdBy: VolunteerActorInfo | null;
    updatedBy: VolunteerActorInfo | null;
    approvedBy: VolunteerActorInfo | null;
    lastSeenRunId: string | null;
    detailSyncedAtUtc: string | null;
    unexpectedFields: string[];
  };
  defects: {
    open: VolunteerDetailDefectItem[];
    resolved: VolunteerDetailDefectItem[];
  };
  trackingNotes: TrackingNoteItem[];
}

export interface VolunteerPiiRevealResponse {
  osmId: string;
  revealedAtUtc: string;
  citizenId: string | null;
  bankAccountNumber: string | null;
  spouseCitizenId: string | null;
  childrenCitizenIds: Array<{
    orderOfChildren: number;
    citizenId: string | null;
  }>;
}

export type VolunteerExportMode = "safe" | "full";

export type FullAuditExportLayout = "audit_sheet" | "multi_sheet";

export type VolunteerExportFilters = Omit<VolunteerListFilters, "page" | "pageSize">;

export type VolunteerExportAppliedFilters = VolunteerListResponse["appliedFilters"];

export interface SafeHandoffExportDefect {
  ruleCode: QualityRuleCode;
  severity: QualitySeverity;
  labelTh: string;
  defectReason: string;
  defectReasonTh: string;
}

export interface SafeHandoffExportRow {
  osmId: string;
  osmCode: string | null;
  fullName: string;
  citizenIdMasked: string | null;
  subdistrictCode: string | null;
  subdistrictNameTh: string | null;
  villageNo: string | null;
  villageCode: string | null;
  villageNameTh: string | null;
  healthServiceCode: string;
  healthServiceNameTh: string;
  isHealthServiceUnassigned: boolean;
  presenceStatus: PresenceStatus;
  severity: VolunteerSeverity;
  openCriticalCount: number;
  openWarningCount: number;
  openDefects: SafeHandoffExportDefect[];
  missingFieldsSummaryTh: string;
  latestNote: VolunteerLatestNotePreview | null;
}

export interface SafeHandoffExportResponse {
  mode: "safe";
  exportedAtUtc: string;
  total: number;
  appliedFilters: VolunteerExportAppliedFilters;
  items: SafeHandoffExportRow[];
}

export interface FullAuditExportFamilyMember {
  citizenId: string | null;
  prefixId: string | null;
  prefixNameTh: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  gender: string | null;
  birthDate: string | null;
  occupationId: string | null;
  occupationNameTh: string | null;
  educationId: string | null;
  educationNameTh: string | null;
  bloodType: string | null;
  isSameAddress: boolean | null;
  addressNumber: string | null;
  alley: string | null;
  street: string | null;
  villageNo: string | null;
  villageName: string | null;
  villageNameTh: string | null;
  provinceId: string | null;
  provinceNameTh: string | null;
  districtId: string | null;
  districtNameTh: string | null;
  subdistrictId: string | null;
  subdistrictNameTh: string | null;
  postalCode: string | null;
}

export interface FullAuditExportChild extends FullAuditExportFamilyMember {
  orderOfChildren: number;
}

export interface FullAuditExportDefect {
  ruleCode: QualityRuleCode;
  severity: QualitySeverity;
  section: QualityRuleSection;
  fieldName: string;
  labelTh: string;
  defectReason: string;
  defectReasonTh: string;
  firstDetectedAtUtc: string;
  lastDetectedAtUtc: string;
}

export interface FullAuditExportRow {
  osmId: string;
  osmCode: string | null;
  fullName: string;
  citizenId: string | null;
  prefixId: string | null;
  prefixNameTh: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  email: string | null;
  gender: string | null;
  birthDate: string | null;
  maritalStatus: string | null;
  numberOfChildren: number | null;
  occupationId: string | null;
  occupationNameTh: string | null;
  educationId: string | null;
  educationNameTh: string | null;
  bloodType: string | null;
  volunteerStatus: string | null;
  isSmartphoneOwner: boolean | null;
  osmYear: string | null;
  osmRegisteredDate: string | null;
  addressNumber: string | null;
  alley: string | null;
  street: string | null;
  villageNo: string | null;
  villageName: string | null;
  villageCode: string | null;
  villageNameTh: string | null;
  subdistrictCode: string | null;
  subdistrictNameTh: string | null;
  districtId: string | null;
  districtNameTh: string | null;
  provinceId: string | null;
  provinceNameTh: string | null;
  postalCode: string | null;
  healthServiceCode: string;
  healthServiceNameTh: string;
  isHealthServiceUnassigned: boolean;
  /** Null for a Basic Record, which does not hold it. */
  allowanceStatus: AllowanceStatusCode | null;
  osmShowbbody: string | null;
  newRegistrationAllowanceStatus: string | null;
  bankId: string | null;
  bankNameTh: string | null;
  bankAccountNumber: string | null;
  isActive: boolean | null;
  approvalStatus: string | null;
  osmStatus: string | null;
  approvalDate: string | null;
  presenceStatus: PresenceStatus;
  /** Full Audit Export only: some of the reasons are sensitive. */
  retirementReasonCode: RetirementReasonCode | null;
  detailSyncedAtUtc: string | null;
  severity: VolunteerSeverity;
  openCriticalCount: number;
  openWarningCount: number;
  missingFieldsSummaryTh: string;
  latestNote: VolunteerLatestNotePreview | null;
  spouse: FullAuditExportFamilyMember | null;
  children: FullAuditExportChild[];
  officialPositions: VolunteerOfficialPositionDetail[];
  specialSkills: VolunteerSpecialSkillDetail[];
  clubPositions: VolunteerClubPositionDetail[];
  trainings: VolunteerTrainingDetail[];
  elearningCourses: VolunteerElearningCourseDetail[];
  openDefects: FullAuditExportDefect[];
}

export interface FullAuditExportResponse {
  mode: "full";
  exportedAtUtc: string;
  total: number;
  appliedFilters: VolunteerExportAppliedFilters;
  items: FullAuditExportRow[];
}

export type VolunteerExportResponse = SafeHandoffExportResponse | FullAuditExportResponse;
