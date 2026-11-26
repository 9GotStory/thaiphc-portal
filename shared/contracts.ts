export type AppEnvironment = "local" | "staging" | "production";

export type AuthMode = "cloudflare_access" | "local_dev";

export type AuditActionType =
  | "SYNC_START"
  | "SYNC_COMPLETE"
  | "PII_REVEAL"
  | "EXPORT_SAFE"
  | "EXPORT_FULL"
  | "NOTE_UPSERT"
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

export type PresenceStatus = "ACTIVE" | "MISSING_IN_SOURCE";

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
  missingInSourceCount: number;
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

export interface VolunteerListFilters {
  subdistrictCode?: string | null;
  villageNo?: string | null;
  healthServiceCode?: string | null;
  severity?: VolunteerSeverityFilter | null;
  ruleCode?: QualityRuleCode | null;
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
  allowanceStatus: AllowanceStatusCode;
  severity: VolunteerSeverityFilter;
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
