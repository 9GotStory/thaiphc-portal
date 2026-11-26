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

const DEFAULT_UPSTREAM_TIMEOUT_MS = 15_000;

function isTimeoutError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("name" in error)) {
    return false;
  }
  const name = (error as { name?: unknown }).name;
  return name === "TimeoutError" || name === "AbortError";
}

export async function executeUpstreamCall(
  fetchImpl: typeof fetch,
  pathAndQuery: string,
  init: RequestInit,
): Promise<RawUpstreamCallResult> {
  const url = buildHardcodedUrl(pathAndQuery);
  const startedAt = Date.now();
  const controller = init.signal ? null : new AbortController();
  const timeoutId = controller
    ? setTimeout(() => {
        controller.abort();
      }, DEFAULT_UPSTREAM_TIMEOUT_MS)
    : null;

  let response: Response;
  try {
    response = await fetchImpl(url, {
      ...init,
      signal: init.signal ?? controller?.signal,
      redirect: "manual",
    });
  } catch (error) {
    return makeFailure(
      isTimeoutError(error) ? "TIMEOUT" : "NETWORK_ERROR",
      Math.max(0, Date.now() - startedAt),
    );
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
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
