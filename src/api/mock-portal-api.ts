import {
  SONG_GEOGRAPHIC_SCOPE,
  type Gate0ProbeReport,
  type OperatorSessionResponse,
} from "../../shared/contracts.ts";
import { PortalApiError, type PortalApiClient } from "./portal-api-client.ts";

export interface MockPortalApiOptions {
  session?: OperatorSessionResponse;
  meError?: PortalApiError;
  gate0Report?: Gate0ProbeReport;
  gate0Error?: PortalApiError;
}

export const DEFAULT_MOCK_SESSION: OperatorSessionResponse = {
  operator: {
    email: "officer.song@moph.go.th",
    authMode: "cloudflare_access",
  },
  environment: {
    appEnv: "staging",
    geographicScope: SONG_GEOGRAPHIC_SCOPE,
    gate0ProbeEnabled: true,
  },
};

export const DEFAULT_MOCK_GATE0_REPORT: Gate0ProbeReport = {
  executedAtUtc: "2026-11-26T09:30:00.000Z",
  overallStatus: "PASS",
  goNoGoRecommendation: "GO_CANDIDATE",
  upstreamOrigin: "https://api-thaiphc.hss.moph.go.th",
  readOnlyEnforced: true,
  redirectsDisabled: true,
  totalLatencyMs: 642,
  subrequestCount: 3,
  steps: {
    login: {
      ok: true,
      httpStatus: 200,
      latencyMs: 215,
      responseBytes: 812,
      errorCode: null,
      hasAccessToken: true,
      hasRefreshToken: true,
      expiresInSeconds: 600,
    },
    assignments: {
      ok: true,
      httpStatus: 200,
      latencyMs: 248,
      responseBytes: 184320,
      errorCode: null,
      returnedCount: 1000,
      reportedTotal: 1571,
      inScopeCount: 1000,
      outOfScopeCount: 0,
      sampleProfileAvailable: true,
    },
    singleProfile: {
      ok: true,
      httpStatus: 200,
      latencyMs: 179,
      responseBytes: 4210,
      errorCode: null,
      schemaChecks: {
        hasCoreIdentity: true,
        withinGeographicScope5406: true,
        hasSpouseField: true,
        hasChildrenField: true,
        hasOfficialPositionsField: true,
        hasSpecialSkillsField: true,
        hasClubPositionsField: true,
        hasTrainingsField: true,
        hasElearningField: true,
        unexpectedTopLevelKeys: [],
      },
    },
  },
};

export function createMockPortalApi(options?: MockPortalApiOptions): PortalApiClient {
  const session = options?.session ?? DEFAULT_MOCK_SESSION;
  const gate0Report = options?.gate0Report ?? DEFAULT_MOCK_GATE0_REPORT;

  return {
    async getMe() {
      if (options?.meError) {
        throw options.meError;
      }
      return session;
    },
    async runGate0Probe() {
      if (options?.gate0Error) {
        throw options.gate0Error;
      }
      if (!session.environment.gate0ProbeEnabled) {
        throw new PortalApiError(
          403,
          "GATE0_PROBE_DISABLED",
          "Gate 0 probe is disabled in this environment.",
        );
      }
      return gate0Report;
    },
  };
}
