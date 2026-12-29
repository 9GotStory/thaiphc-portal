import {
  isValidSongSubdistrictCode,
  SONG_GEOGRAPHIC_SCOPE,
  SONG_SUBDISTRICTS,
  type ActiveSyncResponse,
  type DashboardSummaryFilters,
  type DashboardSummaryResponse,
  type Gate0ProbeReport,
  type OperatorSessionResponse,
  type PauseSyncResponse,
  type PlanSyncRequest,
  type PlanSyncResponse,
  type RetryFailedSyncResponse,
  type StepSyncRequest,
  type SyncQueueFailureItem,
  type SyncRunFailuresResponse,
  type SyncRunsResponse,
  type SyncRunSummary,
  type SyncStepResponse,
  type RecordRetirementReasonRequest,
  type RecordRetirementReasonResponse,
  type RetirementReason,
  type TrackingNoteItem,
  type TrackingNoteMutationResponse,
  type UpdateTrackingNoteRequest,
  type UpsertTrackingNoteRequest,
  type VolunteerExportFilters,
  type VolunteerExportMode,
  type VolunteerExportResponse,
  type VolunteerListFilters,
  type VolunteerListResponse,
  type VolunteerPiiRevealResponse,
  type VolunteerProfileDetailResponse,
} from "../../shared/contracts.ts";
import { PortalApiError, type PortalApiClient } from "./portal-api-client.ts";

export interface MockPortalApiOptions {
  session?: OperatorSessionResponse;
  meError?: PortalApiError;
  dashboardSummary?:
    DashboardSummaryResponse | ((filters?: DashboardSummaryFilters) => DashboardSummaryResponse);
  dashboardSummaryError?: PortalApiError;
  volunteers?: VolunteerListResponse | ((filters?: VolunteerListFilters) => VolunteerListResponse);
  volunteersError?: PortalApiError;
  exportVolunteers?:
    | VolunteerExportResponse
    | ((mode: VolunteerExportMode, filters?: VolunteerExportFilters) => VolunteerExportResponse);
  exportVolunteersError?: PortalApiError;
  volunteerDetails?:
    | Record<string, VolunteerProfileDetailResponse>
    | ((osmId: string) => VolunteerProfileDetailResponse);
  volunteerDetailError?: PortalApiError;
  volunteerPiiReveals?:
    Record<string, VolunteerPiiRevealResponse> | ((osmId: string) => VolunteerPiiRevealResponse);
  volunteerPiiRevealError?: PortalApiError;
  onCreateTrackingNote?: (osmId: string, note: TrackingNoteItem) => void;
  onUpdateTrackingNote?: (osmId: string, note: TrackingNoteItem) => void;
  gate0Report?: Gate0ProbeReport;
  gate0Error?: PortalApiError;
  syncRuns?: SyncRunSummary[];
  activeSync?: ActiveSyncResponse;
  syncFailuresByRun?: Record<string, SyncQueueFailureItem[]>;
  planSyncError?: PortalApiError;
  stepSyncError?: PortalApiError;
  pauseSyncError?: PortalApiError;
  retryFailedError?: PortalApiError;
}

export const EMPTY_MOCK_DASHBOARD_SUMMARY: DashboardSummaryResponse = {
  hasData: false,
  totalDistrictProfiles: 0,
  filters: {
    subdistrictCode: null,
    healthServiceCode: null,
  },
  lastSync: null,
  kpis: {
    activeTotal: 0,
    cleanCount: 0,
    cleanPercent: 0,
    criticalCount: 0,
    criticalPercent: 0,
    warningOnlyCount: 0,
    warningOnlyPercent: 0,
    missingInSourceCount: 0,
  },
  topMissingFields: [],
  subdistricts: SONG_SUBDISTRICTS.map((s) => ({
    subdistrictCode: s.code,
    subdistrictNameTh: s.nameTh,
    activeTotal: 0,
    cleanCount: 0,
    cleanPercent: 0,
    criticalCount: 0,
    warningOnlyCount: 0,
    missingInSourceCount: 0,
  })),
  healthServices: [],
  filterOptions: {
    healthServices: [],
  },
};

