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
import { buildAuditLogStatement } from "../audit/audit-log.ts";
import type { WorkerEnv } from "../env.ts";
import {
  normalizeAssignmentsPage,
  normalizeVolunteerProfile,
  unwrapDataObject,
  type NormalizedAssignmentItem,
  type NormalizedVolunteerProfile,
} from "./profile-normalizer.ts";
import { decryptSyncSessionTokens, encryptSyncSessionTokens } from "./session-crypto.ts";
import {
  buildLookupUpsertStatements,
  buildMarkMissingInSourceStatements,
  buildProfilePersistenceStatements,
  buildQueueInsertStatements,
  buildTouchLastSeenStatements,
} from "./sync-store.ts";
import { LOOKUP_CATALOG_DEFINITIONS, type ThaiPhcSyncGateway } from "./thaiphc-sync-gateway.ts";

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

export async function planManualSync(
  ctx: SyncExecutionContext,
  request: PlanSyncRequest,
): Promise<PlanSyncResponse> {
  const { db, gateway, env, operatorEmail } = ctx;
  const nowFn = ctx.now ?? Date.now;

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

  // Single Active Sync Lock: check stale lock first, then rely on partial UNIQUE index
  // idx_sync_runs_single_running_lock (WHERE status = 'RUNNING') for race-free atomic acquisition.
  const activeRow = await loadRunningSyncRow(db);
  if (activeRow) {
    if (!isRunStale(activeRow.heartbeat_at_utc, nowMs)) {
      throw new SyncEngineError(
        409,
        "SYNC_ALREADY_RUNNING",
        `Another Manual Sync run (${activeRow.run_id}) started by ${activeRow.started_by_email} is currently active.`,
        toSyncRunSummary(activeRow),
      );
    }
    await failPlannedRun(db, activeRow.run_id, nowIso, "STALE_LOCK_EXPIRED");
  }

  const runId = `sync_${crypto.randomUUID()}`;

  try {
    await db
      .prepare(
        `INSERT INTO sync_runs (
           run_id, sync_mode, target_subdistrict_code, status, started_by_email,
           started_at_utc, heartbeat_at_utc
         ) VALUES (?, ?, NULL, 'RUNNING', ?, ?, ?)`,
      )
      .bind(runId, mode, operatorEmail, nowIso, nowIso)
      .run();
  } catch (error) {
    if (isUniqueConstraintError(error)) {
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
    throw error;
  }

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
    // Uses chunked WHERE osm_id IN (...) statements to keep batch size small at 1,571+ scale.
    const finishNowIso = new Date(nowFn()).toISOString();
    const isImmediatelyDone = toEnqueue.length === 0;
    const batchStmts: D1PreparedStatement[] = [
      ...buildMarkMissingInSourceStatements(db, newlyMissingIds),
      ...buildTouchLastSeenStatements(db, runId, unchangedIds),
      ...buildQueueInsertStatements(db, runId, toEnqueue),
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
      buildAuditLogStatement(db, {
        actorEmail: operatorEmail,
        actionType: "SYNC_START",
        targetId: runId,
        metadata: {
          syncMode: mode,
          totalInSource: activeById.size,
          totalQueued: toEnqueue.length,
          unchangedCount: unchangedIds.length,
          missingInSourceCount: totalMissingInSource,
          lookupsRefreshed: LOOKUP_CATALOG_DEFINITIONS.length,
        },
        createdAtUtc: finishNowIso,
      }),
    ];

    if (isImmediatelyDone) {
      batchStmts.push(db.prepare("DELETE FROM sync_sessions WHERE run_id = ?").bind(runId));
      batchStmts.push(
        buildAuditLogStatement(db, {
          actorEmail: operatorEmail,
          actionType: "SYNC_COMPLETE",
          targetId: runId,
          metadata: {
            syncMode: mode,
            totalQueued: 0,
            processedCount: 0,
            succeededCount: 0,
            failedCount: 0,
            missingInSourceCount: totalMissingInSource,
          },
          createdAtUtc: finishNowIso,
        }),
      );
    }

    try {
      await db.batch(batchStmts);
    } catch {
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
      done: isImmediatelyDone,
    };
  } catch (error) {
    const errorCode = error instanceof SyncEngineError ? error.code : "PLAN_UNEXPECTED_ERROR";
    await failPlannedRun(db, runId, new Date(nowFn()).toISOString(), errorCode);
    throw error;
  }
}

export async function stepManualSync(
  ctx: SyncExecutionContext,
  runId: string,
): Promise<SyncStepResponse> {
  const { db, gateway, env, operatorEmail } = ctx;
  const nowFn = ctx.now ?? Date.now;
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

  // Build ONE atomic env.DB.batch() transaction with SQL-derived queue counters & completion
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
          .bind(result.errorCode ?? "UNKNOWN_ERROR", commitNowIso, runId, result.osmId),
      );
    }
  }

  const sortedUnexpectedFields = Array.from(mergedUnexpectedFields).sort();

  // Derive counters and completion atomically from sync_queue inside the same SQL transaction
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
         WHERE run_id = ?`,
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

  // Conditionally purge sync_sessions and write SYNC_COMPLETE audit log once zero PENDING items remain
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
         SELECT ?, 'SYNC_COMPLETE', ?,
           json_object(
             'syncMode', r.sync_mode,
             'totalQueued', r.total_queued,
             'processedCount', r.processed_count,
             'succeededCount', r.succeeded_count,
             'failedCount', r.failed_count,
             'missingInSourceCount', r.missing_in_source_count,
             'unexpectedFieldCount', ?
           ),
           ?
         FROM sync_runs r
         WHERE r.run_id = ?
           AND r.status = 'COMPLETED'
           AND NOT EXISTS (
             SELECT 1 FROM audit_logs WHERE action_type = 'SYNC_COMPLETE' AND target_id = ?
           )`,
      )
      .bind(operatorEmail, runId, sortedUnexpectedFields.length, commitNowIso, runId, runId),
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
