import { createThaiPhcSyncGateway } from "../sync/thaiphc-sync-gateway.ts";
import { THAIPHC_ORIGIN, type RawUpstreamCallResult } from "../upstream/thaiphc-http.ts";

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
  const syncGateway = createThaiPhcSyncGateway(fetchImpl);
  return {
    loginJson: (username, password, clientId) =>
      syncGateway.loginJson(username, password, clientId),
    fetchAssignmentsPage1: (accessToken) =>
      syncGateway.fetchAssignmentsPage(accessToken, "active", 1, 1000),
    fetchSingleProfile: (accessToken, osmId) =>
      syncGateway.fetchVolunteerProfile(accessToken, osmId),
  };
}
