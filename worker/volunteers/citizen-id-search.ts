import type { D1Database } from "@cloudflare/workers-types";
import type { AuditActionType } from "../../shared/contracts.ts";
import { REPEAT_ACCESS_WINDOW_MS } from "../audit/audit-log.ts";
import { OPEN_DEFECT_COUNTS_JOIN } from "../quality/profile-sql.ts";
import {
  buildVolunteerWhereClause,
  CITIZEN_ID_MATCH_SQL,
  type ValidatedVolunteerFilterQuery,
} from "./volunteer-filters.ts";

/**
 * Records a search by a complete citizen ID: one row for each volunteer found, or one row
 * without a target when none was. Call it before returning results, so that a failed write
 * withholds them. Other searches are not recorded.
 *
 * A volunteer this operator already found under 10 minutes ago is not recorded again. A search
 * that finds nobody always is: without the digits, a repeat looks the same as a new guess.
 */
export async function recordCitizenIdSearch(
  db: D1Database,
  query: ValidatedVolunteerFilterQuery,
  actorEmail: string,
  nowMs: number,
): Promise<void> {
  if (query.citizenId === null) {
    return;
  }

  const actionType = "CITIZEN_ID_SEARCH" satisfies AuditActionType;
  const { whereSql, params } = buildVolunteerWhereClause(query);

  await db
    .prepare(
      `WITH found AS (
         SELECT p.osm_id
         FROM osm_profiles p
         ${OPEN_DEFECT_COUNTS_JOIN}
         ${whereSql} AND ${CITIZEN_ID_MATCH_SQL}
       )
       INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
       SELECT ?, ?, found.osm_id, '{"found":true}', ?
       FROM found
       WHERE NOT EXISTS (
         SELECT 1 FROM audit_logs a
         WHERE a.actor_email = ? AND a.action_type = ? AND a.target_id = found.osm_id
           AND a.created_at_utc > ?
       )
       UNION ALL
       SELECT ?, ?, NULL, '{"found":false}', ?
       WHERE NOT EXISTS (SELECT 1 FROM found)`,
    )
    .bind(
      ...params,
      query.citizenId,
      actorEmail,
      actionType,
      new Date(nowMs).toISOString(),
      actorEmail,
      actionType,
      new Date(nowMs - REPEAT_ACCESS_WINDOW_MS).toISOString(),
      actorEmail,
      actionType,
      new Date(nowMs).toISOString(),
    )
    .run();
}
