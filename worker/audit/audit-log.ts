import type { D1Database } from "@cloudflare/workers-types";
import type { AuditActionType } from "../../shared/contracts.ts";

export interface AuditLogInput {
  actorEmail: string;
  actionType: AuditActionType;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  createdAtUtc?: string;
}

export async function writeAuditLog(db: D1Database, input: AuditLogInput): Promise<void> {
  const createdAtUtc = input.createdAtUtc ?? new Date().toISOString();
  const metadataJson = JSON.stringify(input.metadata ?? {});

  await db
    .prepare(
      `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(input.actorEmail, input.actionType, input.targetId ?? null, metadataJson, createdAtUtc)
    .run();
}
