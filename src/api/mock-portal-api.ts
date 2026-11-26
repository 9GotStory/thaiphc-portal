import {
  SONG_GEOGRAPHIC_SCOPE,
  type ActiveSyncResponse,
  type Gate0ProbeReport,
  type OperatorSessionResponse,
  type PlanSyncRequest,
  type PlanSyncResponse,
  type SyncRunsResponse,
  type SyncRunSummary,
  type SyncStepResponse,
} from "../../shared/contracts.ts";
import { PortalApiError, type PortalApiClient } from "./portal-api-client.ts";

export interface MockPortalApiOptions {
  session?: OperatorSessionResponse;
  meError?: PortalApiError;
  gate0Report?: Gate0ProbeReport;
  gate0Error?: PortalApiError;
  syncRuns?: SyncRunSummary[];
  activeSync?: ActiveSyncResponse;
  planSyncError?: PortalApiError;
  stepSyncError?: PortalApiError;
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
  const runs: SyncRunSummary[] = [...(options?.syncRuns ?? [])];
  let activeState: ActiveSyncResponse = options?.activeSync ?? {
    activeRun: null,
    isStale: false,
  };
  let runCounter = 0;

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
      if (
        activeState.activeRun &&
        activeState.activeRun.status === "RUNNING" &&
        !activeState.isStale
      ) {
        throw new PortalApiError(
          409,
          "SYNC_ALREADY_RUNNING",
          `Another Manual Sync run (${activeState.activeRun.runId}) is currently active.`,
          activeState.activeRun,
        );
      }

      runCounter += 1;
      const nowIso = new Date().toISOString();
      const newRun: SyncRunSummary = {
        runId: `sync_mock_${String(runCounter).padStart(3, "0")}`,
        syncMode: request?.mode ?? "INCREMENTAL",
        targetSubdistrictCode: request?.targetSubdistrictCode ?? null,
        status: "RUNNING",
        startedByEmail: session.operator.email,
        totalInSource: 1571,
        unchangedCount: 1546,
        totalQueued: 25,
        processedCount: 0,
        succeededCount: 0,
        failedCount: 0,
        missingInSourceCount: 1,
        remainingPending: 25,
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
    async stepSync(runId: string): Promise<SyncStepResponse> {
      if (options?.stepSyncError) {
        throw options.stepSyncError;
      }
      const targetIndex = runs.findIndex((r) => r.runId === runId);
      if (targetIndex < 0) {
        throw new PortalApiError(404, "SYNC_RUN_NOT_FOUND", `Sync run "${runId}" was not found.`);
      }
      const current = runs[targetIndex]!;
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
  };
}
