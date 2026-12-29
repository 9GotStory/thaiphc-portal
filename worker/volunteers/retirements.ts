import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import {
  isValidRetirementReasonCode,
  RETIREMENT_REASON_CODES,
  type RecordRetirementReasonResponse,
  type RetirementReasonCode,
  type VolunteerRetirement,
} from "../../shared/contracts.ts";
import { buildAuditLogStatement } from "../audit/audit-log.ts";
import { PRESENCE_STATUS_EXPR } from "../quality/profile-sql.ts";
import { VolunteerQueryError } from "./volunteer-filters.ts";

export interface OpenRetirementDbRow {
  id: number;
  source_updated_at: string | null;
  reason_code: string | null;
  recorded_by_email: string | null;
  recorded_at_utc: string | null;
}

/** The current reason of volunteer `p`, or NULL. The highest id is the latest one recorded. */
export const RETIREMENT_REASON_EXPR = `(
  SELECT rr.reason_code
  FROM volunteer_retirements vr
  JOIN retirement_reasons rr ON rr.retirement_id = vr.id
  WHERE vr.osm_id = p.osm_id AND vr.ended_at_utc IS NULL
  ORDER BY rr.id DESC
  LIMIT 1
)`;

/** Returns no row unless the volunteer is retired now. */
export function buildOpenRetirementQuery(db: D1Database, osmId: string): D1PreparedStatement {
  return db
    .prepare(
      `SELECT vr.id, vr.source_updated_at, rr.reason_code, rr.recorded_by_email, rr.recorded_at_utc
       FROM osm_profiles p
       JOIN volunteer_retirements vr ON vr.osm_id = p.osm_id AND vr.ended_at_utc IS NULL
       LEFT JOIN retirement_reasons rr ON rr.id = (
         SELECT MAX(id) FROM retirement_reasons WHERE retirement_id = vr.id
       )
       WHERE p.osm_id = ? AND (${PRESENCE_STATUS_EXPR}) = 'RETIRED'`,
    )
    .bind(osmId);
}

export function toRetirementReasonCode(raw: string | null): RetirementReasonCode | null {
  return raw !== null && isValidRetirementReasonCode(raw) ? raw : null;
}

export function mapOpenRetirementRow(row: OpenRetirementDbRow): VolunteerRetirement {
  const code = toRetirementReasonCode(row.reason_code);
  return {
    sourceUpdatedAt: row.source_updated_at,
    reason:
      code !== null && row.recorded_by_email !== null && row.recorded_at_utc !== null
        ? { code, recordedByEmail: row.recorded_by_email, recordedAtUtc: row.recorded_at_utc }
        : null,
  };
}

function validateReasonCode(rawBody: unknown): RetirementReasonCode {
  const value =
    typeof rawBody === "object" && rawBody !== null && "reasonCode" in rawBody
      ? rawBody.reasonCode
      : undefined;
  if (typeof value !== "string" || !isValidRetirementReasonCode(value)) {
    throw new VolunteerQueryError(
      400,
      "INVALID_RETIREMENT_REASON",
      `reasonCode must be one of ${RETIREMENT_REASON_CODES.join(", ")}.`,
    );
  }
  return value;
}

/** Adds a reason to the volunteer's current retirement. Earlier reasons stay in the table. */
export async function recordRetirementReason(
  db: D1Database,
  rawOsmId: string,
  rawBody: unknown,
  actorEmail: string,
  now: () => number = Date.now,
): Promise<RecordRetirementReasonResponse> {
  const osmId = rawOsmId.trim();
  if (!osmId) {
    throw new VolunteerQueryError(400, "INVALID_OSM_ID", "Volunteer osmId is required.");
  }
  const code = validateReasonCode(rawBody);

  const retirement = await buildOpenRetirementQuery(db, osmId).first<OpenRetirementDbRow>();
  if (!retirement) {
    const profile = await db
      .prepare("SELECT 1 FROM osm_profiles WHERE osm_id = ?")
      .bind(osmId)
      .first();
    throw profile
      ? new VolunteerQueryError(
          409,
          "VOLUNTEER_NOT_RETIRED",
          `Volunteer "${osmId}" is not retired, so no retirement reason can be recorded.`,
        )
      : new VolunteerQueryError(
          404,
          "VOLUNTEER_NOT_FOUND",
          `Volunteer profile "${osmId}" was not found.`,
        );
  }

  const nowIso = new Date(now()).toISOString();
  await db.batch([
    db
      .prepare(
        `INSERT INTO retirement_reasons (
           retirement_id, reason_code, recorded_by_email, recorded_at_utc
         ) VALUES (?, ?, ?, ?)`,
      )
      .bind(retirement.id, code, actorEmail, nowIso),
    // Without the reason itself, which can be sensitive: retirement_reasons keeps every one.
    buildAuditLogStatement(db, {
      actorEmail,
      actionType: "RETIREMENT_REASON_RECORD",
      targetId: osmId,
      metadata: {
        operation: retirement.reason_code === null ? "CREATE" : "UPDATE",
        retirementId: retirement.id,
      },
      createdAtUtc: nowIso,
    }),
  ]);

  return { reason: { code, recordedByEmail: actorEmail, recordedAtUtc: nowIso } };
}
