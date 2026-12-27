import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { AuditActionType } from "../../shared/contracts.ts";
import { REPEAT_ACCESS_WINDOW_MS } from "../audit/audit-log.ts";

/**
 * Records a Profile View, unless this operator's last recorded view of this profile is under
 * 10 minutes old. The check and the insert are one statement, so simultaneous requests count once.
 */
export function buildProfileViewStatement(
  db: D1Database,
  osmId: string,
  actorEmail: string,
  nowMs: number,
): D1PreparedStatement {
  const actionType = "PROFILE_VIEW" satisfies AuditActionType;
  const windowStartUtc = new Date(nowMs - REPEAT_ACCESS_WINDOW_MS).toISOString();

  return db
    .prepare(
      `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
       SELECT ?, ?, ?, '{}', ?
       WHERE NOT EXISTS (
         SELECT 1 FROM audit_logs
         WHERE actor_email = ? AND action_type = ? AND target_id = ? AND created_at_utc > ?
       )`,
    )
    .bind(
      actorEmail,
      actionType,
      osmId,
      new Date(nowMs).toISOString(),
      actorEmail,
      actionType,
      osmId,
      windowStartUtc,
    );
}
