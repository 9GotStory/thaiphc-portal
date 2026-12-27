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

/** Covers a whole call: connecting, the headers and the complete body. */
const UPSTREAM_TIMEOUT_MS = 15_000;

/**
 * The largest normal response should be an assignments page of 1,000 volunteers, so this allows
 * about 8 KiB for each. That is an estimate: no real response was measured. Before raising it,
 * consider that planning can hold several responses in the 128 MB of a Worker at once, and that
 * parsing a larger one takes more CPU time.
 */
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

function isTimeoutError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("name" in error)) {
    return false;
  }
  const name = (error as { name?: unknown }).name;
  return name === "TimeoutError" || name === "AbortError";
}

/** Reads a whole body as UTF-8. Returns null, and stops reading, once it is over the maximum. */
async function readLimitedBody(
  response: Response,
): Promise<{ text: string; byteLength: number } | null> {
  let text = "";
  let byteLength = 0;
  if (!response.body) {
    return { text, byteLength };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return { text: text + decoder.decode(), byteLength };
    }
    byteLength += value.byteLength;
    if (byteLength > MAX_RESPONSE_BYTES) {
      // Not awaited: the refusal does not depend on how the connection closes.
      reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function executeUpstreamCall(
  fetchImpl: typeof fetch,
  pathAndQuery: string,
  init: Omit<RequestInit, "signal" | "redirect">,
): Promise<RawUpstreamCallResult> {
  const url = buildHardcodedUrl(pathAndQuery);
  const startedAt = Date.now();
  const elapsedMs = () => Math.max(0, Date.now() - startedAt);

  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  // Aborting closes the connection. Racing against this promise ends the wait even if a read ignores it.
  const deadline = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      const timeout = new DOMException("ThaiPHC did not finish in time", "TimeoutError");
      reject(timeout);
      controller.abort(timeout);
    }, UPSTREAM_TIMEOUT_MS);
  });

  try {
    let response: Response;
    try {
      response = await Promise.race([
        fetchImpl(url, { ...init, signal: controller.signal, redirect: "manual" }),
        deadline,
      ]);
    } catch (error) {
      return makeFailure(isTimeoutError(error) ? "TIMEOUT" : "NETWORK_ERROR", elapsedMs());
    }

    const latencyMs = elapsedMs();
    const status = response.status;

    if (status >= 300 && status < 400) {
      return makeFailure("REDIRECT_REJECTED", latencyMs, status);
    }

    let body: Awaited<ReturnType<typeof readLimitedBody>>;
    try {
      body = await Promise.race([readLimitedBody(response), deadline]);
    } catch (error) {
      return makeFailure(
        isTimeoutError(error) ? "TIMEOUT" : "BODY_READ_ERROR",
        elapsedMs(),
        status,
      );
    }

    if (!body) {
      return makeFailure("RESPONSE_TOO_LARGE", latencyMs, status);
    }
    const responseBytes = body.byteLength;

    if (status < 200 || status >= 300) {
      return makeFailure(`HTTP_${status}`, latencyMs, status, responseBytes);
    }

    try {
      const parsed: unknown = JSON.parse(body.text);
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
  } finally {
    clearTimeout(timeoutId);
  }
}
