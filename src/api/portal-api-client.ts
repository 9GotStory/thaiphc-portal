import type {
  ActiveSyncResponse,
  ApiErrorResponse,
  DashboardSummaryFilters,
  DashboardSummaryResponse,
  Gate0ProbeReport,
  OperatorSessionResponse,
  PauseSyncResponse,
  PlanSyncRequest,
  PlanSyncResponse,
  RetryFailedSyncResponse,
  SyncRunFailuresResponse,
  SyncRunsResponse,
  SyncRunSummary,
  SyncStepResponse,
} from "../../shared/contracts.ts";

export class PortalApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly activeRun?: SyncRunSummary;

  constructor(status: number, code: string, message: string, activeRun?: SyncRunSummary) {
    super(message);
    this.name = "PortalApiError";
    this.status = status;
    this.code = code;
    this.activeRun = activeRun;
  }
}

export interface PortalApiClient {
  getMe: () => Promise<OperatorSessionResponse>;
  getDashboardSummary: (filters?: DashboardSummaryFilters) => Promise<DashboardSummaryResponse>;
  runGate0Probe: () => Promise<Gate0ProbeReport>;
  getSyncRuns: () => Promise<SyncRunsResponse>;
  getActiveSync: () => Promise<ActiveSyncResponse>;
  planSync: (request?: PlanSyncRequest) => Promise<PlanSyncResponse>;
  stepSync: (runId: string) => Promise<SyncStepResponse>;
  pauseSync: (runId: string) => Promise<PauseSyncResponse>;
  retryFailedSync: (runId: string) => Promise<RetryFailedSyncResponse>;
  getSyncRunFailures: (runId: string) => Promise<SyncRunFailuresResponse>;
}

interface ExtendedApiErrorResponse extends Partial<ApiErrorResponse> {
  activeRun?: SyncRunSummary;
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
    let activeRun: SyncRunSummary | undefined;
    try {
      const payload = (await response.json()) as ExtendedApiErrorResponse;
      if (payload.error?.code) {
        code = payload.error.code;
      }
      if (payload.error?.message) {
        message = payload.error.message;
      }
      if (payload.activeRun) {
        activeRun = payload.activeRun;
      }
    } catch {
      // Keep safe HTTP status fallback when response is non-JSON.
    }
    throw new PortalApiError(response.status, code, message, activeRun);
  }

  return (await response.json()) as T;
}

export function createHttpPortalApiClient(): PortalApiClient {
  return {
    getMe: () => requestJson<OperatorSessionResponse>("/api/me"),
    getDashboardSummary: (filters?: DashboardSummaryFilters) => {
      const params = new URLSearchParams();
      if (filters?.subdistrictCode) {
        params.set("subdistrict", filters.subdistrictCode);
      }
      if (filters?.healthServiceCode) {
        params.set("healthService", filters.healthServiceCode);
      }
      const query = params.toString();
      return requestJson<DashboardSummaryResponse>(
        query.length > 0 ? `/api/dashboard/summary?${query}` : "/api/dashboard/summary",
      );
    },
    runGate0Probe: () =>
      requestJson<Gate0ProbeReport>("/api/gate0/probe", {
        method: "POST",
      }),
    getSyncRuns: () => requestJson<SyncRunsResponse>("/api/sync/runs"),
    getActiveSync: () => requestJson<ActiveSyncResponse>("/api/sync/active"),
    planSync: (request?: PlanSyncRequest) =>
      requestJson<PlanSyncResponse>("/api/sync/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request ?? { mode: "INCREMENTAL" }),
      }),
    stepSync: (runId: string) =>
      requestJson<SyncStepResponse>(`/api/sync/${encodeURIComponent(runId)}/step`, {
        method: "POST",
      }),
    pauseSync: (runId: string) =>
      requestJson<PauseSyncResponse>(`/api/sync/${encodeURIComponent(runId)}/pause`, {
        method: "POST",
      }),
    retryFailedSync: (runId: string) =>
      requestJson<RetryFailedSyncResponse>(`/api/sync/${encodeURIComponent(runId)}/retry-failed`, {
        method: "POST",
      }),
    getSyncRunFailures: (runId: string) =>
      requestJson<SyncRunFailuresResponse>(`/api/sync/${encodeURIComponent(runId)}/failures`),
  };
}
