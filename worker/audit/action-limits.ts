import type { D1Database } from "@cloudflare/workers-types";
import type { AuditActionType } from "../../shared/contracts.ts";
import type { AuditLogInput } from "./audit-log.ts";

const HOUR_MS = 60 * 60 * 1000;

/**
 * How often one operator may do each action, over a rolling window. This is the only place that
 * defines the limits. Both numbers are estimates, to be adjusted after real use.
 */
const ACTION_LIMITS = {
  PII_REVEAL: { maxUses: 60, windowMs: HOUR_MS },
  EXPORT_FULL: { maxUses: 10, windowMs: 24 * HOUR_MS },
} as const satisfies Partial<Record<AuditActionType, { maxUses: number; windowMs: number }>>;

export type LimitedActionType = keyof typeof ACTION_LIMITS;

export interface LimitedActionInput extends Omit<AuditLogInput, "createdAtUtc"> {
  actionType: LimitedActionType;
}

export class ActionLimitError extends Error {
  readonly code = "ACTION_LIMIT_REACHED";
  /** The earliest time at which another attempt succeeds. */
  readonly retryAtUtc: string;

  constructor(actionType: LimitedActionType, retryAtUtc: string) {
    super(`The ${actionType} limit for this operator is used up until ${retryAtUtc}.`);
    this.name = "ActionLimitError";
    this.retryAtUtc = retryAtUtc;
  }
}

// Email case is ignored, so that signing in with other capitals does not start a new count.
const RECENT_USES_SQL = `FROM audit_logs
  WHERE actor_email = ? COLLATE NOCASE AND action_type = ? AND created_at_utc > ?`;

function windowStartUtc(actionType: LimitedActionType, nowMs: number): string {
  return new Date(nowMs - ACTION_LIMITS[actionType].windowMs).toISOString();
}

/**
 * Throws when the operator has no use left. On its own this does not enforce the limit, because
 * other requests may be running: `recordLimitedAction` does.
 */
export async function assertActionAllowed(
  db: D1Database,
  actorEmail: string,
  actionType: LimitedActionType,
  nowMs: number,
): Promise<void> {
  const { maxUses, windowMs } = ACTION_LIMITS[actionType];
  // A place becomes free when the oldest of the last `maxUses` uses leaves the window.
  const blockingUse = await db
    .prepare(
      `SELECT created_at_utc ${RECENT_USES_SQL} ORDER BY created_at_utc DESC LIMIT 1 OFFSET ?`,
    )
    .bind(actorEmail, actionType, windowStartUtc(actionType, nowMs), maxUses - 1)
    .first<{ created_at_utc: string }>();

  if (blockingUse) {
    const retryAtMs = Date.parse(blockingUse.created_at_utc) + windowMs;
    throw new ActionLimitError(actionType, new Date(retryAtMs).toISOString());
  }
}

/**
 * Writes the audit row that uses up one place, or throws when none is left. The count and the
 * insert are one statement, so simultaneous requests cannot pass the limit. Call it before
 * returning any data.
 */
export async function recordLimitedAction(
  db: D1Database,
  input: LimitedActionInput,
  nowMs: number,
): Promise<void> {
  const { actorEmail, actionType } = input;
  const result = await db
    .prepare(
      `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
       SELECT ?, ?, ?, ?, ?
       WHERE (SELECT COUNT(*) ${RECENT_USES_SQL}) < ?`,
    )
    .bind(
      actorEmail,
      actionType,
      input.targetId ?? null,
      JSON.stringify(input.metadata ?? {}),
      new Date(nowMs).toISOString(),
      actorEmail,
      actionType,
      windowStartUtc(actionType, nowMs),
      ACTION_LIMITS[actionType].maxUses,
    )
    .run();

  if (result.meta.changes !== 1) {
    await assertActionAllowed(db, actorEmail, actionType, nowMs);
    throw new Error(`The ${actionType} audit row was not written.`);
  }
}
