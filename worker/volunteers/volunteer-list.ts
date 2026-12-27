import type { D1Database } from "@cloudflare/workers-types";
import {
  ALLOWED_VOLUNTEER_PAGE_SIZES,
  getQualityRuleDefinition,
  isValidTrackingFollowUpStatus,
  SONG_SUBDISTRICTS,
  UNASSIGNED_HEALTH_SERVICE_CODE,
  UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
  type PresenceStatus,
  type QualityRuleCode,
  type QualitySeverity,
  type TrackingFollowUpStatus,
  type VolunteerAuditListItem,
  type VolunteerLatestNotePreview,
  type VolunteerListDefectSummary,
  type VolunteerListResponse,
  type VolunteerPageSize,
  type VolunteerSeverityFilter,
  type VolunteerVillageFilterOption,
} from "../../shared/contracts.ts";
import { maskThaiCitizenId } from "../privacy/pii-mask.ts";
import {
  buildHealthServiceFilterOptions,
  EFFECTIVE_HEALTH_SERVICE_EXPR,
  normalizeVillageNoKey,
  OPEN_DEFECT_COUNTS_JOIN,
} from "../quality/profile-sql.ts";
import { recordCitizenIdSearch } from "./citizen-id-search.ts";
import {
  buildVolunteerWhereClause,
  isValidHealthServiceFilter,
  isValidVillageFilter,
  toAppliedFiltersSummary,
  validateVolunteerFilterQuery,
  VOLUNTEER_AUDIT_ORDER_BY_SQL,
  VolunteerQueryError,
  type RawVolunteerFilterQueryParams,
  type ValidatedVolunteerFilterQuery,
} from "./volunteer-filters.ts";
import {
  normalizeAllowanceStatus,
  resolveVolunteerFullName,
  trimOrNull,
} from "./volunteer-helpers.ts";

export { VolunteerQueryError };

export interface RawVolunteerListQueryParams extends RawVolunteerFilterQueryParams {
  page?: string | null;
  pageSize?: string | null;
}

interface ValidatedVolunteerListQuery extends ValidatedVolunteerFilterQuery {
  page: number;
  pageSize: VolunteerPageSize;
}

interface VolunteerDbRow {
  osm_id: string;
  osm_code: string | null;
  citizen_id: string | null;
  prefix_id: string | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  subdistrict_id: string | null;
  village_no: string | null;
  village_name: string | null;
  village_code: string | null;
  effective_health_service_id: string;
  presence_status: PresenceStatus;
  osm_showbbody: string | null;
  detail_synced_at_utc: string | null;
  open_critical: number;
  open_warning: number;
}

interface OpenDefectDbRow {
  osm_id: string;
  rule_code: QualityRuleCode;
  severity: QualitySeverity;
}

interface LatestNoteDbRow {
  id: number;
  osm_id: string;
  follow_up_status: string;
  note_text: string;
  author_email: string;
  updated_at_utc: string;
}

interface LookupSubdistrictRow {
  code: string;
  name_th: string;
}

interface LookupVillageRow {
  code: string;
  village_code_8digit: string | null;
  name_th: string;
  village_no: string | null;
  subdistrict_code: string | null;
}

interface LookupHealthServiceRow {
  code: string;
  name_th: string;
  subdistrict_code: string | null;
}

interface LookupPrefixRow {
  code: string;
  name_th: string;
}

interface ObservedVillageRow {
  subdistrict_id: string;
  village_no: string;
  village_code: string | null;
  village_name: string | null;
}

