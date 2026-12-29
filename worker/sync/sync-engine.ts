import type { D1Database, D1PreparedStatement, D1Result } from "@cloudflare/workers-types";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import {
  isValidSongSubdistrictCode,
  type ActiveSyncResponse,
  type AuditActionType,
  type PauseSyncResponse,
  type PlanSyncRequest,
  type PlanSyncResponse,
  type RetryFailedSyncResponse,
  type StepSyncRequest,
  type SyncMode,
  type SyncQueueFailureItem,
  type SyncRunFailuresResponse,
  type SyncRunStatus,
  type SyncRunSummary,
  type SyncStepResponse,
} from "../../shared/contracts.ts";
import { buildAuditLogStatement } from "../audit/audit-log.ts";
import type { WorkerEnv } from "../env.ts";
import { logRetiredListUnavailable } from "../logging/worker-log.ts";
import {
  normalizeAssignmentsPage,
  normalizeVolunteerProfile,
  unwrapDataObject,
  type NormalizedAssignmentItem,
  type NormalizedVolunteerProfile,
} from "./profile-normalizer.ts";
import {
  decodeSyncSessionKey,
  decryptSyncSessionTokens,
  encryptSyncSessionTokens,
  type SyncSessionTokens,
} from "./session-crypto.ts";
import {
  buildSyncRetryStatement,
  buildSyncRunAuditStatement,
  buildSyncTakeoverStatement,
  RUN_HAS_NOT_ENDED,
  RUN_IS_RUNNING,
  runIsUnchangedSince,
  type SyncRunGuard,
} from "./sync-audit.ts";
import {
  buildEndRetirementStatements,
  buildLookupUpsertStatements,
  buildMarkMissingInSourceStatements,
  buildOpenRetirementStatements,
  buildProfilePersistenceStatements,
  buildQueueInsertStatements,
  buildBasicRecordStatements,
  buildTouchLastSeenStatements,
  buildTouchRetirementStatement,
} from "./sync-store.ts";
import {
  LOOKUP_CATALOG_DEFINITIONS,
  type AssignmentsList,
  type ThaiPhcSyncGateway,
} from "./thaiphc-sync-gateway.ts";

export const SYNC_STEP_BATCH_SIZE = 20;
export const SYNC_UPSTREAM_CONCURRENCY = 4;
export const SYNC_LOCK_TTL_MS = 15 * 60 * 1000;
export const TOKEN_REFRESH_BUFFER_MS = 90 * 1000;
const ASSIGNMENTS_PAGE_SIZE = 1000;
const MAX_ASSIGNMENT_PAGES = 10;

export interface SyncExecutionContext {
  db: D1Database;
  gateway: ThaiPhcSyncGateway;
  env: WorkerEnv;
  operatorEmail: string;
  now?: () => number;
}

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
  retired_count: number;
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
  subdistrict_id: string | null;
}

interface OpenRetirementRow {
  osm_id: string;
  source_updated_at: string | null;
}

interface QueueItemRow {
  osm_id: string;
  assignment_updated_at: string | null;
  is_retired: 0 | 1;
  has_profile: 0 | 1;
}

interface FailedQueueDbRow {
  run_id: string;
  osm_id: string;
  volunteer_name: string | null;
  osm_code: string | null;
  subdistrict_code: string | null;
  attempts: number;
  last_error_code: string | null;
  processed_at_utc: string | null;
}

function sanitizeDiagnosticCode(raw: string | null | undefined): string {
  if (!raw) {
    return "UNKNOWN_ERROR";
  }
  const normalized = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_");
  return normalized.length > 0 ? normalized.slice(0, 64) : "UNKNOWN_ERROR";
}

interface UpstreamCredentials {
  username: string;
  password: string;
  clientId: string;
  sessionEncKey: Uint8Array<ArrayBuffer>;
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
    retiredCount: row.retired_count,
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

/** Whether the plan of a run has been stored. */
async function isRunPlanned(db: D1Database, row: SyncRunDbRow): Promise<boolean> {
  if (row.total_in_source > 0) {
    return true;
  }
  // ThaiPHC may have listed no volunteers at all. SYNC_START is stored together with the plan.
  const start = await db
    .prepare("SELECT 1 FROM audit_logs WHERE action_type = ? AND target_id = ? LIMIT 1")
    .bind("SYNC_START" satisfies AuditActionType, row.run_id)
    .first();
  return start !== null;
}

function planExpiredError(runId: string): SyncEngineError {
  return new SyncEngineError(
    409,
    "SYNC_PLAN_EXPIRED",
    `Sync run "${runId}" was ended because its planning did not finish in time. Start a new sync.`,
  );
}

function isUniqueConstraintError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /UNIQUE|SQLITE_CONSTRAINT/i.test(message);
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

