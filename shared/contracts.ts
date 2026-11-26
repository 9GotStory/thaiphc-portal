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