function validateVolunteerListQuery(raw: RawVolunteerListQueryParams): ValidatedVolunteerListQuery {
  const baseFilters = validateVolunteerFilterQuery(raw);

  const pageRaw = trimOrNull(raw.page);
  let page = 1;
  if (pageRaw !== null) {
    if (!/^\d+$/.test(pageRaw)) {
      throw new VolunteerQueryError(400, "INVALID_PAGE", "Page must be a positive integer.");
    }
    const parsedPage = Number.parseInt(pageRaw, 10);
    if (!Number.isSafeInteger(parsedPage) || parsedPage < 1) {
      throw new VolunteerQueryError(400, "INVALID_PAGE", "Page must be at least 1.");
    }
    page = parsedPage;
  }

  const pageSizeRaw = trimOrNull(raw.pageSize);
  let pageSize: VolunteerPageSize = 25;
  if (pageSizeRaw !== null) {
    if (!/^\d+$/.test(pageSizeRaw)) {
      throw new VolunteerQueryError(
        400,
        "INVALID_PAGE_SIZE",
        "pageSize must be one of 25, 50, or 100.",
      );
    }
    const parsedSize = Number.parseInt(pageSizeRaw, 10);
    if (!(ALLOWED_VOLUNTEER_PAGE_SIZES as readonly number[]).includes(parsedSize)) {
      throw new VolunteerQueryError(
        400,
        "INVALID_PAGE_SIZE",
        "pageSize must be one of 25, 50, or 100.",
      );
    }
    pageSize = parsedSize as VolunteerPageSize;
  }

  return {
    ...baseFilters,
    page,
    pageSize,
  };
}

function compareVillageOptions(
  a: VolunteerVillageFilterOption,
  b: VolunteerVillageFilterOption,
): number {
  if (a.subdistrictCode !== b.subdistrictCode) {
    return a.subdistrictCode.localeCompare(b.subdistrictCode);
  }
  const numA = Number.parseInt(a.villageNo, 10);
  const numB = Number.parseInt(b.villageNo, 10);
  if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
    return numA - numB;
  }
  return a.villageNo.localeCompare(b.villageNo);
}

