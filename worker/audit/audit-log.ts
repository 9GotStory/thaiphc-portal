import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { AuditActionType } from "../../shared/contracts.ts";

/** An operator reaching the same volunteer again within this time counts as one access. */
export const REPEAT_ACCESS_WINDOW_MS = 10 * 60 * 1000;

export interface AuditLogInput {
  actorEmail: string;
  actionType: AuditActionType;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  createdAtUtc?: string;
}

export function buildAuditLogStatement(db: D1Database, input: AuditLogInput): D1PreparedStatement {
  const createdAtUtc = input.createdAtUtc ?? new Date().toISOString();
  const metadataJson = JSON.stringify(input.metadata ?? {});

  return db
    .prepare(
      `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(input.actorEmail, input.actionType, input.targetId ?? null, metadataJson, createdAtUtc);
}

export async function writeAuditLog(db: D1Database, input: AuditLogInput): Promise<void> {
  await buildAuditLogStatement(db, input).run();
}