  const rawSessionKey = env.SYNC_SESSION_ENC_KEY?.trim() ?? "";
  if (!rawSessionKey) {
    throw new SyncEngineError(
      503,
      "SYNC_SESSION_KEY_NOT_CONFIGURED",
      "Worker Secret SYNC_SESSION_ENC_KEY is not configured for encrypting sync sessions.",
    );
  }
  const sessionEncKey = decodeSyncSessionKey(rawSessionKey);
  if (!sessionEncKey) {
    throw new SyncEngineError(
      503,
      "SYNC_SESSION_KEY_INVALID",
      "Worker Secret SYNC_SESSION_ENC_KEY must be a 32-byte key in Base64. Create one with: openssl rand -base64 32",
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

/** Once a worker fails, no further item is started. The call does not wait for the other workers. */
async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  let hasFailed = false;

  async function runWorker(): Promise<void> {
    while (!hasFailed && nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      try {
        results[currentIndex] = await worker(items[currentIndex]!);
      } catch (error) {
        hasFailed = true;
        throw error;
      }
    }
  }

  const workerCount = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

/** Removes the stored session of a run that has reached the given status. */
function buildDeleteSessionStatement(
  db: D1Database,
  runId: string,
  status: Extract<SyncRunStatus, "PAUSED" | "FAILED">,
): D1PreparedStatement {
  return db
    .prepare(
      `DELETE FROM sync_sessions
       WHERE run_id = (SELECT run_id FROM sync_runs WHERE run_id = ? AND status = ?)`,
    )
    .bind(runId, status);
}

/** Marks a run as failed and records it, unless the run has already left the guarded state. */
function buildFailRunStatements(
  db: D1Database,
  runId: string,
  guard: SyncRunGuard,
  nowIso: string,
  errorCode: string,
): D1PreparedStatement[] {
  return [
    buildSyncRunAuditStatement(db, runId, guard, {
      actionType: "SYNC_FAIL",
      actorEmail: null,
      createdAtUtc: nowIso,
      details: { errorCode: sanitizeDiagnosticCode(errorCode) },
    }),
    db
      .prepare(
        `UPDATE sync_runs
         SET status = 'FAILED', finished_at_utc = ?, heartbeat_at_utc = ?, error_summary = ?
         WHERE run_id = ? AND ${guard.sql}`,
      )
      .bind(nowIso, nowIso, errorCode, runId, ...guard.params),
    buildDeleteSessionStatement(db, runId, "FAILED"),
  ];
}

/**
 * Stores the encrypted session of a run. A run that was paused or ended while ThaiPHC was answering
 * gets none. Sessions left behind by runs that are no longer running are removed.
 */
async function persistSession(
  db: D1Database,
  runId: string,
  tokens: SyncSessionTokens,
  expiresAtMs: number,
  sessionEncKey: UpstreamCredentials["sessionEncKey"],
  nowMs: number,
): Promise<void> {
  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(expiresAtMs).toISOString();
  const encrypted = await encryptSyncSessionTokens(tokens, runId, sessionEncKey);

  await db.batch([
    db
      .prepare(
        `DELETE FROM sync_sessions
         WHERE run_id NOT IN (SELECT run_id FROM sync_runs WHERE ${RUN_IS_RUNNING.sql})`,
      )
      .bind(...RUN_IS_RUNNING.params),
    db
      .prepare(
        `INSERT INTO sync_sessions (
           run_id, encrypted_payload, iv_b64, access_token_expires_at_utc,
           created_at_utc, updated_at_utc
         )
         SELECT run_id, ?, ?, ?, ?, ? FROM sync_runs
         WHERE run_id = ? AND ${RUN_IS_RUNNING.sql}
         ON CONFLICT(run_id) DO UPDATE SET
           encrypted_payload = excluded.encrypted_payload,
           iv_b64 = excluded.iv_b64,
           access_token_expires_at_utc = excluded.access_token_expires_at_utc,
           updated_at_utc = excluded.updated_at_utc`,
      )
      .bind(
        encrypted.encryptedPayload,
        encrypted.ivB64,
        expiresAtIso,
        nowIso,
        nowIso,
        runId,
        ...RUN_IS_RUNNING.params,
      ),
  ]);
}

async function loginAndPersistSession(
  db: D1Database,
  gateway: ThaiPhcSyncGateway,
  credentials: UpstreamCredentials,
  runId: string,
  nowFn: () => number,
): Promise<{ accessToken: string; refreshToken: string; expiresAtMs: number }> {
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

  const tokens: SyncSessionTokens = {
    accessToken: loginTokens.accessToken,
    refreshToken: loginTokens.refreshToken,
  };
  const nowMs = nowFn();
  const expiresAtMs = nowMs + loginTokens.expiresInSeconds * 1000;
  await persistSession(db, runId, tokens, expiresAtMs, credentials.sessionEncKey, nowMs);

  return { ...tokens, expiresAtMs };
}

async function throwRunningLockConflict(db: D1Database): Promise<never> {
  const winner = await loadRunningSyncRow(db);
  throw new SyncEngineError(
    409,
    "SYNC_ALREADY_RUNNING",
    winner
      ? `Another Manual Sync run (${winner.run_id}) started by ${winner.started_by_email} is currently active.`
      : "Another Manual Sync run is currently active.",
    winner ? toSyncRunSummary(winner) : undefined,
  );
}

async function expireStaleOrThrowLockConflict(
  db: D1Database,
  operatorEmail: string,
  nowMs: number,
  nowIso: string,
  excludeRunId?: string,
): Promise<void> {
  const activeRow = await loadRunningSyncRow(db);
  if (!activeRow || activeRow.run_id === excludeRunId) {
    return;
  }
  if (!isRunStale(activeRow.heartbeat_at_utc, nowMs)) {
    throw new SyncEngineError(
      409,
      "SYNC_ALREADY_RUNNING",
      `Another Manual Sync run (${activeRow.run_id}) started by ${activeRow.started_by_email} is currently active.`,
      toSyncRunSummary(activeRow),
    );
  }

  await expireSilentRun(db, activeRow, operatorEmail, nowIso);
}

/** Ends a silent run and records who did it. Changes nothing if another request was first. */
async function expireSilentRun(
  db: D1Database,
  runRow: SyncRunDbRow,
  operatorEmail: string,
  nowIso: string,
): Promise<void> {
  const guard = runIsUnchangedSince(runRow.status, runRow.heartbeat_at_utc);
  await db.batch([
    buildSyncTakeoverStatement(db, runRow.run_id, guard, {
      operatorEmail,
      outcome: "EXPIRED",
      createdAtUtc: nowIso,
    }),
    ...buildFailRunStatements(db, runRow.run_id, guard, nowIso, "STALE_LOCK_EXPIRED"),
  ]);
}

/**
 * Renews a stale lock so that a step can continue the run, and records who took it over. Changes
 * nothing if another request was first.
 */
async function takeOverStaleRun(
  db: D1Database,
  runRow: SyncRunDbRow,
  operatorEmail: string,
  nowIso: string,
): Promise<D1Result> {
  const guard = runIsUnchangedSince("RUNNING", runRow.heartbeat_at_utc);
  const [, lockResult] = await db.batch([
    buildSyncTakeoverStatement(db, runRow.run_id, guard, {
      operatorEmail,
      outcome: "CONTINUED",
      createdAtUtc: nowIso,
    }),
    db
      .prepare(
        `UPDATE sync_runs
         SET heartbeat_at_utc = ?, finished_at_utc = NULL, error_summary = NULL
         WHERE run_id = ? AND ${guard.sql}`,
      )
      .bind(nowIso, runRow.run_id, ...guard.params),
  ]);
  return lockResult!;
}

async function loadSyncRunRow(db: D1Database, runId: string): Promise<SyncRunDbRow | null> {
  return db.prepare("SELECT * FROM sync_runs WHERE run_id = ?").bind(runId).first<SyncRunDbRow>();
}

async function loadRunningSyncRow(db: D1Database): Promise<SyncRunDbRow | null> {
  return db
    .prepare(
      `SELECT * FROM sync_runs
       WHERE status = 'RUNNING'
       ORDER BY heartbeat_at_utc DESC
       LIMIT 1`,
    )
    .first<SyncRunDbRow>();
}

export async function getActiveSyncRun(
  db: D1Database,
  nowFn: () => number = Date.now,
): Promise<ActiveSyncResponse> {
  // Always prioritize an active RUNNING lock ahead of any PAUSED run
  const row = await db
    .prepare(
      `SELECT * FROM sync_runs
       WHERE status IN ('RUNNING', 'PAUSED')
       ORDER BY CASE WHEN status = 'RUNNING' THEN 0 ELSE 1 END ASC, heartbeat_at_utc DESC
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

/** Reads every page of one ThaiPHC assignments list. Throws unless the list is complete and in scope. */
async function fetchAssignmentsIndex(
  gateway: ThaiPhcSyncGateway,
  accessToken: string,
  list: AssignmentsList,
): Promise<Map<string, NormalizedAssignmentItem>> {
  const itemById = new Map<string, NormalizedAssignmentItem>();
  let reportedTotal: number | null = null;
  let totalRawReceived = 0;

  for (let page = 1; page <= MAX_ASSIGNMENT_PAGES; page += 1) {
    const pageRes = await gateway.fetchAssignmentsPage(
      accessToken,
      list,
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
      itemById.set(item.osmId, item);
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

  if (reportedTotal === null || itemById.size !== reportedTotal) {
    throw new SyncEngineError(
      502,
      "INCOMPLETE_ASSIGNMENTS_INDEX",
      `Assignments index completeness check failed (received ${itemById.size}, reported total ${reportedTotal ?? "unknown"}).`,
    );
  }

  return itemById;
}

/** Returns null when the list cannot be used: a sync is worth finishing without it. */
async function fetchRetiredIndex(
  gateway: ThaiPhcSyncGateway,
  accessToken: string,
): Promise<Map<string, NormalizedAssignmentItem> | null> {
  try {
    return await fetchAssignmentsIndex(gateway, accessToken, "retired");
  } catch (error) {
    if (error instanceof SyncEngineError) {
      logRetiredListUnavailable(error.code);
      return null;
    }
    throw error;
  }
}

/**
 * Compares the absent volunteers with ThaiPHC's retired list. It never ends a retirement: only a
 * return to the active list does, so a faulty retired list cannot lose anyone's status or reason.
 */
function planRetirementChanges(
  absentRows: readonly ExistingProfileMetaRow[],
  openRetirementById: ReadonlyMap<string, OpenRetirementRow>,
  retiredById: ReadonlyMap<string, NormalizedAssignmentItem> | null,
) {
  const toOpen: NormalizedAssignmentItem[] = [];
  const toTouch: NormalizedAssignmentItem[] = [];
  let retiredCount = 0;

  for (const row of absentRows) {
    const openRetirement = openRetirementById.get(row.osm_id);
    const item = retiredById?.get(row.osm_id);
    if (openRetirement || item) {
      retiredCount += 1;
    }
    if (item && !openRetirement) {
      toOpen.push(item);
    } else if (item && item.updatedAt !== openRetirement?.source_updated_at) {
      toTouch.push(item);
    }
  }

  return { toOpen, toTouch, retiredCount };
}

export async function planManualSync(
  ctx: SyncExecutionContext,
  request: PlanSyncRequest,
): Promise<PlanSyncResponse> {
  const { db, gateway, env, operatorEmail } = ctx;
  const nowFn = ctx.now ?? Date.now;

  const mode: SyncMode = request.mode ?? "INCREMENTAL";
  if (mode !== "INCREMENTAL" && mode !== "SUBDISTRICT_REFRESH" && mode !== "FULL_REFRESH") {
    throw new SyncEngineError(
      400,
      "INVALID_SYNC_MODE",
      `Sync mode "${String(mode)}" is invalid. Expected INCREMENTAL, SUBDISTRICT_REFRESH, or FULL_REFRESH.`,
    );
  }

  let targetSubdistrictCode: string | null = null;
  if (mode === "SUBDISTRICT_REFRESH") {
    const candidate =
      typeof request.targetSubdistrictCode === "string" ? request.targetSubdistrictCode.trim() : "";
    if (!isValidSongSubdistrictCode(candidate)) {
      throw new SyncEngineError(
        400,
        "INVALID_SUBDISTRICT_CODE",
        "Subdistrict Refresh requires a valid Song district subdistrict code (540601-540608).",
      );
    }
    targetSubdistrictCode = candidate;
  }

  const credentials = resolveRequiredSecrets(env);
  const nowMs = nowFn();
  const nowIso = new Date(nowMs).toISOString();

  // Single Active Sync Lock: check stale lock first, then rely on partial UNIQUE index
  // idx_sync_runs_single_running_lock (WHERE status = 'RUNNING') for race-free atomic acquisition.
  await expireStaleOrThrowLockConflict(db, operatorEmail, nowMs, nowIso);

  const runId = `sync_${crypto.randomUUID()}`;

  try {
    await db
      .prepare(
        `INSERT INTO sync_runs (
           run_id, sync_mode, target_subdistrict_code, status, started_by_email,
           started_at_utc, heartbeat_at_utc
         ) VALUES (?, ?, ?, 'RUNNING', ?, ?, ?)`,
      )
      .bind(runId, mode, targetSubdistrictCode, operatorEmail, nowIso, nowIso)
      .run();
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      await throwRunningLockConflict(db);
    }
    throw error;
  }

  try {
    // 1. Authenticate once via Worker Secrets
    const loginTokens = await loginAndPersistSession(db, gateway, credentials, runId, nowFn);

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
    const activeById = await fetchAssignmentsIndex(gateway, loginTokens.accessToken, "active");

    // 4. Compare against existing D1 osm_profiles
    const existingRows = await db
      .prepare(
        `SELECT osm_id, source_updated_at, presence_status, detail_synced_at_utc, subdistrict_id
         FROM osm_profiles`,
      )
      .all<ExistingProfileMetaRow>();
    // Includes the people whose import has not succeeded yet, who have no profile.
    const openRetirements = await db
      .prepare(
        "SELECT osm_id, source_updated_at FROM volunteer_retirements WHERE ended_at_utc IS NULL",
      )
      .all<OpenRetirementRow>();

    const existingMap = new Map<string, ExistingProfileMetaRow>(
      existingRows.results.map((r) => [r.osm_id, r]),
    );

    const absentRows = existingRows.results.filter((row) => !activeById.has(row.osm_id));
    const newlyMissingIds = absentRows
      .filter((row) => row.presence_status === "ACTIVE")
      .map((row) => row.osm_id);

    const retiredById = await fetchRetiredIndex(gateway, loginTokens.accessToken);
    const retirements = planRetirementChanges(
      absentRows,
      new Map(openRetirements.results.map((row) => [row.osm_id, row])),
      retiredById,
    );
    const missingInSourceCount = absentRows.length - retirements.retiredCount;
    // Ended here and not only when the profile is stored: that can fail, or be left to a later run.
    const returnedIds = openRetirements.results
      .filter((row) => activeById.has(row.osm_id))
      .map((row) => row.osm_id);

    // People who retired before the portal knew them. Those whose import failed earlier are among them.
    const toImport = [...(retiredById?.values() ?? [])].filter(
      (item) =>
        !activeById.has(item.osmId) &&
        !existingMap.has(item.osmId) &&
        (mode !== "SUBDISTRICT_REFRESH" || item.subdistrictCode === targetSubdistrictCode),
    );
    const retiredCount = retirements.retiredCount + toImport.length;

    const toEnqueue: NormalizedAssignmentItem[] = [...toImport];
    const unchangedIds: string[] = [];

    for (const item of activeById.values()) {
      const existing = existingMap.get(item.osmId);
      let needsSync = false;

      if (mode === "FULL_REFRESH") {
        needsSync = true;
      } else if (mode === "SUBDISTRICT_REFRESH") {
        const itemSubdistrict = item.subdistrictCode ?? existing?.subdistrict_id ?? null;
        needsSync = itemSubdistrict === targetSubdistrictCode;
      } else {
        needsSync =
          !existing ||
          existing.detail_synced_at_utc === null ||
          existing.presence_status === "MISSING_IN_SOURCE" ||
          (item.updatedAt !== null && item.updatedAt !== existing.source_updated_at);
      }

      if (needsSync) {
        toEnqueue.push(item);
      } else {
        unchangedIds.push(item.osmId);
      }
    }

    // 5. Atomically persist Missing-in-Source flags, retirements, Sync Queue, run counters, and audit_logs
    // Uses chunked WHERE osm_id IN (...) statements to keep batch size small at 1,571+ scale.
    const finishNowIso = new Date(nowFn()).toISOString();
    const isImmediatelyDone = toEnqueue.length === 0;
    const batchStmts: D1PreparedStatement[] = [
      buildAuditLogStatement(db, {
        actorEmail: operatorEmail,
        actionType: "SYNC_START",
        targetId: runId,
        metadata: {
          syncMode: mode,
          targetSubdistrictCode,
          totalInSource: activeById.size,
          totalQueued: toEnqueue.length,
          unchangedCount: unchangedIds.length,
          missingInSourceCount,
          retiredCount,
          lookupsRefreshed: LOOKUP_CATALOG_DEFINITIONS.length,
        },
        createdAtUtc: finishNowIso,
      }),
    ];

    if (isImmediatelyDone) {
      batchStmts.push(
        buildSyncRunAuditStatement(db, runId, RUN_IS_RUNNING, {
          actionType: "SYNC_COMPLETE",
          actorEmail: operatorEmail,
          createdAtUtc: finishNowIso,
          details: { missingInSourceCount, retiredCount },
        }),
      );
    }

    // A run paused during planning stays paused, even if nothing was queued: resuming completes it.
    // For a run that has ended, the CASE gives NULL, which the column refuses: the whole batch rolls back.
    batchStmts.push(
      db
        .prepare(
          `UPDATE sync_runs
           SET total_in_source = ?,
               unchanged_count = ?,
               total_queued = ?,
               missing_in_source_count = ?,
               retired_count = ?,
               status = CASE status WHEN 'RUNNING' THEN ? WHEN 'PAUSED' THEN 'PAUSED' END,
               heartbeat_at_utc = ?,
               finished_at_utc = CASE status WHEN 'RUNNING' THEN ? END
           WHERE run_id = ?`,
        )
        .bind(
          activeById.size,
          unchangedIds.length,
          toEnqueue.length,
          missingInSourceCount,
          retiredCount,
          isImmediatelyDone ? "COMPLETED" : "RUNNING",
          finishNowIso,
          isImmediatelyDone ? finishNowIso : null,
          runId,
        ),
      ...buildMarkMissingInSourceStatements(db, newlyMissingIds),
      ...buildOpenRetirementStatements(db, runId, finishNowIso, [
        ...retirements.toOpen,
        ...toImport,
      ]),
      ...retirements.toTouch.map((item) => buildTouchRetirementStatement(db, item)),
      ...buildEndRetirementStatements(db, finishNowIso, returnedIds),
      ...buildTouchLastSeenStatements(db, runId, unchangedIds),
      ...buildQueueInsertStatements(db, runId, toEnqueue),
    );

    if (isImmediatelyDone) {
      batchStmts.push(db.prepare("DELETE FROM sync_sessions WHERE run_id = ?").bind(runId));
    }

    try {
      await db.batch(batchStmts);
    } catch {
      const run = await db
        .prepare("SELECT status FROM sync_runs WHERE run_id = ?")
        .bind(runId)
        .first<Pick<SyncRunDbRow, "status">>();
      if (run?.status === "FAILED") {
        throw planExpiredError(runId);
      }
      throw new SyncEngineError(
        500,
        "SYNC_BATCH_COMMIT_FAILED",
        "Failed to commit sync plan batch atomically; all changes were rolled back.",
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
      done: updatedRow.status === "COMPLETED",
    };
  } catch (error) {
    const errorCode = error instanceof SyncEngineError ? error.code : "PLAN_UNEXPECTED_ERROR";
    const failedAtIso = new Date(nowFn()).toISOString();
    await db.batch(buildFailRunStatements(db, runId, RUN_HAS_NOT_ENDED, failedAtIso, errorCode));
    throw error;
  }
}

/** Pauses a running run and removes its stored session, so that resuming signs in again. */
function buildPauseRunStatements(
  db: D1Database,
  runId: string,
  guard: SyncRunGuard,
  nowIso: string,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `UPDATE sync_runs
         SET status = 'PAUSED', heartbeat_at_utc = ?
         WHERE run_id = ? AND ${guard.sql}`,
      )
      .bind(nowIso, runId, ...guard.params),
    buildDeleteSessionStatement(db, runId, "PAUSED"),
  ];
}

export async function pauseManualSync(
  db: D1Database,
  runId: string,
  operatorEmail: string,
  nowFn: () => number = Date.now,
): Promise<PauseSyncResponse> {
  const runRow = await db
    .prepare("SELECT * FROM sync_runs WHERE run_id = ?")
    .bind(runId)
    .first<SyncRunDbRow>();

  if (!runRow) {
    throw new SyncEngineError(404, "SYNC_RUN_NOT_FOUND", `Sync run "${runId}" was not found.`);
  }

  if (runRow.status === "PAUSED") {
    return { run: toSyncRunSummary(runRow) };
  }

  if (runRow.status !== "RUNNING") {
    throw new SyncEngineError(
      409,
      "SYNC_RUN_NOT_PAUSABLE",
      `Sync run "${runId}" is in status "${runRow.status}" and cannot be paused.`,
    );
  }

  const nowIso = new Date(nowFn()).toISOString();
  await db.batch([
    buildSyncRunAuditStatement(db, runId, RUN_IS_RUNNING, {
      actionType: "SYNC_PAUSE",
      actorEmail: operatorEmail,
      createdAtUtc: nowIso,
    }),
    ...buildPauseRunStatements(db, runId, RUN_IS_RUNNING, nowIso),
  ]);

  const updatedRow = await db
    .prepare("SELECT * FROM sync_runs WHERE run_id = ?")
    .bind(runId)
    .first<SyncRunDbRow>();

  if (!updatedRow) {
    throw new SyncEngineError(
      500,
      "SYNC_RUN_READBACK_FAILED",
      "Paused sync run could not be loaded.",
    );
  }

  return { run: toSyncRunSummary(updatedRow) };
}

export async function listSyncRunFailures(
  db: D1Database,
  runId: string,
  limit = 200,
): Promise<SyncRunFailuresResponse> {
  const runExists = await db
    .prepare("SELECT run_id FROM sync_runs WHERE run_id = ?")
    .bind(runId)
    .first<{ run_id: string }>();

  if (!runExists) {
    throw new SyncEngineError(404, "SYNC_RUN_NOT_FOUND", `Sync run "${runId}" was not found.`);
  }

  const safeLimit = Math.max(1, Math.min(limit, 500));
  const result = await db
    .prepare(
      `SELECT
         q.run_id,
         q.osm_id,
         COALESCE(
           NULLIF(TRIM(p.full_name), ''),
           NULLIF(TRIM(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')), '')
         ) AS volunteer_name,
         p.osm_code,
         p.subdistrict_id AS subdistrict_code,
         q.attempts,
         q.last_error_code,
         q.processed_at_utc
       FROM sync_queue q
       LEFT JOIN osm_profiles p ON p.osm_id = q.osm_id
       WHERE q.run_id = ? AND q.status = 'FAILED'
       ORDER BY q.processed_at_utc DESC, q.osm_id ASC
       LIMIT ?`,
    )
    .bind(runId, safeLimit)
    .all<FailedQueueDbRow>();

  const failures: SyncQueueFailureItem[] = result.results.map((row) => ({
    runId: row.run_id,
    osmId: row.osm_id,
    volunteerName: row.volunteer_name,
    osmCode: row.osm_code,
    subdistrictCode: row.subdistrict_code,
    attempts: row.attempts,
    lastErrorCode: sanitizeDiagnosticCode(row.last_error_code),
    processedAtUtc: row.processed_at_utc,
  }));

  return { runId, failures };
}

async function hasFailedItems(db: D1Database, runId: string): Promise<boolean> {
  const failedItem = await db
    .prepare("SELECT 1 FROM sync_queue WHERE run_id = ? AND status = 'FAILED' LIMIT 1")
    .bind(runId)
    .first();
  return failedItem !== null;
}

function noFailedItemsError(runId: string): SyncEngineError {
  return new SyncEngineError(
    400,
    "NO_FAILED_ITEMS",
    `Sync run "${runId}" has no failed queue items to retry.`,
  );
}

/**
 * Takes the lock, queues the failed volunteers again and records both, all in one batch: no other
 * request can see the run RUNNING before its queue is ready. Returns how many were queued again.
 * Changes nothing and returns 0 if another request changed the run or its failed items first.
 */
async function requeueFailedItems(
  db: D1Database,
  runRow: SyncRunDbRow,
  operatorEmail: string,
  nowIso: string,
): Promise<number> {
  const runId = runRow.run_id;
  const unchanged = runIsUnchangedSince(runRow.status, runRow.heartbeat_at_utc);
  const guard: SyncRunGuard = {
    sql: `${unchanged.sql} AND EXISTS (
      SELECT 1 FROM sync_queue q WHERE q.run_id = sync_runs.run_id AND q.status = 'FAILED'
    )`,
    params: unchanged.params,
  };
  const auditStmts = [
    buildSyncRetryStatement(db, runId, guard, { operatorEmail, createdAtUtc: nowIso }),
  ];
  if (runRow.status === "RUNNING") {
    auditStmts.unshift(
      buildSyncTakeoverStatement(db, runId, guard, {
        operatorEmail,
        outcome: "RETRIED",
        createdAtUtc: nowIso,
      }),
    );
  }

  try {
    const results = await db.batch([
      ...auditStmts,
      // Counts the failed items as pending already: the next statement makes them so
      db
        .prepare(
          `UPDATE sync_runs
           SET status = 'RUNNING', heartbeat_at_utc = ?, finished_at_utc = NULL, error_summary = NULL,
               processed_count = (SELECT COUNT(*) FROM sync_queue WHERE run_id = ? AND status = 'DONE'),
               succeeded_count = (SELECT COUNT(*) FROM sync_queue WHERE run_id = ? AND status = 'DONE'),
               failed_count = 0
           WHERE run_id = ? AND ${guard.sql}`,
        )
        .bind(nowIso, runId, runId, runId, ...guard.params),
      // The guard no longer holds after the change above, so this checks the state it leaves
      db
        .prepare(
          `UPDATE sync_queue
           SET status = 'PENDING', last_error_code = NULL, processed_at_utc = NULL
           WHERE run_id = ? AND status = 'FAILED'
             AND EXISTS (
               SELECT 1 FROM sync_runs r
               WHERE r.run_id = sync_queue.run_id AND r.status = 'RUNNING'
                 AND r.heartbeat_at_utc = ? AND r.failed_count = 0
             )`,
        )
        .bind(runId, nowIso),
    ]);
    return results.at(-1)?.meta.changes ?? 0;
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      await throwRunningLockConflict(db);
    }
    throw error;
  }
}

/** Queues the failed volunteers of a run again. Returns a run that was paused meanwhile as it is. */
export async function retryFailedSyncRun(
  db: D1Database,
  runId: string,
  operatorEmail: string,
  nowFn: () => number = Date.now,
): Promise<RetryFailedSyncResponse> {
  const runRow = await db
    .prepare("SELECT * FROM sync_runs WHERE run_id = ?")
    .bind(runId)
    .first<SyncRunDbRow>();

  if (!runRow) {
    throw new SyncEngineError(404, "SYNC_RUN_NOT_FOUND", `Sync run "${runId}" was not found.`);
  }

  const nowMs = nowFn();
  const nowIso = new Date(nowMs).toISOString();

  if (runRow.status === "RUNNING" && !isRunStale(runRow.heartbeat_at_utc, nowMs)) {
    throw new SyncEngineError(
      409,
      "SYNC_ALREADY_RUNNING",
      `Sync run "${runId}" is currently active and cannot re-queue failed items mid-step.`,
      toSyncRunSummary(runRow),
    );
  }

  await expireStaleOrThrowLockConflict(db, operatorEmail, nowMs, nowIso, runId);

  if (!(await hasFailedItems(db, runId))) {
    throw noFailedItemsError(runId);
  }

  const requeuedCount = await requeueFailedItems(db, runRow, operatorEmail, nowIso);

  const updatedRow = await loadSyncRunRow(db, runId);
  if (!updatedRow) {
    throw new SyncEngineError(
      500,
      "SYNC_RUN_READBACK_FAILED",
      "Updated sync run could not be loaded after re-queueing failed items.",
    );
  }

  // Another request changed the run first, so nothing was queued again. A paused run stays paused.
  if (requeuedCount === 0 && updatedRow.status !== "PAUSED") {
    if (updatedRow.status !== "RUNNING" && !(await hasFailedItems(db, runId))) {
      throw noFailedItemsError(runId);
    }
    await throwRunningLockConflict(db);
  }

  return {
    run: toSyncRunSummary(updatedRow),
    requeuedCount,
  };
}

/** The answer to a step that left a paused run as it was. */
function toPausedStepResponse(runRow: SyncRunDbRow): SyncStepResponse {
  const run = toSyncRunSummary(runRow);
  return {
    run,
    batchProcessed: 0,
    batchSucceeded: 0,
    batchFailed: 0,
    remainingPending: run.remainingPending,
    done: false,
    tokenRefreshed: false,
  };
}

/** Processes the next chunk of the Sync Queue. Resumes a paused run only if the request says so. */
export async function stepManualSync(
  ctx: SyncExecutionContext,
  runId: string,
  request: StepSyncRequest = {},
): Promise<SyncStepResponse> {
  const { db, gateway, env, operatorEmail } = ctx;
  const nowFn = ctx.now ?? Date.now;
  const credentials = resolveRequiredSecrets(env);

  const runRow = await loadSyncRunRow(db, runId);

  if (!runRow) {
    throw new SyncEngineError(404, "SYNC_RUN_NOT_FOUND", `Sync run "${runId}" was not found.`);
  }

  if (runRow.status !== "RUNNING" && runRow.status !== "PAUSED") {
    throw new SyncEngineError(
      409,
      "SYNC_RUN_NOT_RUNNING",
      `Sync run "${runId}" is in status "${runRow.status}" and cannot execute a step.`,
    );
  }

  if (runRow.status === "PAUSED" && request.resume !== true) {
    return toPausedStepResponse(runRow);
  }

  const stepStartMs = nowFn();
  const stepStartIso = new Date(stepStartMs).toISOString();
  const isStale = isRunStale(runRow.heartbeat_at_utc, stepStartMs);

  // Stepping an empty queue would complete the run before its plan is stored
  if (!(await isRunPlanned(db, runRow))) {
    if (isStale) {
      await expireSilentRun(db, runRow, operatorEmail, stepStartIso);
      // Another request may have ended or paused the run first
      const currentRow = await loadSyncRunRow(db, runId);
      if (currentRow?.status === "FAILED") {
        throw planExpiredError(runId);
      }
      if (currentRow?.status === "PAUSED") {
        return toPausedStepResponse(currentRow);
      }
    }
    throw new SyncEngineError(
      409,
      "SYNC_PLAN_NOT_READY",
      `Sync run "${runId}" is still being planned. Try again when its Sync Queue is ready.`,
    );
  }

  // The heartbeat of the run while this step holds it
  let heldSinceIso = runRow.heartbeat_at_utc;

  if (runRow.status === "PAUSED") {
    await expireStaleOrThrowLockConflict(db, operatorEmail, stepStartMs, stepStartIso, runId);
    try {
      const resumeResult = await db
        .prepare(
          `UPDATE sync_runs
           SET status = 'RUNNING', heartbeat_at_utc = ?
           WHERE run_id = ? AND status = 'PAUSED'`,
        )
        .bind(stepStartIso, runId)
        .run();
      if ((resumeResult.meta.changes ?? 0) !== 1) {
        await throwRunningLockConflict(db);
      }
      heldSinceIso = stepStartIso;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        await throwRunningLockConflict(db);
      }
      throw error;
    }
  } else if (isStale) {
    // Atomic CAS takeover of a stale lock: prevents two operators from double-stepping the same chunk
    const takeoverResult = await takeOverStaleRun(db, runRow, operatorEmail, stepStartIso);
    if ((takeoverResult.meta.changes ?? 0) !== 1) {
      const currentRow = await loadSyncRunRow(db, runId);
      if (currentRow?.status === "PAUSED") {
        return toPausedStepResponse(currentRow);
      }
      await throwRunningLockConflict(db);
    }
    heldSinceIso = stepStartIso;
  }

  const sessionRow = await db
    .prepare(
      `SELECT run_id, encrypted_payload, iv_b64, access_token_expires_at_utc
       FROM sync_sessions WHERE run_id = ?`,
    )
    .bind(runId)
    .first<SyncSessionDbRow>();

  let tokens: SyncSessionTokens;
  let accessTokenExpiresAtMs: number;
  let tokenRefreshed = false;

  // Someone else may pause and resume the run while this step waits for ThaiPHC. It is theirs then.
  const runIsHeldByThisStep = runIsUnchangedSince("RUNNING", heldSinceIso);

  async function pauseRunOnAuthFailure(error: unknown): Promise<void> {
    const nowIso = new Date(nowFn()).toISOString();
    await db.batch([
      buildSyncRunAuditStatement(db, runId, runIsHeldByThisStep, {
        actionType: "SYNC_AUTO_PAUSE",
        actorEmail: operatorEmail,
        createdAtUtc: nowIso,
        details: {
          errorCode: sanitizeDiagnosticCode(
            error instanceof SyncEngineError ? error.code : "AUTH_UNEXPECTED_ERROR",
          ),
        },
      }),
      ...buildPauseRunStatements(db, runId, runIsHeldByThisStep, nowIso),
    ]);
  }

  const storedTokens = sessionRow
    ? await decryptSyncSessionTokens(
        {
          encryptedPayload: sessionRow.encrypted_payload,
          ivB64: sessionRow.iv_b64,
        },
        runId,
        credentials.sessionEncKey,
      )
    : null;

  if (sessionRow && storedTokens) {
    tokens = storedTokens;
    accessTokenExpiresAtMs = Date.parse(sessionRow.access_token_expires_at_utc);
  } else {
    try {
      const freshSession = await loginAndPersistSession(db, gateway, credentials, runId, nowFn);
      tokens = {
        accessToken: freshSession.accessToken,
        refreshToken: freshSession.refreshToken,
      };
      accessTokenExpiresAtMs = freshSession.expiresAtMs;
      tokenRefreshed = true;
    } catch (error) {
      // Revert to PAUSED so operators are never locked out for 15 minutes on transient upstream auth failure
      await pauseRunOnAuthFailure(error);
      throw error;
    }
  }

  let activeRefreshPromise: Promise<string> | null = null;

  /**
   * Gets and stores a new access token. If that fails, pauses the run while this step holds it.
   * Profile requests that are refused together share one attempt. A failed attempt is final for
   * this step: requests refused later get the same error, so that nothing is asked for a paused run.
   */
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
      const nextExpiresAtMs = nowMs + expiresInSeconds * 1000;

      tokens = { accessToken: nextAccessToken, refreshToken: nextRefreshToken };
      accessTokenExpiresAtMs = nextExpiresAtMs;
      tokenRefreshed = true;

      await persistSession(db, runId, tokens, nextExpiresAtMs, credentials.sessionEncKey, nowMs);

      return tokens.accessToken;
    })().catch(async (error: unknown) => {
      await pauseRunOnAuthFailure(error);
      throw error;
    });

    const accessToken = await activeRefreshPromise;
    activeRefreshPromise = null;
    return accessToken;
  }

  // Proactive refresh when within 90s of the 10-minute access token TTL
  if (
    Number.isNaN(accessTokenExpiresAtMs) ||
    accessTokenExpiresAtMs - nowFn() <= TOKEN_REFRESH_BUFFER_MS
  ) {
    await refreshOrRelogin();
  }

  const queueResult = await db
    .prepare(
      `SELECT q.osm_id, q.assignment_updated_at,
              EXISTS (
                SELECT 1 FROM volunteer_retirements vr
                WHERE vr.osm_id = q.osm_id AND vr.ended_at_utc IS NULL
              ) AS is_retired,
              EXISTS (SELECT 1 FROM osm_profiles p WHERE p.osm_id = q.osm_id) AS has_profile
       FROM sync_queue q
       WHERE q.run_id = ? AND q.status = 'PENDING'
       ORDER BY q.osm_id ASC
       LIMIT ?`,
    )
    .bind(runId, SYNC_STEP_BATCH_SIZE)
    .all<QueueItemRow>();

  const batchItems = queueResult.results;

  interface ProcessedQueueResult {
    osmId: string;
    ok: boolean;
    /** Absent if there is nothing to store. */
    profile?: NormalizedVolunteerProfile;
    isBasicRecord?: boolean;
    errorCode?: string;
  }

  const processedResults = await runWithConcurrency(
    batchItems,
    SYNC_UPSTREAM_CONCURRENCY,
    async (item): Promise<ProcessedQueueResult> => {
      const isRetired = item.is_retired === 1;
      if (isRetired && item.has_profile === 1) {
        // Queued by an earlier run, before the volunteer retired. Basic data must not replace theirs.
        return { osmId: item.osm_id, ok: true };
      }

      let currentToken = tokens.accessToken;
      let res = await gateway.fetchVolunteerProfile(currentToken, item.osm_id);

      if (!res.ok && res.httpStatus === 401) {
        const isAlreadyReplaced = !activeRefreshPromise && tokens.accessToken !== currentToken;
        currentToken = isAlreadyReplaced ? tokens.accessToken : await refreshOrRelogin();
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
        isBasicRecord: isRetired,
      };
    },
  );

  // Build ONE atomic env.DB.batch() transaction with SQL-derived queue counters & completion
  const commitNowMs = nowFn();
  const commitNowIso = new Date(commitNowMs).toISOString();
  const batchStmts: D1PreparedStatement[] = [];
  let batchSucceeded = 0;
  let batchFailed = 0;
  const mergedUnexpectedFields = new Set<string>(
    parseJsonStringArray(runRow.unexpected_fields_json),
  );

  for (const result of processedResults) {
    if (result.ok) {
      batchSucceeded += 1;
      if (result.profile) {
        for (const field of result.profile.unexpectedFields) {
          mergedUnexpectedFields.add(field);
        }
        batchStmts.push(
          ...(result.isBasicRecord
            ? buildBasicRecordStatements(db, result.profile, runId, commitNowIso)
            : buildProfilePersistenceStatements(
                db,
                result.profile,
                runId,
                commitNowIso,
                commitNowMs,
              )),
        );
      }
      batchStmts.push(
        db
          .prepare(
            `UPDATE sync_queue
             SET status = 'DONE', attempts = attempts + 1, last_error_code = NULL, processed_at_utc = ?
             WHERE run_id = ? AND osm_id = ? AND status = 'PENDING'`,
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
             WHERE run_id = ? AND osm_id = ? AND status = 'PENDING'`,
          )
          .bind(sanitizeDiagnosticCode(result.errorCode), commitNowIso, runId, result.osmId),
      );
    }
  }

  const sortedUnexpectedFields = Array.from(mergedUnexpectedFields).sort();

  // Derive counters and completion atomically from sync_queue inside the same SQL transaction.
  // Restrict to RUNNING/PAUSED so a late step can never overwrite a FAILED (stale-expired) run.
  batchStmts.push(
    db
      .prepare(
        `UPDATE sync_runs
         SET processed_count = (SELECT COUNT(*) FROM sync_queue WHERE run_id = ? AND status != 'PENDING'),
             succeeded_count = (SELECT COUNT(*) FROM sync_queue WHERE run_id = ? AND status = 'DONE'),
             failed_count = (SELECT COUNT(*) FROM sync_queue WHERE run_id = ? AND status = 'FAILED'),
             unexpected_fields_json = ?,
             status = CASE
               WHEN (SELECT COUNT(*) FROM sync_queue WHERE run_id = ? AND status = 'PENDING') = 0
                 THEN 'COMPLETED'
               ELSE status
             END,
             heartbeat_at_utc = ?,
             finished_at_utc = CASE
               WHEN (SELECT COUNT(*) FROM sync_queue WHERE run_id = ? AND status = 'PENDING') = 0
                 THEN COALESCE(finished_at_utc, ?)
               ELSE finished_at_utc
             END
         WHERE run_id = ? AND status IN ('RUNNING', 'PAUSED')`,
      )
      .bind(
        runId,
        runId,
        runId,
        JSON.stringify(sortedUnexpectedFields),
        runId,
        commitNowIso,
        runId,
        commitNowIso,
        runId,
      ),
  );

  // Conditionally purge sync_sessions and write SYNC_COMPLETE audit log once zero PENDING items remain.
  // Matching finished_at_utc = commitNowIso prevents duplicate entries while still auditing completions after retry-failed;
  // NOT EXISTS covers two final steps that commit in the same millisecond.
  batchStmts.push(
    db
      .prepare(
        `DELETE FROM sync_sessions
         WHERE run_id = ?
           AND NOT EXISTS (SELECT 1 FROM sync_queue WHERE run_id = ? AND status = 'PENDING')`,
      )
      .bind(runId, runId),
  );

  batchStmts.push(
    db
      .prepare(
        `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
         SELECT ?, ?, ?,
           json_object(
             'syncMode', r.sync_mode,
             'targetSubdistrictCode', r.target_subdistrict_code,
             'totalQueued', r.total_queued,
             'processedCount', r.processed_count,
             'succeededCount', r.succeeded_count,
             'failedCount', r.failed_count,
             'missingInSourceCount', r.missing_in_source_count,
             'retiredCount', r.retired_count,
             'unexpectedFieldCount', ?
           ),
           ?
         FROM sync_runs r
         WHERE r.run_id = ?
           AND r.status = 'COMPLETED'
           AND r.finished_at_utc = ?
           AND NOT EXISTS (
             SELECT 1 FROM audit_logs
             WHERE action_type = ? AND target_id = r.run_id AND created_at_utc = ?
           )`,
      )
      .bind(
        operatorEmail,
        "SYNC_COMPLETE" satisfies AuditActionType,
        runId,
        sortedUnexpectedFields.length,
        commitNowIso,
        runId,
        commitNowIso,
        "SYNC_COMPLETE" satisfies AuditActionType,
        commitNowIso,
      ),
  );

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

  const summary = toSyncRunSummary(updatedRow);

  return {
    run: summary,
    batchProcessed: batchItems.length,
    batchSucceeded,
    batchFailed,
    remainingPending: summary.remainingPending,
    done: summary.status === "COMPLETED",
    tokenRefreshed,
  };
}
