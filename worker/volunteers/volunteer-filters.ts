import type { ContentfulStatusCode } from "hono/utils/http-status";
import {
  isValidAllowanceStatusCode,
  isValidQualityRuleCode,
  isValidSongSubdistrictCode,
  type AllowanceStatusCode,
  type PresenceStatus,
  type QualityRuleCode,
  type VolunteerListResponse,
  type VolunteerSeverityFilter,
} from "../../shared/contracts.ts";
import { EFFECTIVE_HEALTH_SERVICE_EXPR, normalizeVillageNoKey } from "../quality/profile-sql.ts";
import { trimOrNull } from "./volunteer-helpers.ts";

export class VolunteerQueryError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: string;

  constructor(status: ContentfulStatusCode, code: string, message: string) {
    super(message);
    this.name = "VolunteerQueryError";
    this.status = status;
    this.code = code;
  }
}

export interface RawVolunteerFilterQueryParams {
  subdistrict?: string | null;
  village?: string | null;
  healthService?: string | null;
  severity?: string | null;
  ruleCode?: string | null;
  presenceStatus?: string | null;
  allowanceStatus?: string | null;
  hasNote?: string | null;
  q?: string | null;
}

export interface ValidatedVolunteerFilterQuery {
  subdistrictCode: string | null;
  villageNo: string | null;
  healthServiceCode: string | null;
  severity: VolunteerSeverityFilter | null;
  ruleCode: QualityRuleCode | null;
  presenceStatus: PresenceStatus | null;
  allowanceStatus: AllowanceStatusCode | null;
  hasNote: boolean | null;
  q: string | null;
}

export const VOLUNTEER_AUDIT_ORDER_BY_SQL = `ORDER BY
  CASE
    WHEN COALESCE(d.open_critical, 0) > 0 THEN 0
    WHEN COALESCE(d.open_warning, 0) > 0 THEN 1
    ELSE 2
  END ASC,
  COALESCE(d.open_critical, 0) DESC,
  COALESCE(d.open_warning, 0) DESC,
  COALESCE(NULLIF(TRIM(p.subdistrict_id), ''), '999999') ASC,
  CAST(COALESCE(NULLIF(LTRIM(TRIM(p.village_no), '0'), ''), '9999') AS INTEGER) ASC,
  COALESCE(NULLIF(TRIM(p.full_name), ''), NULLIF(TRIM(p.first_name), ''), '') ASC,
  p.osm_id ASC`;