export const EMPTY_MOCK_VOLUNTEER_LIST: VolunteerListResponse = {
  items: [],
  pagination: {
    page: 1,
    pageSize: 25,
    total: 0,
    totalPages: 0,
    districtTotal: 0,
  },
  appliedFilters: {
    subdistrictCode: null,
    villageNo: null,
    healthServiceCode: null,
    severity: null,
    ruleCode: null,
    presenceStatus: null,
    allowanceStatus: null,
    hasNote: null,
    hasSearchQuery: false,
  },
  filterOptions: {
    villages: [],
    healthServices: [],
  },
};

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
  const runs: SyncRunSummary[] = [...(options?.syncRuns ?? [])];
  const failuresByRun = new Map<string, SyncQueueFailureItem[]>(
    Object.entries(options?.syncFailuresByRun ?? {}).map(([runId, items]) => [runId, [...items]]),
  );
  let activeState: ActiveSyncResponse = options?.activeSync ?? {
    activeRun: null,
    isStale: false,
  };
  let runCounter = 0;
  let nextNoteId = 1000;
  const detailsStore = new Map<string, VolunteerProfileDetailResponse>(
    options?.volunteerDetails && typeof options.volunteerDetails !== "function"
      ? Object.entries(options.volunteerDetails).map(([id, detail]) => [
          id,
          { ...detail, trackingNotes: [...detail.trackingNotes] },
        ])
      : [],
  );

  return {
    async getMe() {
      if (options?.meError) {
        throw options.meError;
      }
      return session;
    },
    async getDashboardSummary(filters?: DashboardSummaryFilters) {
      if (options?.dashboardSummaryError) {
        throw options.dashboardSummaryError;
      }
      if (typeof options?.dashboardSummary === "function") {
        return options.dashboardSummary(filters);
      }
      if (options?.dashboardSummary) {
        return options.dashboardSummary;
      }
      return EMPTY_MOCK_DASHBOARD_SUMMARY;
    },
    async getVolunteers(filters?: VolunteerListFilters) {
      if (options?.volunteersError) {
        throw options.volunteersError;
      }
      if (typeof options?.volunteers === "function") {
        return options.volunteers(filters);
      }
      if (options?.volunteers) {
        return options.volunteers;
      }
      return EMPTY_MOCK_VOLUNTEER_LIST;
    },
    async exportVolunteers(
      mode: VolunteerExportMode,
      filters?: VolunteerExportFilters,
    ): Promise<VolunteerExportResponse> {
      if (options?.exportVolunteersError) {
        throw options.exportVolunteersError;
      }
      if (typeof options?.exportVolunteers === "function") {
        return options.exportVolunteers(mode, filters);
      }
      if (options?.exportVolunteers) {
        return options.exportVolunteers;
      }
      const appliedFilters = {
        subdistrictCode: filters?.subdistrictCode ?? null,
        villageNo: filters?.villageNo ?? null,
        healthServiceCode: filters?.healthServiceCode ?? null,
        severity: filters?.severity ?? null,
        ruleCode: filters?.ruleCode ?? null,
        presenceStatus: filters?.presenceStatus ?? null,
        allowanceStatus: filters?.allowanceStatus ?? null,
        hasNote: filters?.hasNote ?? null,
        hasSearchQuery: Boolean(filters?.q?.trim()),
      };
      const exportedAtUtc = new Date().toISOString();
      if (mode === "safe") {
        return {
          mode: "safe",
          exportedAtUtc,
          total: 0,
          appliedFilters,
          items: [],
        };
      }
      return {
        mode: "full",
        exportedAtUtc,
        total: 0,
        appliedFilters,
        items: [],
      };
    },
    async getVolunteerDetail(osmId: string): Promise<VolunteerProfileDetailResponse> {
      if (options?.volunteerDetailError) {
        throw options.volunteerDetailError;
      }
      if (typeof options?.volunteerDetails === "function") {
        return options.volunteerDetails(osmId);
      }
      const found = detailsStore.get(osmId);
      if (!found) {
        throw new PortalApiError(
          404,
          "VOLUNTEER_NOT_FOUND",
          `Volunteer profile "${osmId}" was not found.`,
        );
      }
      return { ...found, trackingNotes: [...found.trackingNotes] };
    },
    async revealVolunteerPii(osmId: string): Promise<VolunteerPiiRevealResponse> {
      if (options?.volunteerPiiRevealError) {
        throw options.volunteerPiiRevealError;
      }
      if (typeof options?.volunteerPiiReveals === "function") {
        return options.volunteerPiiReveals(osmId);
      }
      const found = options?.volunteerPiiReveals?.[osmId];
      if (!found) {
        throw new PortalApiError(
          404,
          "VOLUNTEER_NOT_FOUND",
          `Volunteer profile "${osmId}" was not found.`,
        );
      }
      return {
        ...found,
        childrenCitizenIds: [...found.childrenCitizenIds],
      };
    },
    async createTrackingNote(
      osmId: string,
      request: UpsertTrackingNoteRequest,
    ): Promise<TrackingNoteMutationResponse> {
      const trimmedText = request.noteText.trim();
      if (!trimmedText) {
        throw new PortalApiError(400, "INVALID_NOTE_TEXT", "noteText is required.");
      }
      nextNoteId += 1;
      const nowIso = new Date().toISOString();
      const created: TrackingNoteItem = {
        id: nextNoteId,
        osmId,
        followUpStatus: request.followUpStatus ?? "NOT_STARTED",
        noteText: trimmedText,
        authorEmail: session.operator.email,
        originalAuthorEmail: session.operator.email,
        createdAtUtc: nowIso,
        updatedAtUtc: nowIso,
      };
      const existing = detailsStore.get(osmId);
      if (existing) {
        existing.trackingNotes = [created, ...existing.trackingNotes];
      }
      options?.onCreateTrackingNote?.(osmId, created);
      return { note: created };
    },
    async updateTrackingNote(
      osmId: string,
      noteId: number,
      request: UpdateTrackingNoteRequest,
    ): Promise<TrackingNoteMutationResponse> {
      const nowIso = new Date().toISOString();
      const existing = detailsStore.get(osmId);
      const currentNote = existing?.trackingNotes.find((n) => n.id === noteId);
      const nextText =
        request.noteText !== undefined ? request.noteText.trim() : (currentNote?.noteText ?? "");
      if (!nextText) {
        throw new PortalApiError(400, "INVALID_NOTE_TEXT", "noteText is required.");
      }
      const updated: TrackingNoteItem = {
        id: noteId,
        osmId,
        followUpStatus: request.followUpStatus ?? currentNote?.followUpStatus ?? "NOT_STARTED",
        noteText: nextText,
        authorEmail: session.operator.email,
        originalAuthorEmail: currentNote?.originalAuthorEmail ?? null,
        createdAtUtc: currentNote?.createdAtUtc ?? nowIso,
        updatedAtUtc: nowIso,
      };
      if (existing) {
        existing.trackingNotes = [
          updated,
          ...existing.trackingNotes.filter((n) => n.id !== noteId),
        ];
      }
      options?.onUpdateTrackingNote?.(osmId, updated);
      return { note: updated };
    },
    async recordRetirementReason(
      osmId: string,
      { reasonCode }: RecordRetirementReasonRequest,
    ): Promise<RecordRetirementReasonResponse> {
      const existing = detailsStore.get(osmId);
      if (!existing?.retirement) {
        throw new PortalApiError(
          409,
          "VOLUNTEER_NOT_RETIRED",
          `Volunteer "${osmId}" is not retired.`,
        );
      }
      const reason: RetirementReason = {
        code: reasonCode,
        recordedByEmail: session.operator.email,
        recordedAtUtc: new Date().toISOString(),
      };
      existing.retirement = { ...existing.retirement, reason };
      return { reason };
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
    async getSyncRuns(): Promise<SyncRunsResponse> {
      return { runs: [...runs] };
    },
    async getActiveSync(): Promise<ActiveSyncResponse> {
      return { ...activeState };
    },
    async planSync(request?: PlanSyncRequest): Promise<PlanSyncResponse> {
      if (options?.planSyncError) {
        throw options.planSyncError;
      }
      const mode = request?.mode ?? "INCREMENTAL";
      let targetSubdistrictCode: string | null = null;
      if (mode === "SUBDISTRICT_REFRESH") {
        const candidate = request?.targetSubdistrictCode?.trim() ?? "";
        if (!isValidSongSubdistrictCode(candidate)) {
          throw new PortalApiError(
            400,
            "INVALID_SUBDISTRICT_CODE",
            "Subdistrict Refresh requires a valid Song subdistrict code (540601-540608).",
          );
        }
        targetSubdistrictCode = candidate;
      }

      if (
        activeState.activeRun &&
        activeState.activeRun.status === "RUNNING" &&
        !activeState.isStale
      ) {
        throw new PortalApiError(
          409,
          "SYNC_ALREADY_RUNNING",
          `Another Manual Sync run (${activeState.activeRun.runId}) is currently active.`,
          { activeRun: activeState.activeRun },
        );
      }

      runCounter += 1;
      const nowIso = new Date().toISOString();
      const totalQueued = mode === "FULL_REFRESH" ? 40 : mode === "SUBDISTRICT_REFRESH" ? 18 : 25;
      const unchangedCount = Math.max(0, 1571 - totalQueued);
      const newRun: SyncRunSummary = {
        runId: `sync_mock_${String(runCounter).padStart(3, "0")}`,
        syncMode: mode,
        targetSubdistrictCode,
        status: "RUNNING",
        startedByEmail: session.operator.email,
        totalInSource: 1571,
        unchangedCount,
        totalQueued,
        processedCount: 0,
        succeededCount: 0,
        failedCount: 0,
        missingInSourceCount: 1,
        retiredCount: 0,
        remainingPending: totalQueued,
        unexpectedFields: [],
        startedAtUtc: nowIso,
        heartbeatAtUtc: nowIso,
        finishedAtUtc: null,
        errorSummary: null,
      };
      runs.unshift(newRun);
      activeState = { activeRun: newRun, isStale: false };
      return { run: newRun, lookupsRefreshed: 11, done: false };
    },
    async stepSync(runId: string, request?: StepSyncRequest): Promise<SyncStepResponse> {
      if (options?.stepSyncError) {
        throw options.stepSyncError;
      }
      const targetIndex = runs.findIndex((r) => r.runId === runId);
      if (targetIndex < 0) {
        throw new PortalApiError(404, "SYNC_RUN_NOT_FOUND", `Sync run "${runId}" was not found.`);
      }
      const current = runs[targetIndex]!;
      if (current.status === "PAUSED" && request?.resume !== true) {
        return {
          run: current,
          batchProcessed: 0,
          batchSucceeded: 0,
          batchFailed: 0,
          remainingPending: current.remainingPending,
          done: false,
          tokenRefreshed: false,
        };
      }
      const batchProcessed = Math.min(20, current.remainingPending);
      const remainingPending = current.remainingPending - batchProcessed;
      const done = remainingPending === 0;
      const nowIso = new Date().toISOString();
      const updated: SyncRunSummary = {
        ...current,
        processedCount: current.processedCount + batchProcessed,
        succeededCount: current.succeededCount + batchProcessed,
        remainingPending,
        status: done ? "COMPLETED" : "RUNNING",
        heartbeatAtUtc: nowIso,
        finishedAtUtc: done ? nowIso : null,
      };
      runs[targetIndex] = updated;
      activeState = done
        ? { activeRun: null, isStale: false }
        : { activeRun: updated, isStale: false };

      return {
        run: updated,
        batchProcessed,
        batchSucceeded: batchProcessed,
        batchFailed: 0,
        remainingPending,
        done,
        tokenRefreshed: false,
      };
    },
    async pauseSync(runId: string): Promise<PauseSyncResponse> {
      if (options?.pauseSyncError) {
        throw options.pauseSyncError;
      }
      const targetIndex = runs.findIndex((r) => r.runId === runId);
      if (targetIndex < 0) {
        throw new PortalApiError(404, "SYNC_RUN_NOT_FOUND", `Sync run "${runId}" was not found.`);
      }
      const current = runs[targetIndex]!;
      if (current.status !== "RUNNING" && current.status !== "PAUSED") {
        throw new PortalApiError(
          409,
          "SYNC_RUN_NOT_PAUSABLE",
          `Sync run "${runId}" is not running.`,
        );
      }
      const updated: SyncRunSummary = {
        ...current,
        status: "PAUSED",
        heartbeatAtUtc: new Date().toISOString(),
      };
      runs[targetIndex] = updated;
      activeState = { activeRun: updated, isStale: false };
      return { run: updated };
    },
    async retryFailedSync(runId: string): Promise<RetryFailedSyncResponse> {
      if (options?.retryFailedError) {
        throw options.retryFailedError;
      }
      const targetIndex = runs.findIndex((r) => r.runId === runId);
      if (targetIndex < 0) {
        throw new PortalApiError(404, "SYNC_RUN_NOT_FOUND", `Sync run "${runId}" was not found.`);
      }
      const current = runs[targetIndex]!;
      const failedItems = failuresByRun.get(runId) ?? [];
      const requeuedCount = failedItems.length > 0 ? failedItems.length : current.failedCount;
      if (requeuedCount <= 0) {
        throw new PortalApiError(
          400,
          "NO_FAILED_ITEMS",
          `Sync run "${runId}" has no failed queue items to retry.`,
        );
      }
      failuresByRun.set(runId, []);
      const updated: SyncRunSummary = {
        ...current,
        status: "RUNNING",
        processedCount: Math.max(0, current.processedCount - requeuedCount),
        failedCount: 0,
        remainingPending: current.remainingPending + requeuedCount,
        heartbeatAtUtc: new Date().toISOString(),
        finishedAtUtc: null,
        errorSummary: null,
      };
      runs[targetIndex] = updated;
      activeState = { activeRun: updated, isStale: false };
      return { run: updated, requeuedCount };
    },
    async getSyncRunFailures(runId: string): Promise<SyncRunFailuresResponse> {
      return {
        runId,
        failures: [...(failuresByRun.get(runId) ?? [])],
      };
    },
  };
}
