import { SONG_GEOGRAPHIC_SCOPE } from "../../shared/contracts.ts";
import {
  executeUpstreamCall,
  THAIPHC_ORIGIN,
  type RawUpstreamCallResult,
} from "../upstream/thaiphc-http.ts";

export { THAIPHC_ORIGIN, type RawUpstreamCallResult };

export interface ThaiPhcGate0Gateway {
  loginJson: (
    username: string,
    password: string,
    clientId: string,
  ) => Promise<RawUpstreamCallResult>;
  fetchAssignmentsPage1: (accessToken: string) => Promise<RawUpstreamCallResult>;
  fetchSingleProfile: (accessToken: string, osmId: string) => Promise<RawUpstreamCallResult>;
}

export function createThaiPhcGate0Gateway(fetchImpl: typeof fetch = fetch): ThaiPhcGate0Gateway {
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

    fetchAssignmentsPage1(accessToken) {
      const params = new URLSearchParams({
        provinceCode: SONG_GEOGRAPHIC_SCOPE.provinceCode,
        districtCode: SONG_GEOGRAPHIC_SCOPE.districtCode,
        approval_status: "approved",
        osmStatus: "",
        osm_status: "",
        page: "1",
        pageSize: "1000",
      });
      return executeUpstreamCall(fetchImpl, `/api/v1/dashboard/assignments?${params.toString()}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
      });
    },

    fetchSingleProfile(accessToken, osmId) {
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
