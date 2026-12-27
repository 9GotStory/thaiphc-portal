import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { AuditActionType, SyncRunStatus } from "../../shared/contracts.ts";

/** The state a run must be in, as a SQL condition on `sync_runs`, for a status change to apply. */
export interface SyncRunGuard {
  sql: string;
  params: string[];
}

export const RUN_IS_RUNNING: SyncRunGuard = { sql: "status = 'RUNNING'", params: [] };

/** Nobody has paused, resumed or renewed the run since the caller read this status and heartbeat. */
export function runIsUnchangedSince(status: SyncRunStatus, heartbeatAtUtc: string): SyncRunGuard {
  return { sql: "status = ? AND heartbeat_at_utc = ?", params: [status, heartbeatAtUtc] };
}

/** Planning can still fail after another request paused the run. */
export const RUN_HAS_NOT_ENDED: SyncRunGuard = {
  sql: "status IN ('RUNNING', 'PAUSED')",
  params: [],
};

export interface SyncRunAuditEvent {
  actionType: Extract<
    AuditActionType,
    "SYNC_PAUSE" | "SYNC_AUTO_PAUSE" | "SYNC_FAIL" | "SYNC_TAKEOVER" | "SYNC_COMPLETE"
  >;
  /** Null records the operator who started the run. */
  actorEmail: string | null;
  createdAtUtc: string;
  /** Extra metadata. Codes and counts only: never upstream content, credentials or tokens. */
  details?: Record<string, string | number>;
}

/**
 * Records a status change of a sync run. Put it in the same batch as the change, before it and with
 * the same guard: only the request that makes the change then adds a row, even when two requests
 * arrive in the same millisecond.
 */
export function buildSyncRunAuditStatement(
  db: D1Database,
  runId: string,
  guard: SyncRunGuard,
  event: SyncRunAuditEvent,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
       SELECT COALESCE(?, started_by_email), ?, run_id,
         json_patch(json_object(
           'syncMode', sync_mode,
           'targetSubdistrictCode', target_subdistrict_code,
           'startedByEmail', started_by_email,
           'totalQueued', total_queued,
           'processedCount', processed_count,
           'succeededCount', succeeded_count,
           'failedCount', failed_count
         ), ?),
         ?
       FROM sync_runs
       WHERE run_id = ? AND ${guard.sql}`,
    )
    .bind(
      event.actorEmail,
      event.actionType,
      JSON.stringify(event.details ?? {}),
      event.createdAtUtc,
      runId,
      ...guard.params,
    );
}

/**
 * Records that the failed volunteers of a run are queued again, and how many. Put it in the same
 * batch as that change, before it and with the same guard.
 */
export function buildSyncRetryStatement(
  db: D1Database,
  runId: string,
  guard: SyncRunGuard,
  retry: { operatorEmail: string; createdAtUtc: string },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
       SELECT ?, ?, run_id,
         json_object(
           'syncMode', sync_mode,
           'targetSubdistrictCode', target_subdistrict_code,
           'retryFailed', json('true'),
           'requeuedCount', (
             SELECT COUNT(*) FROM sync_queue q
             WHERE q.run_id = sync_runs.run_id AND q.status = 'FAILED'
           )
         ),
         ?
       FROM sync_runs
       WHERE run_id = ? AND ${guard.sql}`,
    )
    .bind(
      retry.operatorEmail,
      "SYNC_START" satisfies AuditActionType,
      retry.createdAtUtc,
      runId,
      ...guard.params,
    );
}

/** What the operator who took over a stale run did with it. */
type SyncTakeoverOutcome = "EXPIRED" | "CONTINUED" | "RETRIED";

export function buildSyncTakeoverStatement(
  db: D1Database,
  runId: string,
  guard: SyncRunGuard,
  takeover: { operatorEmail: string; outcome: SyncTakeoverOutcome; createdAtUtc: string },
): D1PreparedStatement {
  return buildSyncRunAuditStatement(db, runId, guard, {
    actionType: "SYNC_TAKEOVER",
    actorEmail: takeover.operatorEmail,
    createdAtUtc: takeover.createdAtUtc,
    details: { outcome: takeover.outcome },
  });
}
