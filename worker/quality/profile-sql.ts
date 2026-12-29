import {
  isValidHealthServiceFilterCode,
  UNASSIGNED_HEALTH_SERVICE_CODE,
  UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
  type DashboardFilterHealthServiceOption,
  type PresenceStatus,
  type VolunteerSeverity,
} from "../../shared/contracts.ts";

/**
 * Shared SQL expression classifying a volunteer profile's effective health service code.
 * Profiles with missing/empty health_service_id or an open CRITICAL_HEALTH_SERVICE_ID defect
 * (e.g. placeholder values like "-") map deterministically to UNASSIGNED across both
 * Quality Dashboard aggregations and Volunteer Audit List filtering.
 */
export const EFFECTIVE_HEALTH_SERVICE_EXPR = `CASE
  WHEN p.health_service_id IS NULL
    OR TRIM(p.health_service_id) = ''
    OR EXISTS (
      SELECT 1 FROM quality_defects qh
      WHERE qh.osm_id = p.osm_id
        AND qh.rule_code = 'CRITICAL_HEALTH_SERVICE_ID'
        AND qh.status = 'OPEN'
    )
  THEN '${UNASSIGNED_HEALTH_SERVICE_CODE}'
  ELSE TRIM(p.health_service_id)
END`;

/**
 * The presence status that the portal shows for a volunteer profile. osm_profiles cannot store
 * RETIRED: it is MISSING_IN_SOURCE with an open row in volunteer_retirements (migration 0007).
 */
export const PRESENCE_STATUS_EXPR = `CASE
  WHEN p.presence_status = 'MISSING_IN_SOURCE'
    AND EXISTS (
      SELECT 1 FROM volunteer_retirements vr
      WHERE vr.osm_id = p.osm_id
        AND vr.ended_at_utc IS NULL
    )
  THEN 'RETIRED'
  ELSE p.presence_status
END`;

/**
 * Quality Rules do not apply to a Retired volunteer, whose data nobody has to correct. Neither do they
 * to a Basic Record, which is not Retired between a return and the first fetch of the full profile.
 * Defects found before the retirement stay stored, and count again when the volunteer is active again.
 * Same rule as `isQualityChecked`.
 */
export const QUALITY_CHECKED_EXPR = `(p.is_basic_record = 0 AND (${PRESENCE_STATUS_EXPR}) != 'RETIRED')`;

/** Same rule as `QUALITY_CHECKED_EXPR`, for a row that has been read. */
export function isQualityChecked(row: {
  presence_status: PresenceStatus;
  is_basic_record: 0 | 1;
}): boolean {
  return row.is_basic_record === 0 && row.presence_status !== "RETIRED";
}

export function resolveSeverity(
  openCriticalCount: number,
  openWarningCount: number,
  isChecked: boolean,
): VolunteerSeverity {
  if (!isChecked) {
    return "NOT_CHECKED";
  }
  return openCriticalCount > 0 ? "CRITICAL" : openWarningCount > 0 ? "WARNING" : "CLEAN";
}

/**
 * Shared LEFT JOIN computing per-volunteer open CRITICAL and WARNING defect counts. It finds none for
 * a volunteer to whom Quality Rules do not apply.
 */
export const OPEN_DEFECT_COUNTS_JOIN = `LEFT JOIN (
  SELECT
    osm_id,
    SUM(CASE WHEN severity = 'CRITICAL' THEN 1 ELSE 0 END) AS open_critical,
    SUM(CASE WHEN severity = 'WARNING' THEN 1 ELSE 0 END) AS open_warning
  FROM quality_defects
  WHERE status = 'OPEN'
  GROUP BY osm_id
) d ON d.osm_id = p.osm_id AND ${QUALITY_CHECKED_EXPR}`;

export interface HealthServiceLookupSource {
  code: string;
  name_th: string;
  subdistrict_code: string | null;
}

/**
 * Builds stable health-service filter options with UNASSIGNED pinned first and assigned
 * facilities sorted in Thai collation order. Leaves out codes that the volunteer filters refuse.
 */
export function buildHealthServiceFilterOptions(
  lookupRows: readonly HealthServiceLookupSource[],
  observedCodes: readonly { code: string }[],
): DashboardFilterHealthServiceOption[] {
  const optionMap = new Map<string, DashboardFilterHealthServiceOption>();
  for (const lookup of lookupRows) {
    const code = lookup.code.trim();
    optionMap.set(code, {
      code,
      nameTh: lookup.name_th,
      subdistrictCode: lookup.subdistrict_code,
      isUnassigned: false,
    });
  }
  for (const row of observedCodes) {
    if (row.code === UNASSIGNED_HEALTH_SERVICE_CODE) {
      optionMap.set(UNASSIGNED_HEALTH_SERVICE_CODE, {
        code: UNASSIGNED_HEALTH_SERVICE_CODE,
        nameTh: UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
        subdistrictCode: null,
        isUnassigned: true,
      });
    } else if (!optionMap.has(row.code)) {
      optionMap.set(row.code, {
        code: row.code,
        nameTh: row.code,
        subdistrictCode: null,
        isUnassigned: false,
      });
    }
  }

  const options = Array.from(optionMap.values()).filter(({ code }) =>
    isValidHealthServiceFilterCode(code),
  );
  return options.sort((a, b) => {
    if (a.isUnassigned !== b.isUnassigned) {
      return a.isUnassigned ? -1 : 1;
    }
    return a.nameTh.localeCompare(b.nameTh, "th");
  });
}

/**
 * Normalizes a village number for zero-padding-insensitive comparison (e.g. "01" -> "1", "00" -> "0").
 */
export function normalizeVillageNoKey(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (/^\d+$/.test(trimmed)) {
    const stripped = trimmed.replace(/^0+/, "");
    return stripped.length > 0 ? stripped : "0";
  }
  return trimmed;
}
