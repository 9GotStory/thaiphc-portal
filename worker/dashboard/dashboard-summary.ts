import type { D1Database } from "@cloudflare/workers-types";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import {
  getQualityRuleDefinition,
  isValidSongSubdistrictCode,
  SONG_SUBDISTRICTS,
  UNASSIGNED_HEALTH_SERVICE_CODE,
  UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
  type DashboardFilterHealthServiceOption,
  type DashboardHealthServiceMetric,
  type DashboardKpis,
  type DashboardLastSyncInfo,
  type DashboardSubdistrictMetric,
  type DashboardSummaryFilters,
  type DashboardSummaryResponse,
  type DashboardTopMissingField,
  type QualityRuleCode,
  type SyncMode,
  type SyncRunStatus,
} from "../../shared/contracts.ts";

const TOP_MISSING_FIELDS_LIMIT = 15;

export class DashboardQueryError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: string;

  constructor(status: ContentfulStatusCode, code: string, message: string) {
    super(message);
    this.name = "DashboardQueryError";
    this.status = status;
    this.code = code;
  }
}

function roundPercent(part: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.round((part / total) * 1000) / 10;
}

const EFFECTIVE_HEALTH_SERVICE_EXPR = `CASE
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

const PROFILE_CLASSIFICATION_CTE = `WITH scoped_profiles AS (
  SELECT
    p.osm_id,
    NULLIF(TRIM(p.subdistrict_id), '') AS subdistrict_id,
    p.presence_status,
    ${EFFECTIVE_HEALTH_SERVICE_EXPR} AS effective_health_service_id,
    COALESCE(d.open_critical, 0) AS open_critical,
    COALESCE(d.open_warning, 0) AS open_warning
  FROM osm_profiles p
  LEFT JOIN (
    SELECT
      osm_id,
      SUM(CASE WHEN severity = 'CRITICAL' THEN 1 ELSE 0 END) AS open_critical,
      SUM(CASE WHEN severity = 'WARNING' THEN 1 ELSE 0 END) AS open_warning
    FROM quality_defects
    WHERE status = 'OPEN'
    GROUP BY osm_id
  ) d ON d.osm_id = p.osm_id
  WHERE (? IS NULL OR TRIM(p.subdistrict_id) = ?)
    AND (? IS NULL OR (${EFFECTIVE_HEALTH_SERVICE_EXPR}) = ?)
)`;

const PRESENCE_QUALITY_COUNT_SELECT = `
  SUM(CASE WHEN presence_status = 'ACTIVE' THEN 1 ELSE 0 END) AS active_total,
  SUM(CASE WHEN presence_status = 'ACTIVE' AND open_critical = 0 AND open_warning = 0 THEN 1 ELSE 0 END) AS clean_count,
  SUM(CASE WHEN presence_status = 'ACTIVE' AND open_critical > 0 THEN 1 ELSE 0 END) AS critical_count,
  SUM(CASE WHEN presence_status = 'ACTIVE' AND open_critical = 0 AND open_warning > 0 THEN 1 ELSE 0 END) AS warning_only_count,
  SUM(CASE WHEN presence_status = 'MISSING_IN_SOURCE' THEN 1 ELSE 0 END) AS missing_in_source_count`;

interface PresenceQualityAggCounts {
  active_total: number;
  clean_count: number;
  critical_count: number;
  warning_only_count: number;
  missing_in_source_count: number;
}

interface TopRuleDbRow {
  rule_code: QualityRuleCode;
  affected_count: number;
}

interface SubdistrictAggRow extends PresenceQualityAggCounts {
  subdistrict_id: string | null;
}

interface HealthServiceAggRow extends PresenceQualityAggCounts {
  health_service_code: string;
}

interface LookupSubdistrictRow {
  code: string;
  name_th: string;
}

interface LookupHealthServiceRow {
  code: string;
  name_th: string;
  subdistrict_code: string | null;
  subdistrict_name_th: string | null;
}

interface LastSyncDbRow {
  run_id: string;
  sync_mode: SyncMode;
  status: SyncRunStatus;
  started_at_utc: string;
  finished_at_utc: string | null;
}

export async function getDashboardSummary(
  db: D1Database,
  rawFilters: DashboardSummaryFilters = {},
): Promise<DashboardSummaryResponse> {
  const subdistrictParam = rawFilters.subdistrictCode?.trim() || null;
  if (subdistrictParam !== null && !isValidSongSubdistrictCode(subdistrictParam)) {
    throw new DashboardQueryError(
      400,
      "INVALID_SUBDISTRICT_CODE",
      "Subdistrict filter must be a valid Song district subdistrict code (540601-540608).",
    );
  }

  const healthServiceParam = rawFilters.healthServiceCode?.trim() || null;

  const [
    totalProfilesRow,
    lastSyncRow,
    lookupSubdistrictsRes,
    lookupHealthServicesRes,
    distinctHealthServicesRes,
    kpiRow,
    topRulesRes,
    subdistrictAggRes,
    healthServiceAggRes,
  ] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS cnt FROM osm_profiles").first<{ cnt: number }>(),
    db
      .prepare(
        `SELECT run_id, sync_mode, status, started_at_utc, finished_at_utc
         FROM sync_runs
         ORDER BY CASE WHEN status = 'COMPLETED' THEN 0 ELSE 1 END ASC,
                  COALESCE(finished_at_utc, started_at_utc) DESC
         LIMIT 1`,
      )
      .first<LastSyncDbRow>(),
    db.prepare("SELECT code, name_th FROM lookup_subdistricts").all<LookupSubdistrictRow>(),
    db
      .prepare(
        `SELECT code, name_th, subdistrict_code, subdistrict_name_th
         FROM lookup_health_services
         ORDER BY code ASC`,
      )
      .all<LookupHealthServiceRow>(),
    db
      .prepare(
        `SELECT DISTINCT ${EFFECTIVE_HEALTH_SERVICE_EXPR} AS code
         FROM osm_profiles p
         WHERE p.presence_status = 'ACTIVE'
         ORDER BY code ASC`,
      )
      .all<{ code: string }>(),
    db
      .prepare(
        `${PROFILE_CLASSIFICATION_CTE}
         SELECT ${PRESENCE_QUALITY_COUNT_SELECT}
         FROM scoped_profiles`,
      )
      .bind(subdistrictParam, subdistrictParam, healthServiceParam, healthServiceParam)
      .first<PresenceQualityAggCounts>(),
    db
      .prepare(
        `${PROFILE_CLASSIFICATION_CTE}
         SELECT
           q.rule_code,
           COUNT(DISTINCT q.osm_id) AS affected_count
         FROM quality_defects q
         INNER JOIN scoped_profiles sp ON sp.osm_id = q.osm_id
         WHERE sp.presence_status = 'ACTIVE'
           AND q.status = 'OPEN'
         GROUP BY q.rule_code, q.severity
         ORDER BY affected_count DESC,
                  CASE WHEN q.severity = 'CRITICAL' THEN 0 ELSE 1 END ASC,
                  q.rule_code ASC
         LIMIT ?`,
      )
      .bind(
        subdistrictParam,
        subdistrictParam,
        healthServiceParam,
        healthServiceParam,
        TOP_MISSING_FIELDS_LIMIT,
      )
      .all<TopRuleDbRow>(),
    db
      .prepare(
        `${PROFILE_CLASSIFICATION_CTE}
         SELECT subdistrict_id, ${PRESENCE_QUALITY_COUNT_SELECT}
         FROM scoped_profiles
         GROUP BY subdistrict_id`,
      )
      .bind(subdistrictParam, subdistrictParam, healthServiceParam, healthServiceParam)
      .all<SubdistrictAggRow>(),
    db
      .prepare(
        `${PROFILE_CLASSIFICATION_CTE}
         SELECT effective_health_service_id AS health_service_code, ${PRESENCE_QUALITY_COUNT_SELECT}
         FROM scoped_profiles
         GROUP BY effective_health_service_id`,
      )
      .bind(subdistrictParam, subdistrictParam, healthServiceParam, healthServiceParam)
      .all<HealthServiceAggRow>(),
  ]);

  const totalDistrictProfiles = totalProfilesRow?.cnt ?? 0;
  const hasData = totalDistrictProfiles > 0;

  const activeTotal = kpiRow?.active_total ?? 0;
  const cleanCount = kpiRow?.clean_count ?? 0;
  const criticalCount = kpiRow?.critical_count ?? 0;
  const warningOnlyCount = kpiRow?.warning_only_count ?? 0;
  const missingInSourceCount = kpiRow?.missing_in_source_count ?? 0;

  const kpis: DashboardKpis = {
    activeTotal,
    cleanCount,
    cleanPercent: roundPercent(cleanCount, activeTotal),
    criticalCount,
    criticalPercent: roundPercent(criticalCount, activeTotal),
    warningOnlyCount,
    warningOnlyPercent: roundPercent(warningOnlyCount, activeTotal),
    missingInSourceCount,
  };

  const topMissingFields: DashboardTopMissingField[] = topRulesRes.results.map((row) => {
    const def = getQualityRuleDefinition(row.rule_code);
    return {
      ruleCode: def.ruleCode,
      severity: def.severity,
      section: def.section,
      fieldName: def.fieldName,
      labelTh: def.labelTh,
      affectedCount: row.affected_count,
      affectedPercent: roundPercent(row.affected_count, activeTotal),
    };
  });

  const subdistrictNameMap = new Map<string, string>(
    lookupSubdistrictsRes.results.map((r) => [r.code, r.name_th]),
  );
  const subdistrictAggMap = new Map<string, SubdistrictAggRow>();
  for (const row of subdistrictAggRes.results) {
    if (row.subdistrict_id) {
      subdistrictAggMap.set(row.subdistrict_id, row);
    }
  }

  const subdistricts: DashboardSubdistrictMetric[] = SONG_SUBDISTRICTS.map((s) => {
    const agg = subdistrictAggMap.get(s.code);
    const sActive = agg?.active_total ?? 0;
    const sClean = agg?.clean_count ?? 0;
    return {
      subdistrictCode: s.code,
      subdistrictNameTh: subdistrictNameMap.get(s.code) ?? s.nameTh,
      activeTotal: sActive,
      cleanCount: sClean,
      cleanPercent: roundPercent(sClean, sActive),
      criticalCount: agg?.critical_count ?? 0,
      warningOnlyCount: agg?.warning_only_count ?? 0,
      missingInSourceCount: agg?.missing_in_source_count ?? 0,
    };
  });

  const healthServiceLookupMap = new Map<string, LookupHealthServiceRow>(
    lookupHealthServicesRes.results.map((r) => [r.code, r]),
  );
  const healthServiceAggMap = new Map<string, HealthServiceAggRow>(
    healthServiceAggRes.results.map((r) => [r.health_service_code, r]),
  );

  const healthServiceCodesToInclude = new Set<string>();
  if (hasData) {
    for (const row of healthServiceAggRes.results) {
      const isUnassigned = row.health_service_code === UNASSIGNED_HEALTH_SERVICE_CODE;
      // Avoid emitting an all-zero pinned UNASSIGNED row when only MISSING_IN_SOURCE profiles lack health_service_id
      if (
        isUnassigned &&
        (row.active_total ?? 0) === 0 &&
        healthServiceParam !== UNASSIGNED_HEALTH_SERVICE_CODE
      ) {
        continue;
      }
      healthServiceCodesToInclude.add(row.health_service_code);
    }
    // Include 0-volunteer district health services from lookup_health_services matching active filters
    for (const lookup of lookupHealthServicesRes.results) {
      if (healthServiceParam !== null && lookup.code !== healthServiceParam) {
        continue;
      }
      if (subdistrictParam !== null && lookup.subdistrict_code !== subdistrictParam) {
        continue;
      }
      healthServiceCodesToInclude.add(lookup.code);
    }
  }

  const healthServices: DashboardHealthServiceMetric[] = Array.from(healthServiceCodesToInclude)
    .map((code): DashboardHealthServiceMetric => {
      const isUnassigned = code === UNASSIGNED_HEALTH_SERVICE_CODE;
      const agg = healthServiceAggMap.get(code);
      const lookup = isUnassigned ? undefined : healthServiceLookupMap.get(code);
      const primarySubdistrictCode = lookup?.subdistrict_code ?? null;
      const primarySubdistrictNameTh =
        lookup?.subdistrict_name_th ??
        (primarySubdistrictCode
          ? (subdistrictNameMap.get(primarySubdistrictCode) ??
            SONG_SUBDISTRICTS.find((s) => s.code === primarySubdistrictCode)?.nameTh ??
            null)
          : null);

      const hActive = agg?.active_total ?? 0;
      const hClean = agg?.clean_count ?? 0;

      return {
        healthServiceCode: code,
        healthServiceNameTh: isUnassigned
          ? UNASSIGNED_HEALTH_SERVICE_LABEL_TH
          : (lookup?.name_th ?? code),
        primarySubdistrictCode,
        primarySubdistrictNameTh,
        isUnassigned,
        activeTotal: hActive,
        cleanCount: hClean,
        cleanPercent: roundPercent(hClean, hActive),
        criticalCount: agg?.critical_count ?? 0,
        warningOnlyCount: agg?.warning_only_count ?? 0,
        missingInSourceCount: agg?.missing_in_source_count ?? 0,
      };
    })
    .sort((a, b) => {
      if (a.isUnassigned !== b.isUnassigned) {
        return a.isUnassigned ? -1 : 1;
      }
      if (b.criticalCount !== a.criticalCount) {
        return b.criticalCount - a.criticalCount;
      }
      if (b.activeTotal !== a.activeTotal) {
        return b.activeTotal - a.activeTotal;
      }
      return a.healthServiceCode.localeCompare(b.healthServiceCode);
    });

  // Build stable filter dropdown options across the district
  const optionMap = new Map<string, DashboardFilterHealthServiceOption>();
  for (const lookup of lookupHealthServicesRes.results) {
    optionMap.set(lookup.code, {
      code: lookup.code,
      nameTh: lookup.name_th,
      subdistrictCode: lookup.subdistrict_code,
      isUnassigned: false,
    });
  }
  for (const row of distinctHealthServicesRes.results) {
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

  const healthServiceFilterOptions = Array.from(optionMap.values()).sort((a, b) => {
    if (a.isUnassigned !== b.isUnassigned) {
      return a.isUnassigned ? -1 : 1;
    }
    return a.nameTh.localeCompare(b.nameTh, "th");
  });

  const lastSync: DashboardLastSyncInfo | null = lastSyncRow
    ? {
        runId: lastSyncRow.run_id,
        syncMode: lastSyncRow.sync_mode,
        status: lastSyncRow.status,
        startedAtUtc: lastSyncRow.started_at_utc,
        finishedAtUtc: lastSyncRow.finished_at_utc,
      }
    : null;

  return {
    hasData,
    totalDistrictProfiles,
    filters: {
      subdistrictCode: subdistrictParam,
      healthServiceCode: healthServiceParam,
    },
    lastSync,
    kpis,
    topMissingFields,
    subdistricts,
    healthServices,
    filterOptions: {
      healthServices: healthServiceFilterOptions,
    },
  };
}
