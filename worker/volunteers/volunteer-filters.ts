import type { ContentfulStatusCode } from "hono/utils/http-status";
import {
  isValidAllowanceStatusCode,
  isValidHealthServiceFilterCode,
  isValidQualityRuleCode,
  isValidSongSubdistrictCode,
  MAX_VOLUNTEER_SEARCH_LENGTH,
  parseCompleteCitizenId,
  UNASSIGNED_HEALTH_SERVICE_CODE,
  type AllowanceStatusCode,
  type PresenceStatus,
  type QualityRuleCode,
  type VolunteerListResponse,
  type VolunteerSeverityFilter,
} from "../../shared/contracts.ts";
import {
  EFFECTIVE_HEALTH_SERVICE_EXPR,
  normalizeVillageNoKey,
  PRESENCE_STATUS_EXPR,
  QUALITY_CHECKED_EXPR,
} from "../quality/profile-sql.ts";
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
  /** The 13 digits, when `q` is a complete citizen ID. */
  citizenId: string | null;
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

/** Takes one parameter: the 13 digits. */
export const CITIZEN_ID_MATCH_SQL = "REPLACE(TRIM(COALESCE(p.citizen_id, '')), '-', '') = ?";

// Text that this search may match in part. Citizen IDs must stay out of this list.
const PARTIAL_MATCH_EXPRESSIONS = [
  "COALESCE(p.full_name, '')",
  "COALESCE(p.first_name, '')",
  "COALESCE(p.last_name, '')",
  "(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, ''))",
  "COALESCE(p.osm_code, '')",
];

// A village number, or the 8- or 9-digit code of a village in the district.
const VILLAGE_FILTER_RE = /^(?:\d{1,3}|5406\d{4,5})$/;

export function isValidVillageFilter(value: string): boolean {
  return VILLAGE_FILTER_RE.test(value);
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

  // Exports copy these two values into the audit log, so neither may carry free text.
  const villageNo = trimOrNull(raw.village);
  if (villageNo !== null && !isValidVillageFilter(villageNo)) {
    throw new VolunteerQueryError(
      400,
      "INVALID_VILLAGE",
      "Village filter must be a village number or a Song district village code.",
    );
  }

  const healthServiceCode = trimOrNull(raw.healthService);
  if (healthServiceCode !== null && !isValidHealthServiceFilterCode(healthServiceCode)) {
    throw new VolunteerQueryError(
      400,
      "INVALID_HEALTH_SERVICE",
      `Health service filter must be a health service code or ${UNASSIGNED_HEALTH_SERVICE_CODE}.`,
    );
  }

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
    if (
      presenceRaw !== "ACTIVE" &&
      presenceRaw !== "MISSING_IN_SOURCE" &&
      presenceRaw !== "RETIRED"
    ) {
      throw new VolunteerQueryError(
        400,
        "INVALID_PRESENCE_STATUS",
        "Presence status must be ACTIVE, MISSING_IN_SOURCE, or RETIRED.",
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
  if (q !== null && Array.from(q).length > MAX_VOLUNTEER_SEARCH_LENGTH) {
    throw new VolunteerQueryError(
      400,
      "SEARCH_TEXT_TOO_LONG",
      `Search text must be at most ${MAX_VOLUNTEER_SEARCH_LENGTH} characters.`,
    );
  }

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
    citizenId: q === null ? null : parseCompleteCitizenId(q),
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
    conditions.push(
      `COALESCE(d.open_critical, 0) = 0 AND COALESCE(d.open_warning, 0) = 0
       AND ${QUALITY_CHECKED_EXPR}`,
    );
  }

  if (query.ruleCode !== null) {
    conditions.push(
      `EXISTS (
        SELECT 1 FROM quality_defects qf
        WHERE qf.osm_id = p.osm_id
          AND qf.status = 'OPEN'
          AND qf.rule_code = ?
      ) AND ${QUALITY_CHECKED_EXPR}`,
    );
    params.push(query.ruleCode);
  }

  if (query.presenceStatus === null) {
    conditions.push(`(${PRESENCE_STATUS_EXPR}) != 'RETIRED'`);
  } else {
    conditions.push(`(${PRESENCE_STATUS_EXPR}) = ?`);
    params.push(query.presenceStatus);
  }

  if (query.allowanceStatus === "1" || query.allowanceStatus === "2") {
    conditions.push("TRIM(COALESCE(p.osm_showbbody, '')) = ?");
    params.push(query.allowanceStatus);
  } else if (query.allowanceStatus === "0") {
    conditions.push(
      "TRIM(COALESCE(p.osm_showbbody, '')) NOT IN ('1', '2') AND p.is_basic_record = 0",
    );
  }

  if (query.hasNote === true) {
    conditions.push("EXISTS (SELECT 1 FROM tracking_notes tn WHERE tn.osm_id = p.osm_id)");
  } else if (query.hasNote === false) {
    conditions.push("NOT EXISTS (SELECT 1 FROM tracking_notes tn WHERE tn.osm_id = p.osm_id)");
  }

  if (query.q !== null) {
    // LIKE ignores ASCII letter case, and so does LOWER here. D1 limits a LIKE pattern to 50 bytes,
    // about 16 Thai characters; INSTR has no such limit.
    const searchClauses = PARTIAL_MATCH_EXPRESSIONS.map(
      (expression) => `INSTR(LOWER(${expression}), LOWER(?)) > 0`,
    );
    params.push(...searchClauses.map(() => query.q));

    if (query.citizenId !== null) {
      searchClauses.push(CITIZEN_ID_MATCH_SQL);
      params.push(query.citizenId);
    }

    conditions.push(`(${searchClauses.join(" OR ")})`);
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
