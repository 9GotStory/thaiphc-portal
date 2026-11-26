import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { EvaluatedQualityDefect } from "./quality-rules.ts";

// 8 bound parameters per defect row -> 10 rows = 80 params (safely under D1's 100-param ceiling)
const DEFECT_UPSERT_CHUNK_SIZE = 10;

export function buildQualityDefectSyncStatements(
  db: D1Database,
  osmId: string,
  defects: readonly EvaluatedQualityDefect[],
  syncedAtUtc: string,
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];

  for (let i = 0; i < defects.length; i += DEFECT_UPSERT_CHUNK_SIZE) {
    const chunk = defects.slice(i, i + DEFECT_UPSERT_CHUNK_SIZE);
    const placeholders = chunk.map(() => "(?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, NULL)").join(", ");
    const params: unknown[] = [];

    for (const defect of chunk) {
      params.push(
        osmId,
        defect.ruleCode,
        defect.severity,
        defect.section,
        defect.fieldName,
        defect.defectReason,
        syncedAtUtc,
        syncedAtUtc,
      );
    }

    stmts.push(
      db
        .prepare(
          `INSERT INTO quality_defects (
             osm_id, rule_code, severity, section, field_name, defect_reason,
             status, first_detected_at_utc, last_detected_at_utc, resolved_at_utc
           ) VALUES ${placeholders}
           ON CONFLICT(osm_id, rule_code) DO UPDATE SET
             severity = excluded.severity,
             section = excluded.section,
             field_name = excluded.field_name,
             defect_reason = excluded.defect_reason,
             status = 'OPEN',
             last_detected_at_utc = excluded.last_detected_at_utc,
             resolved_at_utc = NULL`,
        )
        .bind(...params),
    );
  }

  if (defects.length === 0) {
    stmts.push(
      db
        .prepare(
          `UPDATE quality_defects
           SET status = 'RESOLVED', resolved_at_utc = ?
           WHERE osm_id = ? AND status = 'OPEN'`,
        )
        .bind(syncedAtUtc, osmId),
    );
  } else {
    const rulePlaceholders = defects.map(() => "?").join(", ");
    stmts.push(
      db
        .prepare(
          `UPDATE quality_defects
           SET status = 'RESOLVED', resolved_at_utc = ?
           WHERE osm_id = ? AND status = 'OPEN' AND rule_code NOT IN (${rulePlaceholders})`,
        )
        .bind(syncedAtUtc, osmId, ...defects.map((d) => d.ruleCode)),
    );
  }

  return stmts;
}