function escapeLikePattern(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

function deriveCitizenSearchPattern(q: string): string | null {
  const compact = q.replace(/[-\s]/g, "");
  // Support masked citizen IDs like "1-5406-xxxxx-xx-x" -> prefix "15406%"
  const maskedMatch = /^(\d{3,12})[xX]+$/.exec(compact);
  if (maskedMatch?.[1]) {
    return `${maskedMatch[1]}%`;
  }
  // Support formatted citizen IDs with hyphens like "1-5406-00000-01-3" -> "%1540600000013%"
  if (/^\d{3,13}$/.test(compact) && compact !== q) {
    return `%${compact}%`;
  }
  return null;
}

export function validateVolunteerFilterQuery(
  raw: RawVolunteerFilterQueryParams,
): ValidatedVolunteerFilterQuery {
  const subdistrictCode = trimOrNull(raw.subdistrict);
  if (subdistrictCode !== null && !isValidSongSubdistrictCode(subdistrictCode)) {
    throw new VolunteerQueryError(
      400,
      "INVALID_SUBDISTRICT_CODE",
      "Subdistrict filter must be a valid Song district subdistrict code (540601-540608).",
    );
  }

  const villageNo = trimOrNull(raw.village);
  const healthServiceCode = trimOrNull(raw.healthService);

  const severityRaw = trimOrNull(raw.severity);
  let severity: VolunteerSeverityFilter | null = null;
  if (severityRaw !== null) {
    if (severityRaw !== "CRITICAL" && severityRaw !== "WARNING" && severityRaw !== "CLEAN") {
      throw new VolunteerQueryError(
        400,
        "INVALID_SEVERITY",
        "Severity filter must be one of CRITICAL, WARNING, or CLEAN.",
      );
    }
    severity = severityRaw;
  }

  const ruleCodeRaw = trimOrNull(raw.ruleCode);
  let ruleCode: QualityRuleCode | null = null;
  if (ruleCodeRaw !== null) {
    if (!isValidQualityRuleCode(ruleCodeRaw)) {
      throw new VolunteerQueryError(
        400,
        "INVALID_RULE_CODE",
        `Unknown quality rule code "${ruleCodeRaw}".`,
      );
    }
    ruleCode = ruleCodeRaw;
  }

  const presenceRaw = trimOrNull(raw.presenceStatus);
  let presenceStatus: PresenceStatus | null = null;
  if (presenceRaw !== null) {
    if (presenceRaw !== "ACTIVE" && presenceRaw !== "MISSING_IN_SOURCE") {
      throw new VolunteerQueryError(
        400,
        "INVALID_PRESENCE_STATUS",
        "Presence status must be ACTIVE or MISSING_IN_SOURCE.",
      );
    }
    presenceStatus = presenceRaw;
  }

  const allowanceRaw = trimOrNull(raw.allowanceStatus);
  let allowanceStatus: AllowanceStatusCode | null = null;
  if (allowanceRaw !== null) {
    if (!isValidAllowanceStatusCode(allowanceRaw)) {
      throw new VolunteerQueryError(
        400,
        "INVALID_ALLOWANCE_STATUS",
        "Allowance status must be 1, 2, or 0.",
      );
    }
    allowanceStatus = allowanceRaw;
  }

  const hasNoteRaw = trimOrNull(raw.hasNote);
  let hasNote: boolean | null = null;
  if (hasNoteRaw !== null) {
    if (hasNoteRaw === "true") {
      hasNote = true;
    } else if (hasNoteRaw === "false") {
      hasNote = false;
    } else {
      throw new VolunteerQueryError(
        400,
        "INVALID_HAS_NOTE",
        "hasNote filter must be true or false.",
      );
    }
  }

  const q = trimOrNull(raw.q);

  return {
    subdistrictCode,
    villageNo,
    healthServiceCode,
    severity,
    ruleCode,
    presenceStatus,
    allowanceStatus,
    hasNote,
    q,
  };
}

export function buildVolunteerWhereClause(query: ValidatedVolunteerFilterQuery): {
  whereSql: string;
  params: unknown[];
} {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (query.subdistrictCode !== null) {
    conditions.push("TRIM(p.subdistrict_id) = ?");
    params.push(query.subdistrictCode);
  }

  if (query.villageNo !== null) {
    const normalizedKey = normalizeVillageNoKey(query.villageNo);
    conditions.push(
      `(TRIM(p.village_code) = ? OR TRIM(p.village_no) = ? OR (p.village_no IS NOT NULL AND COALESCE(NULLIF(LTRIM(TRIM(p.village_no), '0'), ''), '0') = ?))`,
    );
    params.push(query.villageNo, query.villageNo, normalizedKey ?? query.villageNo);
  }

  if (query.healthServiceCode !== null) {
    conditions.push(`(${EFFECTIVE_HEALTH_SERVICE_EXPR}) = ?`);
    params.push(query.healthServiceCode);
  }

  if (query.severity === "CRITICAL") {
    conditions.push("COALESCE(d.open_critical, 0) > 0");
  } else if (query.severity === "WARNING") {
    conditions.push("COALESCE(d.open_critical, 0) = 0 AND COALESCE(d.open_warning, 0) > 0");
  } else if (query.severity === "CLEAN") {
    conditions.push("COALESCE(d.open_critical, 0) = 0 AND COALESCE(d.open_warning, 0) = 0");
  }

  if (query.ruleCode !== null) {
    conditions.push(
      `EXISTS (
        SELECT 1 FROM quality_defects qf
        WHERE qf.osm_id = p.osm_id
          AND qf.status = 'OPEN'
          AND qf.rule_code = ?
      )`,
    );
    params.push(query.ruleCode);
  }

  if (query.presenceStatus !== null) {
    conditions.push("p.presence_status = ?");
    params.push(query.presenceStatus);
  }

  if (query.allowanceStatus === "1" || query.allowanceStatus === "2") {
    conditions.push("TRIM(COALESCE(p.osm_showbbody, '')) = ?");
    params.push(query.allowanceStatus);
  } else if (query.allowanceStatus === "0") {
    conditions.push("TRIM(COALESCE(p.osm_showbbody, '')) NOT IN ('1', '2')");
  }

  if (query.hasNote === true) {
    conditions.push("EXISTS (SELECT 1 FROM tracking_notes tn WHERE tn.osm_id = p.osm_id)");
  } else if (query.hasNote === false) {
    conditions.push("NOT EXISTS (SELECT 1 FROM tracking_notes tn WHERE tn.osm_id = p.osm_id)");
  }

  if (query.q !== null) {
    const escapedLike = `%${escapeLikePattern(query.q)}%`;
    const likeClauses = [
      "COALESCE(p.full_name, '') LIKE ? ESCAPE '\\'",
      "COALESCE(p.first_name, '') LIKE ? ESCAPE '\\'",
      "COALESCE(p.last_name, '') LIKE ? ESCAPE '\\'",
      "(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')) LIKE ? ESCAPE '\\'",
      "COALESCE(p.osm_code, '') LIKE ? ESCAPE '\\'",
      "COALESCE(p.citizen_id, '') LIKE ? ESCAPE '\\'",
    ];
    const likeParams: unknown[] = [
      escapedLike,
      escapedLike,
      escapedLike,
      escapedLike,
      escapedLike,
      escapedLike,
    ];

    const citizenDerivedPattern = deriveCitizenSearchPattern(query.q);
    if (citizenDerivedPattern !== null) {
      likeClauses.push("COALESCE(p.citizen_id, '') LIKE ? ESCAPE '\\'");
      likeParams.push(citizenDerivedPattern);
    }

    conditions.push(`(${likeClauses.join(" OR ")})`);
    params.push(...likeParams);
  }

  return {
    whereSql: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
    params,
  };
}

export function toAppliedFiltersSummary(
  query: ValidatedVolunteerFilterQuery,
): VolunteerListResponse["appliedFilters"] {
  return {
    subdistrictCode: query.subdistrictCode,
    villageNo: query.villageNo,
    healthServiceCode: query.healthServiceCode,
    severity: query.severity,
    ruleCode: query.ruleCode,
    presenceStatus: query.presenceStatus,
    allowanceStatus: query.allowanceStatus,
    hasNote: query.hasNote,
    hasSearchQuery: query.q !== null,
  };
}
