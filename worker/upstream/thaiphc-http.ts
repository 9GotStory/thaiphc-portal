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

export async function executeUpstreamCall(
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
