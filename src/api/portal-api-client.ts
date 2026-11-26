import type {
  ApiErrorResponse,
  Gate0ProbeReport,
  OperatorSessionResponse,
} from "../../shared/contracts.ts";

export class PortalApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "PortalApiError";
    this.status = status;
    this.code = code;
  }
}

export interface PortalApiClient {
  getMe: () => Promise<OperatorSessionResponse>;
  runGate0Probe: () => Promise<Gate0ProbeReport>;
}

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    credentials: "same-origin",
    ...init,
    headers: {
      Accept: "application/json",
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let code = `HTTP_${response.status}`;
    let message = `Request failed with status ${response.status}`;
    try {
      const payload = (await response.json()) as Partial<ApiErrorResponse>;
      if (payload.error?.code) {
        code = payload.error.code;
      }
      if (payload.error?.message) {
        message = payload.error.message;
      }
    } catch {
      // Keep safe HTTP status fallback when response is non-JSON.
    }
    throw new PortalApiError(response.status, code, message);
  }

  return (await response.json()) as T;
}

export function createHttpPortalApiClient(): PortalApiClient {
  return {
    getMe: () => requestJson<OperatorSessionResponse>("/api/me"),
    runGate0Probe: () =>
      requestJson<Gate0ProbeReport>("/api/gate0/probe", {
        method: "POST",
      }),
  };
}
