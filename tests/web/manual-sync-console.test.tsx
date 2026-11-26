import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ActiveSyncResponse,
  PlanSyncResponse,
  SyncRunSummary,
  SyncStepResponse,
} from "../../shared/contracts.ts";
import { App } from "../../src/App.tsx";
import { createMockPortalApi } from "../../src/api/mock-portal-api.ts";
import { PortalApiError, type PortalApiClient } from "../../src/api/portal-api-client.ts";

function renderApp(apiClient: PortalApiClient) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <App apiClient={apiClient} />
    </QueryClientProvider>,
  );
}

describe("Seam 2 — Manual Sync Console UI via PortalApiClient (MockPortalApi)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn(() => {
      throw new Error("Seam 2 tests must never invoke live network fetch()");
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("launches 1-click Incremental Sync, displays live chunk progress (processed / total, succeeded, queued, failed, Missing in Source), and refreshes Sync Run History", async () => {
    const user = userEvent.setup();

    let resolveStep1!: (value: SyncStepResponse) => void;
    let resolveStep2!: (value: SyncStepResponse) => void;

    const history: SyncRunSummary[] = [
      {
        runId: "sync_prev_001",
        syncMode: "INCREMENTAL",
        targetSubdistrictCode: null,
        status: "COMPLETED",
        startedByEmail: "prev.officer@moph.go.th",
        totalInSource: 1571,
        unchangedCount: 1560,
        totalQueued: 11,
        processedCount: 11,
        succeededCount: 11,
        failedCount: 0,
        missingInSourceCount: 2,
        remainingPending: 0,
        unexpectedFields: ["new_upstream_field_alpha"],
        startedAtUtc: "2026-11-25T08:00:00.000Z",
        heartbeatAtUtc: "2026-11-25T08:00:40.000Z",
        finishedAtUtc: "2026-11-25T08:00:40.000Z",
        errorSummary: null,
      },
    ];

    const plannedRun: SyncRunSummary = {
      runId: "sync_live_002",
      syncMode: "INCREMENTAL",
      targetSubdistrictCode: null,
      status: "RUNNING",
      startedByEmail: "officer.song@moph.go.th",
      totalInSource: 1571,
      unchangedCount: 1546,
      totalQueued: 25,
      processedCount: 0,
      succeededCount: 0,
      failedCount: 0,
      missingInSourceCount: 3,
      remainingPending: 25,
      unexpectedFields: [],
      startedAtUtc: "2026-11-26T10:00:00.000Z",
      heartbeatAtUtc: "2026-11-26T10:00:02.000Z",
      finishedAtUtc: null,
      errorSummary: null,
    };

    let stepCallIndex = 0;
    const baseApi = createMockPortalApi();
    const api: PortalApiClient = {
      ...baseApi,
      async getSyncRuns() {
        return { runs: [...history] };
      },
      async getActiveSync(): Promise<ActiveSyncResponse> {
        return { activeRun: null, isStale: false };
      },
      async planSync(): Promise<PlanSyncResponse> {
        history.unshift(plannedRun);
        return { run: plannedRun, lookupsRefreshed: 11, done: false };
      },
      async stepSync(): Promise<SyncStepResponse> {
        stepCallIndex += 1;
        if (stepCallIndex === 1) {
          return new Promise<SyncStepResponse>((resolve) => {
            resolveStep1 = resolve;
          });
        }
        return new Promise<SyncStepResponse>((resolve) => {
          resolveStep2 = resolve;
        });
      },
    };

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");

    await user.click(screen.getByRole("button", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    // History table shows prior run (including runId, unchanged count, and expandable unexpected_fields)
    expect(await screen.findByText("prev.officer@moph.go.th")).toBeInTheDocument();
    expect(screen.getByText("sync_prev_001")).toBeInTheDocument();
    expect(screen.getByText("1,560")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /sync_prev_001/ }));
    expect(screen.getByText("new_upstream_field_alpha")).toBeInTheDocument();

    // Launch 1-click Incremental Sync
    const startButton = screen.getByRole("button", { name: /เริ่ม Incremental Sync/i });
    await user.click(startButton);

    // Wait until plan completes and chunk 1 is in flight (runId shown in both progress card & history)
    expect((await screen.findAllByText(/sync_live_002/)).length).toBeGreaterThan(0);
    expect(startButton).toBeDisabled();

    // Complete chunk 1 (20 processed: 19 succeeded, 1 failed, 5 remaining)
    const runAfterStep1: SyncRunSummary = {
      ...plannedRun,
      processedCount: 20,
      succeededCount: 19,
      failedCount: 1,
      remainingPending: 5,
      heartbeatAtUtc: "2026-11-26T10:00:12.000Z",
    };
    history[0] = runAfterStep1;
    resolveStep1({
      run: runAfterStep1,
      batchProcessed: 20,
      batchSucceeded: 19,
      batchFailed: 1,
      remainingPending: 5,
      done: false,
      tokenRefreshed: false,
    });

    // Live progress shows 20 / 25 (80%) and counters
    expect(await screen.findByText(/20 \/ 25/)).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();

    // Complete chunk 2 (remaining 5 succeeded -> COMPLETED)
    const completedRun: SyncRunSummary = {
      ...runAfterStep1,
      status: "COMPLETED",
      processedCount: 25,
      succeededCount: 24,
      failedCount: 1,
      remainingPending: 0,
      heartbeatAtUtc: "2026-11-26T10:00:18.000Z",
      finishedAtUtc: "2026-11-26T10:00:18.000Z",
    };
    history[0] = completedRun;
    resolveStep2({
      run: completedRun,
      batchProcessed: 5,
      batchSucceeded: 5,
      batchFailed: 0,
      remainingPending: 0,
      done: true,
      tokenRefreshed: false,
    });

    expect(await screen.findByText(/25 \/ 25/)).toBeInTheDocument();
    expect(screen.getByText("100%")).toBeInTheDocument();
    await waitFor(() => {
      expect(startButton).not.toBeDisabled();
    });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("blocks concurrent launches with a clear active-lock banner when another operator holds the lock or plan returns 409 SYNC_ALREADY_RUNNING", async () => {
    const user = userEvent.setup();
    const otherActiveRun: SyncRunSummary = {
      runId: "sync_other_999",
      syncMode: "INCREMENTAL",
      targetSubdistrictCode: null,
      status: "RUNNING",
      startedByEmail: "colleague.song@moph.go.th",
      totalInSource: 1571,
      unchangedCount: 1500,
      totalQueued: 71,
      processedCount: 40,
      succeededCount: 40,
      failedCount: 0,
      missingInSourceCount: 0,
      remainingPending: 31,
      unexpectedFields: [],
      startedAtUtc: "2026-11-26T10:05:00.000Z",
      heartbeatAtUtc: "2026-11-26T10:06:30.000Z",
      finishedAtUtc: null,
      errorSummary: null,
    };

    const api = createMockPortalApi({
      activeSync: {
        activeRun: otherActiveRun,
        isStale: false,
      },
      syncRuns: [otherActiveRun],
    });

    const firstView = renderApp(api);
    await screen.findByText("officer.song@moph.go.th");

    await user.click(screen.getByRole("button", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    expect(await screen.findByText("SYNC_ALREADY_RUNNING")).toBeInTheDocument();
    expect(screen.getByText(/กำลังมีรอบซิงก์ทำงานอยู่/)).toBeInTheDocument();
    expect(screen.getAllByText(/colleague\.song@moph\.go\.th/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /เริ่ม Incremental Sync/i })).toBeDisabled();
    firstView.unmount();

    // Also verify 409 conflict handling when lock is acquired between page load and click
    const raceApi = createMockPortalApi({
      planSyncError: new PortalApiError(
        409,
        "SYNC_ALREADY_RUNNING",
        "Another Manual Sync run is currently active.",
      ),
    });

    const raceView = renderApp(raceApi);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("button", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    const launchButton = await screen.findByRole("button", { name: /เริ่ม Incremental Sync/i });
    await user.click(launchButton);

    expect(await screen.findByText("SYNC_ALREADY_RUNNING")).toBeInTheDocument();
    raceView.unmount();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("stops cleanly with a safe diagnostic code when a sync step fails fatally", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi({
      stepSyncError: new PortalApiError(
        500,
        "SYNC_BATCH_COMMIT_FAILED",
        "Failed to commit sync batch atomically; all changes were rolled back.",
      ),
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("button", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    await user.click(await screen.findByRole("button", { name: /เริ่ม Incremental Sync/i }));

    expect(await screen.findByText("SYNC_BATCH_COMMIT_FAILED")).toBeInTheDocument();
    expect(screen.getByText(/การซิงก์หยุดทำงานเนื่องจากข้อผิดพลาด/)).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
