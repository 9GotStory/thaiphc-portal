import { SONG_GEOGRAPHIC_SCOPE } from "../../shared/contracts.ts";
import { executeUpstreamCall, type RawUpstreamCallResult } from "../upstream/thaiphc-http.ts";

export type LookupCatalogKey =
  | "subdistricts"
  | "villages"
  | "health_services"
  | "prefixes"
  | "occupations"
  | "education_levels"
  | "banks"
  | "official_positions"
  | "special_skills"
  | "club_positions"
  | "training_courses";

export interface LookupCatalogDefinition {
  key: LookupCatalogKey;
  tableName: string;
  pathAndQuery: string;
}

export const LOOKUP_CATALOG_DEFINITIONS: readonly LookupCatalogDefinition[] = [
  {
    key: "subdistricts",
    tableName: "lookup_subdistricts",
    pathAndQuery: `/api/v1/lookups/subdistricts?district_code=${SONG_GEOGRAPHIC_SCOPE.districtCode}`,
  },
  {
    key: "villages",
    tableName: "lookup_villages",
    pathAndQuery: `/api/v1/lookups/villages?province_code=${SONG_GEOGRAPHIC_SCOPE.provinceCode}&district_code=${SONG_GEOGRAPHIC_SCOPE.districtCode}`,
  },
  {
    key: "health_services",
    tableName: "lookup_health_services",
    pathAndQuery: `/api/v1/lookups/health-services?province_code=${SONG_GEOGRAPHIC_SCOPE.provinceCode}&district_code=${SONG_GEOGRAPHIC_SCOPE.districtCode}`,
  },
  {
    key: "prefixes",
    tableName: "lookup_prefixes",
    pathAndQuery: "/api/v1/lookups/prefixes",
  },
  {
    key: "occupations",
    tableName: "lookup_occupations",
    pathAndQuery: "/api/v1/lookups/occupations",
  },
  {
    key: "education_levels",
    tableName: "lookup_education_levels",
    pathAndQuery: "/api/v1/lookups/education-levels",
  },
  {
    key: "banks",
    tableName: "lookup_banks",
    pathAndQuery: "/api/v1/lookups/banks",
  },
  {
    key: "official_positions",
    tableName: "lookup_official_positions",
    pathAndQuery: "/api/v1/lookups/osm-official-positions",
  },
  {
    key: "special_skills",
    tableName: "lookup_special_skills",
    pathAndQuery: "/api/v1/lookups/osm-special-skills",
  },
  {
    key: "club_positions",
    tableName: "lookup_club_positions",
    pathAndQuery: "/api/v1/lookups/osm-club-positions",
  },
  {
    key: "training_courses",
    tableName: "lookup_training_courses",
    pathAndQuery: "/api/v1/lookups/osm-training-courses",
  },
] as const;

const LOOKUP_BY_KEY = new Map<LookupCatalogKey, LookupCatalogDefinition>(
  LOOKUP_CATALOG_DEFINITIONS.map((def) => [def.key, def]),
);

/** The approved volunteers who are in service, or those who retired (พ้นสภาพ). */
export type AssignmentsList = "active" | "retired";

export interface ThaiPhcSyncGateway {
  loginJson: (
    username: string,
    password: string,
    clientId: string,
  ) => Promise<RawUpstreamCallResult>;
  refreshToken: (refreshToken: string, clientId: string) => Promise<RawUpstreamCallResult>;
  fetchLookup: (
    accessToken: string,
    catalogKey: LookupCatalogKey,
  ) => Promise<RawUpstreamCallResult>;
  fetchAssignmentsPage: (
    accessToken: string,
    list: AssignmentsList,
    page: number,
    pageSize?: number,
  ) => Promise<RawUpstreamCallResult>;
  fetchVolunteerProfile: (accessToken: string, osmId: string) => Promise<RawUpstreamCallResult>;
}

export function createThaiPhcSyncGateway(fetchImpl: typeof fetch = fetch): ThaiPhcSyncGateway {
  return {
    loginJson(username, password, clientId) {
      return executeUpstreamCall(fetchImpl, "/api/v1/auth/login/json", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ username, password, client_id: clientId }),
      });
    },

    refreshToken(refreshToken, clientId) {
      return executeUpstreamCall(fetchImpl, "/api/v1/auth/token/refresh", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ refresh_token: refreshToken, client_id: clientId }),
      });
    },

    fetchLookup(accessToken, catalogKey) {
      const def = LOOKUP_BY_KEY.get(catalogKey);
      if (!def) {
        throw new Error(`Unsupported lookup catalog: ${catalogKey}`);
      }
      return executeUpstreamCall(fetchImpl, def.pathAndQuery, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
      });
    },

    fetchAssignmentsPage(accessToken, list, page, pageSize = 1000) {
      // ThaiPHC returns the active list when these two are empty.
      const osmStatus = list === "retired" ? "inactive" : "";
      const params = new URLSearchParams({
        provinceCode: SONG_GEOGRAPHIC_SCOPE.provinceCode,
        districtCode: SONG_GEOGRAPHIC_SCOPE.districtCode,
        approval_status: "approved",
        osmStatus,
        osm_status: osmStatus,
        page: String(page),
        pageSize: String(pageSize),
      });
      return executeUpstreamCall(fetchImpl, `/api/v1/dashboard/assignments?${params.toString()}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
      });
    },

    fetchVolunteerProfile(accessToken, osmId) {
      const safeId = encodeURIComponent(osmId);
      return executeUpstreamCall(fetchImpl, `/api/v1/osm/${safeId}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
      });
    },
  };
}
