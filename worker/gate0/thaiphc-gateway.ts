import { SONG_GEOGRAPHIC_SCOPE } from "../../shared/contracts.ts";

export const THAIPHC_ORIGIN = "https://api-thaiphc.hss.moph.go.th" as const;

export interface RawUpstreamCallResult {
  ok: boolean;
  httpStatus: number | null;
  latencyMs: number;
  responseBytes: number;
  errorCode: string | null;
  json: unknown;
}

function makeFailure(
  errorCode: string,
  latencyMs: number,
  httpStatus: number | null = null,
  responseBytes = 0,
): RawUpstreamCallResult {
  return {
    ok: false,
    httpStatus,
    latencyMs,
    responseBytes,
    errorCode,
    json: null,
  };
}

function buildHardcodedUrl(pathAndQuery: string): string {
  const url = new URL(pathAndQuery, THAIPHC_ORIGIN);
  if (url.origin !== THAIPHC_ORIGIN) {
    throw new Error("Upstream URL origin mismatch");
  }
  return url.toString();
}

async function executeUpstreamCall(
  fetchImpl: typeof fetch,
  pathAndQuery: string,
  init: RequestInit,
): Promise<RawUpstreamCallResult> {
  const url = buildHardcodedUrl(pathAndQuery);
  const startedAt = Date.now();

  let response: Response;
  try {
    response = await fetchImpl(url, {
      ...init,
      redirect: "manual",
    });
  } catch {
    return makeFailure("NETWORK_ERROR", Math.max(0, Date.now() - startedAt));
  }

  const latencyMs = Math.max(0, Date.now() - startedAt);
  const status = response.status;

  if (status >= 300 && status < 400) {
    return makeFailure("REDIRECT_REJECTED", latencyMs, status);
  }

  let rawBody: string;
  try {
    rawBody = await response.text();
  } catch {
    return makeFailure("BODY_READ_ERROR", latencyMs, status);
  }

  const responseBytes = new TextEncoder().encode(rawBody).byteLength;

  if (status < 200 || status >= 300) {
    return makeFailure(`HTTP_${status}`, latencyMs, status, responseBytes);
  }

  try {
    const parsed: unknown = JSON.parse(rawBody);
    return {
      ok: true,
      httpStatus: status,
      latencyMs,
      responseBytes,
      errorCode: null,
      json: parsed,
    };
  } catch {
    return makeFailure("INVALID_JSON", latencyMs, status, responseBytes);
  }
}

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