export async function listVolunteerAuditRows(
  db: D1Database,
  rawQuery: RawVolunteerListQueryParams,
  actorEmail: string,
  now: () => number = Date.now,
): Promise<VolunteerListResponse> {
  const query = validateVolunteerListQuery(rawQuery);
  await recordCitizenIdSearch(db, query, actorEmail, now());
  const { whereSql, params } = buildVolunteerWhereClause(query);
  const offset = (query.page - 1) * query.pageSize;

  const [
    districtTotalRow,
    filteredCountRow,
    pageRowsRes,
    lookupSubdistrictsRes,
    lookupVillagesRes,
    observedVillagesRes,
    lookupHealthServicesRes,
    distinctHealthServicesRes,
    lookupPrefixesRes,
  ] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS cnt FROM osm_profiles").first<{ cnt: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM osm_profiles p
         ${OPEN_DEFECT_COUNTS_JOIN}
         ${whereSql}`,
      )
      .bind(...params)
      .first<{ cnt: number }>(),
    db
      .prepare(
        `SELECT
           p.osm_id,
           p.osm_code,
           p.citizen_id,
           p.prefix_id,
           p.first_name,
           p.last_name,
           p.full_name,
           NULLIF(TRIM(p.subdistrict_id), '') AS subdistrict_id,
           NULLIF(TRIM(p.village_no), '') AS village_no,
           NULLIF(TRIM(p.village_name), '') AS village_name,
           NULLIF(TRIM(p.village_code), '') AS village_code,
           ${EFFECTIVE_HEALTH_SERVICE_EXPR} AS effective_health_service_id,
           p.presence_status,
           p.osm_showbbody,
           p.detail_synced_at_utc,
           COALESCE(d.open_critical, 0) AS open_critical,
           COALESCE(d.open_warning, 0) AS open_warning
           FROM osm_profiles p
           ${OPEN_DEFECT_COUNTS_JOIN}
           ${whereSql}
           ${VOLUNTEER_AUDIT_ORDER_BY_SQL}
           LIMIT ? OFFSET ?`,
      )
      .bind(...params, query.pageSize, offset)
      .all<VolunteerDbRow>(),
    db.prepare("SELECT code, name_th FROM lookup_subdistricts").all<LookupSubdistrictRow>(),
    db
      .prepare(
        `SELECT code, village_code_8digit, name_th, village_no, subdistrict_code
         FROM lookup_villages`,
      )
      .all<LookupVillageRow>(),
    db
      .prepare(
        `SELECT DISTINCT
           TRIM(subdistrict_id) AS subdistrict_id,
           TRIM(village_no) AS village_no,
           NULLIF(TRIM(village_code), '') AS village_code,
           NULLIF(TRIM(village_name), '') AS village_name
         FROM osm_profiles
         WHERE TRIM(COALESCE(subdistrict_id, '')) != ''
           AND TRIM(COALESCE(village_no, '')) != ''`,
      )
      .all<ObservedVillageRow>(),
    db
      .prepare(
        "SELECT code, name_th, subdistrict_code FROM lookup_health_services ORDER BY code ASC",
      )
      .all<LookupHealthServiceRow>(),
    db
      .prepare(
        `SELECT DISTINCT ${EFFECTIVE_HEALTH_SERVICE_EXPR} AS code
         FROM osm_profiles p
         ORDER BY code ASC`,
      )
      .all<{ code: string }>(),
    db.prepare("SELECT code, name_th FROM lookup_prefixes").all<LookupPrefixRow>(),
  ]);

  const pageRows = pageRowsRes.results;
  const pageOsmIds = pageRows.map((row) => row.osm_id);

  // Fetch open defects & latest tracking notes strictly for the current page's osm_ids
  const defectsByOsmId = new Map<string, VolunteerListDefectSummary[]>();
  const latestNoteByOsmId = new Map<string, VolunteerLatestNotePreview>();

  if (pageOsmIds.length > 0) {
    const placeholders = pageOsmIds.map(() => "?").join(", ");
    const [openDefectsRes, notesRes] = await Promise.all([
      db
        .prepare(
          `SELECT osm_id, rule_code, severity
           FROM quality_defects
           WHERE status = 'OPEN'
             AND osm_id IN (${placeholders})
           ORDER BY
             CASE WHEN severity = 'CRITICAL' THEN 0 ELSE 1 END ASC,
             rule_code ASC`,
        )
        .bind(...pageOsmIds)
        .all<OpenDefectDbRow>(),
      db
        .prepare(
          `SELECT id, osm_id, follow_up_status, note_text, author_email, updated_at_utc
           FROM tracking_notes
           WHERE osm_id IN (${placeholders})
           ORDER BY updated_at_utc DESC, id DESC`,
        )
        .bind(...pageOsmIds)
        .all<LatestNoteDbRow>(),
    ]);

    for (const defect of openDefectsRes.results) {
      const def = getQualityRuleDefinition(defect.rule_code);
      const list = defectsByOsmId.get(defect.osm_id) ?? [];
      list.push({
        ruleCode: def.ruleCode,
        severity: def.severity,
        labelTh: def.labelTh,
      });
      defectsByOsmId.set(defect.osm_id, list);
    }

    for (const note of notesRes.results) {
      if (!latestNoteByOsmId.has(note.osm_id)) {
        const followUpStatus: TrackingFollowUpStatus = isValidTrackingFollowUpStatus(
          note.follow_up_status,
        )
          ? note.follow_up_status
          : "NOT_STARTED";
        latestNoteByOsmId.set(note.osm_id, {
          id: note.id,
          followUpStatus,
          noteText: note.note_text,
          authorEmail: note.author_email,
          updatedAtUtc: note.updated_at_utc,
        });
      }
    }
  }

  const subdistrictNameMap = new Map<string, string>(
    SONG_SUBDISTRICTS.map((s) => [s.code, s.nameTh]),
  );
  for (const row of lookupSubdistrictsRes.results) {
    subdistrictNameMap.set(row.code.trim(), row.name_th);
  }

  const villageByCodeMap = new Map<string, LookupVillageRow>();
  const villageBySubdistrictNoMap = new Map<string, LookupVillageRow>();
  const villageOptionMap = new Map<string, VolunteerVillageFilterOption>();

  for (const v of lookupVillagesRes.results) {
    const code = v.code.trim();
    villageByCodeMap.set(code, v);
    if (v.village_code_8digit) {
      villageByCodeMap.set(v.village_code_8digit.trim(), v);
    }
    const subCode = v.subdistrict_code?.trim();
    const vKey = normalizeVillageNoKey(v.village_no);
    if (subCode && vKey) {
      villageBySubdistrictNoMap.set(`${subCode}:${vKey}`, v);
    }
    if (subCode && vKey && isValidVillageFilter(vKey)) {
      villageOptionMap.set(`${subCode}:${vKey}`, {
        subdistrictCode: subCode,
        villageNo: vKey,
        villageCode: code,
        villageNameTh: v.name_th,
      });
    }
  }

  for (const obs of observedVillagesRes.results) {
    const vKey = normalizeVillageNoKey(obs.village_no);
    if (!vKey || !isValidVillageFilter(vKey)) {
      continue;
    }
    const mapKey = `${obs.subdistrict_id}:${vKey}`;
    if (!villageOptionMap.has(mapKey)) {
      villageOptionMap.set(mapKey, {
        subdistrictCode: obs.subdistrict_id,
        villageNo: vKey,
        villageCode: obs.village_code,
        villageNameTh: obs.village_name,
      });
    }
  }

  const healthServiceNameMap = new Map<string, LookupHealthServiceRow>(
    lookupHealthServicesRes.results.map((row) => [row.code.trim(), row]),
  );
  const prefixMap = new Map<string, string>(
    lookupPrefixesRes.results.map((row) => [row.code.trim(), row.name_th]),
  );

  const items: VolunteerAuditListItem[] = pageRows.map((row) => {
    const subdistrictCode = row.subdistrict_id;
    const subdistrictNameTh = subdistrictCode
      ? (subdistrictNameMap.get(subdistrictCode) ?? subdistrictCode)
      : null;

    const vKey = normalizeVillageNoKey(row.village_no);
    const villageLookup =
      (row.village_code ? villageByCodeMap.get(row.village_code) : undefined) ??
      (subdistrictCode && vKey
        ? villageBySubdistrictNoMap.get(`${subdistrictCode}:${vKey}`)
        : undefined);
    const villageNameTh = villageLookup?.name_th ?? row.village_name ?? null;

    const isHealthServiceUnassigned =
      row.effective_health_service_id === UNASSIGNED_HEALTH_SERVICE_CODE;
    const healthServiceNameTh = isHealthServiceUnassigned
      ? UNASSIGNED_HEALTH_SERVICE_LABEL_TH
      : (healthServiceNameMap.get(row.effective_health_service_id)?.name_th ??
        row.effective_health_service_id);

    const severity: VolunteerSeverityFilter =
      row.open_critical > 0 ? "CRITICAL" : row.open_warning > 0 ? "WARNING" : "CLEAN";

    return {
      osmId: row.osm_id,
      osmCode: row.osm_code,
      fullName: resolveVolunteerFullName(row, prefixMap),
      citizenIdMasked: maskThaiCitizenId(row.citizen_id),
      subdistrictCode,
      subdistrictNameTh,
      villageNo: row.village_no,
      villageCode: row.village_code,
      villageNameTh,
      healthServiceCode: row.effective_health_service_id,
      healthServiceNameTh,
      isHealthServiceUnassigned,
      presenceStatus: row.presence_status,
      allowanceStatus: normalizeAllowanceStatus(row.osm_showbbody),
      severity,
      openCriticalCount: row.open_critical,
      openWarningCount: row.open_warning,
      openDefects: defectsByOsmId.get(row.osm_id) ?? [],
      latestNote: latestNoteByOsmId.get(row.osm_id) ?? null,
      detailSyncedAtUtc: row.detail_synced_at_utc,
    };
  });

  // Offer only codes that the filter accepts
  const healthServices = buildHealthServiceFilterOptions(
    lookupHealthServicesRes.results,
    distinctHealthServicesRes.results,
  ).filter((option) => isValidHealthServiceFilter(option.code));

  const villages = Array.from(villageOptionMap.values()).sort(compareVillageOptions);

  const total = filteredCountRow?.cnt ?? 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / query.pageSize);
  const districtTotal = districtTotalRow?.cnt ?? 0;

  return {
    items,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages,
      districtTotal,
    },
    appliedFilters: toAppliedFiltersSummary(query),
    filterOptions: {
      villages,
      healthServices,
    },
  };
}
