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
  RecordRetirementReasonRequest,
  RecordRetirementReasonResponse,
  RetryFailedSyncResponse,
  StepSyncRequest,
  SyncRunFailuresResponse,
  SyncRunsResponse,
  SyncRunSummary,
  SyncStepResponse,
  TrackingNoteMutationResponse,
  UpdateTrackingNoteRequest,
  UpsertTrackingNoteRequest,
  VolunteerExportFilters,
  VolunteerExportMode,
  VolunteerExportResponse,
  VolunteerListFilters,
  VolunteerListResponse,
  VolunteerPiiRevealResponse,
  VolunteerProfileDetailResponse,
} from "../../shared/contracts.ts";

export class PortalApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly activeRun?: SyncRunSummary;
  /** Set when a limit was reached: the earliest time at which another attempt succeeds. */
  readonly retryAtUtc?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: { activeRun?: SyncRunSummary; retryAtUtc?: string },
  ) {
    super(message);
    this.name = "PortalApiError";
    this.status = status;
    this.code = code;
    this.activeRun = details?.activeRun;
    this.retryAtUtc = details?.retryAtUtc;
  }
}

export interface PortalApiClient {
  getMe: () => Promise<OperatorSessionResponse>;
  getDashboardSummary: (filters?: DashboardSummaryFilters) => Promise<DashboardSummaryResponse>;
  getVolunteers: (filters?: VolunteerListFilters) => Promise<VolunteerListResponse>;
  exportVolunteers: (
    mode: VolunteerExportMode,
    filters?: VolunteerExportFilters,
  ) => Promise<VolunteerExportResponse>;
  getVolunteerDetail: (osmId: string) => Promise<VolunteerProfileDetailResponse>;
  revealVolunteerPii: (osmId: string) => Promise<VolunteerPiiRevealResponse>;
  createTrackingNote: (
    osmId: string,
    request: UpsertTrackingNoteRequest,
  ) => Promise<TrackingNoteMutationResponse>;
  updateTrackingNote: (
    osmId: string,
    noteId: number,
    request: UpdateTrackingNoteRequest,
  ) => Promise<TrackingNoteMutationResponse>;
  recordRetirementReason: (
    osmId: string,
    request: RecordRetirementReasonRequest,
  ) => Promise<RecordRetirementReasonResponse>;
  runGate0Probe: () => Promise<Gate0ProbeReport>;
  getSyncRuns: () => Promise<SyncRunsResponse>;
  getActiveSync: () => Promise<ActiveSyncResponse>;
  planSync: (request?: PlanSyncRequest) => Promise<PlanSyncResponse>;
  stepSync: (runId: string, request?: StepSyncRequest) => Promise<SyncStepResponse>;
  pauseSync: (runId: string) => Promise<PauseSyncResponse>;
  retryFailedSync: (runId: string) => Promise<RetryFailedSyncResponse>;
  getSyncRunFailures: (runId: string) => Promise<SyncRunFailuresResponse>;
}

interface ExtendedApiErrorResponse extends Partial<ApiErrorResponse> {
  activeRun?: SyncRunSummary;
}

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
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
    let retryAtUtc: string | undefined;
    try {
      const payload = (await response.json()) as ExtendedApiErrorResponse;
      if (payload.error?.code) {
        code = payload.error.code;
      }
      if (payload.error?.message) {
        message = payload.error.message;
      }
      retryAtUtc = payload.error?.retryAtUtc;
      if (payload.activeRun) {
        activeRun = payload.activeRun;
      }
    } catch {
      // Keep safe HTTP status fallback when response is non-JSON.
    }
    throw new PortalApiError(response.status, code, message, { activeRun, retryAtUtc });
  }

  return (await response.json()) as T;
}

function appendVolunteerFilterParams(
  params: URLSearchParams,
  filters?: VolunteerExportFilters,
): void {
  if (filters?.subdistrictCode) {
    params.set("subdistrict", filters.subdistrictCode);
  }
  if (filters?.villageNo) {
    params.set("village", filters.villageNo);
  }
  if (filters?.healthServiceCode) {
    params.set("healthService", filters.healthServiceCode);
  }
  if (filters?.severity) {
    params.set("severity", filters.severity);
  }
  if (filters?.ruleCode) {
    params.set("ruleCode", filters.ruleCode);
  }
  if (filters?.presenceStatus) {
    params.set("presenceStatus", filters.presenceStatus);
  }
  if (filters?.allowanceStatus) {
    params.set("allowanceStatus", filters.allowanceStatus);
  }
  if (filters?.hasNote !== null && filters?.hasNote !== undefined) {
    params.set("hasNote", String(filters.hasNote));
  }
  if (filters?.q && filters.q.trim().length > 0) {
    params.set("q", filters.q.trim());
  }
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
    getVolunteers: (filters?: VolunteerListFilters) => {
      const params = new URLSearchParams();
      appendVolunteerFilterParams(params, filters);
      if (filters?.page !== undefined) {
        params.set("page", String(filters.page));
      }
      if (filters?.pageSize !== undefined) {
        params.set("pageSize", String(filters.pageSize));
      }
      const query = params.toString();
      return requestJson<VolunteerListResponse>(
        query.length > 0 ? `/api/volunteers?${query}` : "/api/volunteers",
      );
    },
    exportVolunteers: (mode: VolunteerExportMode, filters?: VolunteerExportFilters) => {
      const params = new URLSearchParams();
      params.set("mode", mode);
      appendVolunteerFilterParams(params, filters);
      return requestJson<VolunteerExportResponse>(`/api/export/volunteers?${params.toString()}`, {
        method: "POST",
        cache: "no-store",
      });
    },
    getVolunteerDetail: (osmId: string) =>
      requestJson<VolunteerProfileDetailResponse>(`/api/volunteers/${encodeURIComponent(osmId)}`),
    revealVolunteerPii: (osmId: string) =>
      requestJson<VolunteerPiiRevealResponse>(
        `/api/volunteers/${encodeURIComponent(osmId)}/reveal`,
        {
          method: "POST",
          cache: "no-store",
        },
      ),
    createTrackingNote: (osmId: string, request: UpsertTrackingNoteRequest) =>
      requestJson<TrackingNoteMutationResponse>(
        `/api/volunteers/${encodeURIComponent(osmId)}/notes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
        },
      ),
    updateTrackingNote: (osmId: string, noteId: number, request: UpdateTrackingNoteRequest) =>
      requestJson<TrackingNoteMutationResponse>(
        `/api/volunteers/${encodeURIComponent(osmId)}/notes/${noteId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
        },
      ),
    recordRetirementReason: (osmId: string, request: RecordRetirementReasonRequest) =>
      requestJson<RecordRetirementReasonResponse>(
        `/api/volunteers/${encodeURIComponent(osmId)}/retirement-reason`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
        },
      ),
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
    stepSync: (runId: string, request?: StepSyncRequest) =>
      requestJson<SyncStepResponse>(`/api/sync/${encodeURIComponent(runId)}/step`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request ?? {}),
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
