import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ActiveSyncResponse,
  PauseSyncResponse,
  PlanSyncRequest,
  PlanSyncResponse,
  SyncQueueFailureItem,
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

    let resolvePlan!: (value: PlanSyncResponse) => void;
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
        retiredCount: 0,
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
      retiredCount: 7,
      remainingPending: 25,
      unexpectedFields: [],
      startedAtUtc: "2026-11-26T10:00:00.000Z",
      heartbeatAtUtc: "2026-11-26T10:00:02.000Z",
      finishedAtUtc: null,
      errorSummary: null,
    };

    let stepCallIndex = 0;
    let currentFailures: SyncQueueFailureItem[] = [];
    const baseApi = createMockPortalApi();
    const api: PortalApiClient = {
      ...baseApi,
      async getSyncRuns() {
        return { runs: [...history] };
      },
      async getActiveSync(): Promise<ActiveSyncResponse> {
        return { activeRun: null, isStale: false };
      },
      async getSyncRunFailures(runId) {
        return { runId, failures: runId === plannedRun.runId ? currentFailures : [] };
      },
      async planSync(request): Promise<PlanSyncResponse> {
        expect(request).toEqual({ mode: "INCREMENTAL" });
        history.unshift(plannedRun);
        return new Promise((resolve) => {
          resolvePlan = resolve;
        });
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

    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    // History shows the prior run, unchanged count and expandable unexpected_fields.
    expect(await screen.findByText("prev.officer@moph.go.th")).toBeInTheDocument();
    expect(screen.getByText("sync_prev_001")).toBeInTheDocument();
    expect(screen.getByText("1,560")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /sync_prev_001/ }));
    expect(screen.getByText("new_upstream_field_alpha")).toBeInTheDocument();

    // Launch 1-click Incremental Sync
    const startButton = screen.getByRole("button", { name: /เริ่ม Incremental Sync/i });
    await user.click(startButton);
    expect(await screen.findByRole("heading", { name: "สถานะ Manual Sync" })).toHaveFocus();
    const status = screen.getByRole("region", { name: "สถานะ Manual Sync" });
    expect(within(status).getByRole("status")).toHaveTextContent("กำลังเตรียมแผนซิงก์");
    expect(startButton).toBeDisabled();
    resolvePlan({ run: plannedRun, lookupsRefreshed: 11, done: false });

    // Wait until plan completes and chunk 1 is in flight (runId shown in both progress card & history)
    expect((await screen.findAllByText(/sync_live_002/)).length).toBeGreaterThan(0);
    expect(startButton).toBeDisabled();
    await user.click(
      within(status).getByRole("button", { name: /รายละเอียดและรายการล้มเหลวของรอบนี้/ }),
    );
    const currentInspector = within(status).getByRole("region", { name: /รายการที่ดึงข้อมูลล้มเหลว/ });
    expect(
      await within(currentInspector).findByText(/ไม่พบรายการที่ค้างสถานะล้มเหลว/),
    ).toBeInTheDocument();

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
    currentFailures = [
      {
        runId: plannedRun.runId,
        osmId: "synthetic-failed-in-active-batch",
        volunteerName: null,
        osmCode: null,
        subdistrictCode: null,
        attempts: 1,
        lastErrorCode: "HTTP_502",
        processedAtUtc: runAfterStep1.heartbeatAtUtc,
      },
    ];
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
    expect(within(status).getByText("พ้นสภาพ").closest("div")).toHaveTextContent("7");
    expect(await within(currentInspector).findByText("HTTP_502")).toBeInTheDocument();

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
    expect(screen.getByRole("button", { name: /ดูรายการล้มเหลวและลองใหม่/ })).toBeInTheDocument();
    expect(within(status).getByRole("status")).toHaveTextContent(
      /จบรอบการซิงก์โดยมีรายการล้มเหลว 1 รายการ/,
    );
    expect(
      within(within(status).getByRole("status")).queryByRole("button"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ดูแดชบอร์ดคุณภาพข้อมูล/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ตรวจสอบรายชื่อ อสม\./ })).toBeInTheDocument();
    await waitFor(() => {
      expect(startButton).not.toBeDisabled();
    });
    await user.click(screen.getByRole("button", { name: /ดูแดชบอร์ดคุณภาพข้อมูล/ }));
    expect(
      await screen.findByRole("heading", { name: /ภาพรวมคุณภาพข้อมูล อสม\./ }),
    ).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("blocks concurrent launches with a clear active-lock banner when another operator holds the lock or plan returns 409 SYNC_ALREADY_RUNNING", async () => {
    const user = userEvent.setup();
    const otherActiveRun: SyncRunSummary = {
      runId: "sync_other_999",
      syncMode: "SUBDISTRICT_REFRESH",
      targetSubdistrictCode: "540603",
      status: "RUNNING",
      startedByEmail: "colleague.song@moph.go.th",
      totalInSource: 1571,
      unchangedCount: 1500,
      totalQueued: 71,
      processedCount: 40,
      succeededCount: 40,
      failedCount: 0,
      missingInSourceCount: 0,
      retiredCount: 0,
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

    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    expect(await screen.findByText("SYNC_ALREADY_RUNNING")).toBeInTheDocument();
    expect(screen.getByText(/กำลังมีรอบซิงก์ทำงานอยู่/)).toBeInTheDocument();
    const currentRun = screen.getByRole("region", { name: "สถานะ Manual Sync" });
    expect(currentRun).toHaveTextContent("colleague.song@moph.go.th");
    expect(currentRun).toHaveTextContent(/SUBDISTRICT_REFRESH.*ห้วยหม้าย/);
    expect(currentRun).toHaveTextContent(/RUNNING.*40 \/ 71/);
    expect(within(currentRun).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "56");
    const history = await screen.findByRole("heading", { name: /Sync Run History/ });
    expect(currentRun.compareDocumentPosition(history)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(currentRun).queryByRole("button", { name: /Pause|Resume/ })).toBeNull();
    expect(screen.getByRole("button", { name: /เริ่ม Incremental Sync/i })).toBeDisabled();
    firstView.unmount();

    // Also verify 409 conflict handling when lock is acquired between page load and click
    const raceApi = createMockPortalApi();
    const observeActive = vi.spyOn(raceApi, "getActiveSync");
    const plan = vi.spyOn(raceApi, "planSync").mockImplementation(async () => {
      observeActive.mockRejectedValue(new PortalApiError(503, "STATUS_UNAVAILABLE", ""));
      throw new PortalApiError(409, "SYNC_ALREADY_RUNNING", "", {
        activeRun: otherActiveRun,
      });
    });

    const raceView = renderApp(raceApi);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    const launchButton = await screen.findByRole("button", { name: /เริ่ม Incremental Sync/i });
    await user.click(launchButton);

    expect(await screen.findByText("SYNC_ALREADY_RUNNING")).toBeInTheDocument();
    expect(launchButton).toBeDisabled();
    expect(screen.getByRole("button", { name: /ซิงก์เฉพาะตำบลที่เลือก/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /เริ่ม Full Refresh ทั้งอำเภอ/ })).toBeDisabled();
    const conflictingRun = screen.getByRole("region", { name: "สถานะ Manual Sync" });
    expect(conflictingRun).toHaveTextContent("sync_other_999");
    expect(await screen.findByText(/ตรวจสอบรอบปัจจุบันไม่ได้/)).toBeInTheDocument();
    expect(plan).toHaveBeenCalledTimes(1);

    observeActive.mockResolvedValue({ activeRun: otherActiveRun, isStale: true });
    await user.click(screen.getByRole("button", { name: "รีเฟรชสถานะ" }));
    await waitFor(() => expect(launchButton).toBeEnabled());
    expect(screen.queryByText("SYNC_ALREADY_RUNNING")).toBeNull();
    expect(within(conflictingRun).getByRole("button", { name: "ทำต่อ (Resume)" })).toBeEnabled();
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
    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    await user.click(await screen.findByRole("button", { name: /เริ่ม Incremental Sync/i }));

    expect(await screen.findByText("SYNC_BATCH_COMMIT_FAILED")).toBeInTheDocument();
    expect(screen.getByText(/การซิงก์หยุดทำงานเนื่องจากข้อผิดพลาด/)).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("keeps the result of a completed run visible when an older paused run is still resumable", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi();
    const olderRun = await api.planSync({ mode: "FULL_REFRESH" });
    const { run: pausedRun } = await api.pauseSync(olderRun.run.runId);
    const getActiveSync = api.getActiveSync;
    vi.spyOn(api, "getActiveSync").mockImplementation(async () => {
      const latest = await getActiveSync();
      return latest.activeRun ? latest : { activeRun: pausedRun, isStale: false };
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));
    await screen.findByRole("button", { name: "ทำต่อ (Resume)" });
    await user.click(screen.getByRole("button", { name: "เริ่ม Incremental Sync" }));

    const currentRun = screen.getByRole("region", { name: "สถานะ Manual Sync" });
    await within(currentRun).findByRole("button", { name: "ทำต่อ (Resume)" });
    expect(within(currentRun).getByRole("status")).toHaveTextContent(
      /จบรอบการซิงก์.*sync_mock_002.*25 \/ 25/,
    );
    expect(currentRun).toHaveTextContent(/PAUSED.*sync_mock_001.*0 \/ 40/);
  });

  it.each(["while it was being planned", "right after it was planned", "between two steps"])(
    "does not resume a run that someone else paused %s, until the operator asks",
    async (moment) => {
      const user = userEvent.setup();
      const api = createMockPortalApi();
      const { planSync, stepSync } = api;
      vi.spyOn(api, "planSync").mockImplementation(async (request) => {
        const plan = await planSync(request);
        const { run } = moment === "between two steps" ? plan : await api.pauseSync(plan.run.runId);
        return moment === "while it was being planned" ? { ...plan, run } : plan;
      });
      const step = vi.spyOn(api, "stepSync");
      if (moment === "between two steps") {
        step.mockImplementationOnce(async (runId, request) => {
          const result = await stepSync(runId, request);
          await api.pauseSync(runId);
          return result;
        });
      }

      renderApp(api);
      await user.click(await screen.findByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));
      await user.click(await screen.findByRole("button", { name: /เริ่ม Incremental Sync/i }));

      const resumeButton = await screen.findByRole("button", { name: "ทำต่อ (Resume)" });
      expect((await api.getActiveSync()).activeRun?.status).toBe("PAUSED");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(step.mock.calls.filter(([, request]) => request?.resume)).toEqual([]);

      step.mockClear();
      await user.click(resumeButton);
      expect(await screen.findByText("จบรอบการซิงก์เรียบร้อยแล้ว")).toBeInTheDocument();
      expect(step.mock.calls[0]?.[1]).toEqual({ resume: true });
      // Only the first step after pressing Resume may resume the run
      expect(step.mock.calls.slice(1).filter(([, request]) => request?.resume)).toEqual([]);
    },
  );

  it.each(["before", "after"])(
    "does not resume a run that someone else paused just %s the answer to Retry Failed",
    async (moment) => {
      const user = userEvent.setup();
      const planned = await createMockPortalApi().planSync({ mode: "INCREMENTAL" });
      const run: SyncRunSummary = {
        ...planned.run,
        runId: "sync_retry_paused",
        status: "COMPLETED",
        processedCount: 25,
        succeededCount: 24,
        failedCount: 1,
        remainingPending: 0,
      };
      const failure: SyncQueueFailureItem = {
        runId: run.runId,
        osmId: "osm-5406-011",
        volunteerName: null,
        osmCode: null,
        subdistrictCode: "540601",
        attempts: 1,
        lastErrorCode: "HTTP_502",
        processedAtUtc: null,
      };
      const api = createMockPortalApi({
        syncRuns: [run],
        syncFailuresByRun: { [run.runId]: [failure] },
      });
      const { retryFailedSync } = api;
      vi.spyOn(api, "retryFailedSync").mockImplementation(async (runId) => {
        const retried = await retryFailedSync(runId);
        const paused = await api.pauseSync(runId);
        return moment === "before" ? { ...retried, run: paused.run } : retried;
      });
      const step = vi.spyOn(api, "stepSync");

      renderApp(api);
      await user.click(await screen.findByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));
      await user.click(await screen.findByRole("button", { name: /sync_retry_paused/ }));
      await user.click(await screen.findByRole("button", { name: /ลองใหม่เฉพาะรายการที่ล้มเหลว/ }));

      const resumeButton = await screen.findByRole("button", { name: "ทำต่อ (Resume)" });
      expect((await api.getActiveSync()).activeRun?.status).toBe("PAUSED");
      expect(step.mock.calls.filter(([, request]) => request?.resume)).toEqual([]);
      expect(step).toHaveBeenCalledTimes(moment === "before" ? 0 : 1);

      await user.click(resumeButton);
      await waitFor(() => expect(step).toHaveBeenLastCalledWith(run.runId, { resume: true }));
      await waitFor(async () => expect((await api.getActiveSync()).activeRun).toBeNull());
    },
  );

  it("completes a paused run with nothing left in its Sync Queue when it is resumed", async () => {
    const user = userEvent.setup();
    const baseApi = createMockPortalApi();
    const { run } = await baseApi.planSync({ mode: "INCREMENTAL" });
    const emptyRun: SyncRunSummary = {
      ...run,
      status: "PAUSED",
      totalQueued: 0,
      remainingPending: 0,
    };
    let current = emptyRun;
    const stepSync = vi.fn(async (): Promise<SyncStepResponse> => {
      current = { ...emptyRun, status: "COMPLETED", finishedAtUtc: run.startedAtUtc };
      return {
        run: current,
        batchProcessed: 0,
        batchSucceeded: 0,
        batchFailed: 0,
        remainingPending: 0,
        done: true,
        tokenRefreshed: true,
      };
    });
    const api: PortalApiClient = {
      ...baseApi,
      stepSync,
      getSyncRuns: async () => ({ runs: [current] }),
      getActiveSync: async () => ({
        activeRun: current.status === "PAUSED" ? current : null,
        isStale: false,
      }),
    };

    renderApp(api);
    await user.click(await screen.findByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));
    await user.click(await screen.findByRole("button", { name: "ทำต่อ (Resume)" }));

    await waitFor(() => expect(stepSync).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("button", { name: "ทำต่อ (Resume)" })).toBeNull());
  });

  it("renders all three Sync Mode cards, runs Subdistrict Refresh with selected subdistrict, and requires explicit confirmation dialog before Full Refresh", async () => {
    const user = userEvent.setup();
    const plannedRequests: PlanSyncRequest[] = [];
    const baseApi = createMockPortalApi();
    const api: PortalApiClient = {
      ...baseApi,
      async planSync(request?: PlanSyncRequest): Promise<PlanSyncResponse> {
        plannedRequests.push(request ?? {});
        return baseApi.planSync(request);
      },
    };

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    // 1. Subdistrict Refresh: select 540603 (ห้วยหม้าย) and launch
    const subdistrictSelect = await screen.findByLabelText(/เลือกตำบล/i);
    await user.selectOptions(subdistrictSelect, "540603");
    await user.click(screen.getByRole("button", { name: /ซิงก์เฉพาะตำบลที่เลือก/i }));

    await waitFor(() => {
      expect(plannedRequests).toContainEqual({
        mode: "SUBDISTRICT_REFRESH",
        targetSubdistrictCode: "540603",
      });
    });
    expect(await screen.findByText(/18 \/ 18/)).toBeInTheDocument();

    // 2. Full Refresh: clicking button opens confirmation dialog; Cancel aborts without calling planSync
    const fullRefreshButton = screen.getByRole("button", { name: /เริ่ม Full Refresh ทั้งอำเภอ/i });
    await user.click(fullRefreshButton);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(/Full Refresh/i);

    expect(within(dialog).getByRole("button", { name: "ยกเลิก" })).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(plannedRequests).toHaveLength(1);
    expect(fullRefreshButton).toHaveFocus();

    // 3. Open dialog again and confirm -> triggers FULL_REFRESH
    await user.click(screen.getByRole("button", { name: /เริ่ม Full Refresh ทั้งอำเภอ/i }));
    await screen.findByRole("dialog");
    await user.click(screen.getByRole("button", { name: /ยืนยันเริ่ม Full Refresh/i }));

    await waitFor(() => {
      expect(plannedRequests).toContainEqual({ mode: "FULL_REFRESH" });
    });
    expect(await screen.findByText(/40 \/ 40/)).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("supports live Pause and Resume during chunked sync and allows resuming a stale-lock run detected from GET /api/sync/active", async () => {
    const user = userEvent.setup();

    let resolveStep1!: (value: SyncStepResponse) => void;
    let rejectActiveStatus!: (reason: unknown) => void;
    let pauseCalledWith: string | null = null;
    let stepCallCount = 0;

    const plannedRun: SyncRunSummary = {
      runId: "sync_pause_001",
      syncMode: "FULL_REFRESH",
      targetSubdistrictCode: null,
      status: "RUNNING",
      startedByEmail: "officer.song@moph.go.th",
      totalInSource: 40,
      unchangedCount: 0,
      totalQueued: 40,
      processedCount: 0,
      succeededCount: 0,
      failedCount: 0,
      missingInSourceCount: 0,
      retiredCount: 0,
      remainingPending: 40,
      unexpectedFields: [],
      startedAtUtc: "2026-11-26T10:00:00.000Z",
      heartbeatAtUtc: "2026-11-26T10:00:01.000Z",
      finishedAtUtc: null,
      errorSummary: null,
    };

    const history: SyncRunSummary[] = [];
    let currentActive: ActiveSyncResponse = { activeRun: null, isStale: false };

    const baseApi = createMockPortalApi();
    const api: PortalApiClient = {
      ...baseApi,
      async getSyncRuns() {
        return { runs: [...history] };
      },
      async getActiveSync() {
        if (currentActive.activeRun?.status === "PAUSED") {
          return new Promise<ActiveSyncResponse>((_, reject) => {
            rejectActiveStatus = reject;
          });
        }
        return { ...currentActive };
      },
      async planSync(): Promise<PlanSyncResponse> {
        history.unshift(plannedRun);
        currentActive = { activeRun: plannedRun, isStale: false };
        return { run: plannedRun, lookupsRefreshed: 11, done: false };
      },
      async stepSync(): Promise<SyncStepResponse> {
        stepCallCount += 1;
        if (stepCallCount === 1) {
          return new Promise<SyncStepResponse>((resolve) => {
            resolveStep1 = resolve;
          });
        }
        const completedRun: SyncRunSummary = {
          ...plannedRun,
          status: "COMPLETED",
          processedCount: 40,
          succeededCount: 40,
          remainingPending: 0,
          heartbeatAtUtc: "2026-11-26T10:01:00.000Z",
          finishedAtUtc: "2026-11-26T10:01:00.000Z",
        };
        history[0] = completedRun;
        currentActive = { activeRun: null, isStale: false };
        return {
          run: completedRun,
          batchProcessed: 20,
          batchSucceeded: 20,
          batchFailed: 0,
          remainingPending: 0,
          done: true,
          tokenRefreshed: false,
        };
      },
      async pauseSync(runId: string): Promise<PauseSyncResponse> {
        pauseCalledWith = runId;
        const paused: SyncRunSummary = {
          ...plannedRun,
          status: "PAUSED",
          processedCount: 20,
          succeededCount: 20,
          remainingPending: 20,
          heartbeatAtUtc: "2026-11-26T10:00:20.000Z",
        };
        history[0] = paused;
        currentActive = { activeRun: paused, isStale: false };
        return { run: paused };
      },
    };

    const view1 = renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    await user.click(await screen.findByRole("button", { name: /เริ่ม Incremental Sync/i }));

    // While chunk 1 is in flight, click Pause
    const pauseButton = await screen.findByRole("button", { name: /พักชั่วคราว \(Pause\)/i });
    await user.click(pauseButton);
    expect(pauseCalledWith).toBeNull();
    const syncStatus = screen.getByRole("region", { name: "สถานะ Manual Sync" });
    expect(within(syncStatus).getByRole("status")).toHaveTextContent("กำลังพักรอบซิงก์หลังจบชุดปัจจุบัน");

    // Resolve chunk 1 as RUNNING (20 / 40 remaining) -> cooperative pause calls pauseSync cleanly after chunk commits
    const runningAfterStep1: SyncRunSummary = {
      ...plannedRun,
      status: "RUNNING",
      processedCount: 20,
      succeededCount: 20,
      remainingPending: 20,
      heartbeatAtUtc: "2026-11-26T10:00:20.000Z",
    };
    history[0] = runningAfterStep1;
    currentActive = { activeRun: runningAfterStep1, isStale: false };
    resolveStep1({
      run: runningAfterStep1,
      batchProcessed: 20,
      batchSucceeded: 20,
      batchFailed: 0,
      remainingPending: 20,
      done: false,
      tokenRefreshed: false,
    });

    await waitFor(() => {
      expect(pauseCalledWith).toBe("sync_pause_001");
    });
    expect(stepCallCount).toBe(1);

    // Resume from PAUSED state -> runs chunk 2 and reaches COMPLETED (40 / 40)
    const resumeButton = await screen.findByRole("button", { name: /ทำต่อ \(Resume\)/i });
    expect(syncStatus).toHaveTextContent(/PAUSED.*20 \/ 40/);
    expect(within(syncStatus).getByRole("status")).toHaveTextContent("กำลังตรวจสอบรอบซิงก์");
    rejectActiveStatus(new PortalApiError(503, "STATUS_UNAVAILABLE", ""));
    expect(await within(syncStatus).findByText(/ตรวจสอบรอบปัจจุบันไม่ได้/)).toBeInTheDocument();
    await user.click(resumeButton);

    expect(await screen.findByText(/40 \/ 40/)).toBeInTheDocument();
    expect(stepCallCount).toBe(2);
    view1.unmount();

    // Also verify stale-lock (> 15 min) run detected via GET /api/sync/active can be resumed
    const staleRun: SyncRunSummary = {
      ...plannedRun,
      runId: "sync_stale_777",
      status: "RUNNING",
      startedByEmail: "disconnected.officer@moph.go.th",
      processedCount: 20,
      succeededCount: 20,
      remainingPending: 20,
    };
    const staleApi = createMockPortalApi({
      syncRuns: [staleRun],
      activeSync: { activeRun: staleRun, isStale: true },
    });

    const view2 = renderApp(staleApi);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    expect(await screen.findByText(/STALE_LOCK/i)).toBeInTheDocument();
    const staleResumeBtn = screen.getByRole("button", { name: /ทำต่อ \(Resume\)/i });
    await user.click(staleResumeBtn);

    expect(await screen.findByText(/40 \/ 40/)).toBeInTheDocument();
    view2.unmount();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("inspects the selected history run and keeps its results selected after retry", async () => {
    const user = userEvent.setup();
    const runWithFailures: SyncRunSummary = {
      runId: "sync_partial_502",
      syncMode: "SUBDISTRICT_REFRESH",
      targetSubdistrictCode: "540601",
      status: "COMPLETED",
      startedByEmail: "officer.song@moph.go.th",
      totalInSource: 1571,
      unchangedCount: 1551,
      totalQueued: 20,
      processedCount: 20,
      succeededCount: 18,
      failedCount: 2,
      missingInSourceCount: 0,
      retiredCount: 0,
      remainingPending: 0,
      unexpectedFields: [],
      startedAtUtc: "2026-11-26T09:00:00.000Z",
      heartbeatAtUtc: "2026-11-26T09:00:15.000Z",
      finishedAtUtc: "2026-11-26T09:00:15.000Z",
      errorSummary: null,
    };

    const failures: SyncQueueFailureItem[] = [
      {
        runId: "sync_partial_502",
        osmId: "osm-5406-011",
        volunteerName: "นางสมศรี บ้านหนุน",
        osmCode: "00540600011",
        subdistrictCode: "540601",
        attempts: 1,
        lastErrorCode: "HTTP_502",
        processedAtUtc: "2026-11-26T09:00:12.000Z",
      },
      {
        runId: "sync_partial_502",
        osmId: "osm-5406-019",
        volunteerName: null,
        osmCode: null,
        subdistrictCode: "540601",
        attempts: 2,
        lastErrorCode: "TIMEOUT",
        processedAtUtc: "2026-11-26T09:00:14.000Z",
      },
    ];

    const otherRun = { ...runWithFailures, runId: "sync_other_503", failedCount: 1 };
    const api = createMockPortalApi({
      syncRuns: [otherRun, runWithFailures],
      syncFailuresByRun: {
        sync_other_503: [{ ...failures[0]!, runId: otherRun.runId, lastErrorCode: "HTTP_503" }],
        sync_partial_502: failures,
      },
    });
    const getFailures = vi.spyOn(api, "getSyncRunFailures");
    const retryFailed = vi
      .spyOn(api, "retryFailedSync")
      .mockRejectedValueOnce(new PortalApiError(503, "RETRY_UNAVAILABLE", "ลองใหม่ได้หลังรีเฟรชสถานะ"));
    const originalStep = api.stepSync;
    let completeStep!: () => void;
    const stepSync = vi.spyOn(api, "stepSync").mockImplementationOnce(async (runId, request) => {
      await new Promise<void>((resolve) => {
        completeStep = resolve;
      });
      return originalStep(runId, request);
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));

    const other = await screen.findByRole("button", { name: /sync_other_503/ });
    expect(getFailures).not.toHaveBeenCalled();
    await user.click(other);
    expect(await screen.findByText("HTTP_503")).toBeInTheDocument();
    const selected = screen.getByRole("button", { name: /sync_partial_502/ });
    await user.click(selected);
    expect(other).toHaveAttribute("aria-expanded", "false");

    const inspector = screen.getByRole("region", { name: /รายการที่ดึงข้อมูลล้มเหลว/ });
    expect(await within(inspector).findByText("HTTP_502")).toBeInTheDocument();
    expect(within(inspector).getByText(/osm-5406-011/)).toBeInTheDocument();
    expect(within(inspector).getByText("TIMEOUT")).toBeInTheDocument();
    expect(within(inspector).queryByText("HTTP_503")).not.toBeInTheDocument();
    const retry = within(inspector).getByRole("button", { name: /ลองใหม่เฉพาะรายการที่ล้มเหลว/ });
    const status = screen.getByRole("region", { name: "สถานะ Manual Sync" });
    await user.click(retry);
    expect(await within(status).findByRole("alert")).toHaveTextContent("RETRY_UNAVAILABLE");
    expect(selected).toHaveAttribute("aria-expanded", "true");
    expect(stepSync).not.toHaveBeenCalled();

    await waitFor(() => expect(retry).toBeEnabled());
    await user.click(retry);
    const progress = await within(status).findByRole("progressbar", { value: { now: 90 } });
    expect(progress).toBeInTheDocument();
    expect(retry.isConnected && retry.matches(":enabled")).toBe(false);
    completeStep();

    expect(await within(inspector).findByText(/ไม่พบรายการที่ค้างสถานะล้มเหลว/)).toBeInTheDocument();
    expect(selected).toHaveAttribute("aria-expanded", "true");
    expect(retryFailed.mock.calls).toEqual([[runWithFailures.runId], [runWithFailures.runId]]);
    expect(stepSync).toHaveBeenCalledExactlyOnceWith(runWithFailures.runId, { resume: false });
    await waitFor(() =>
      expect(within(status).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100"),
    );

    vi.spyOn(api, "getSyncRuns").mockRejectedValueOnce(
      new PortalApiError(503, "HISTORY_UNAVAILABLE", "ประวัติยังไม่พร้อม"),
    );
    await user.click(within(status).getByRole("button", { name: "รีเฟรชสถานะ" }));
    const history = screen.getByRole("region", { name: /ประวัติการซิงก์ข้อมูล/ });
    expect(await within(history).findByRole("alert")).toHaveTextContent("ประวัติยังไม่พร้อม");
    expect(within(history).getByRole("button", { name: /sync_partial_502/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(history).getByText(/ไม่พบรายการที่ค้างสถานะล้มเหลว/)).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("loads failures from the current run, recovers from a read error and respects the active lock", async () => {
    const user = userEvent.setup();
    const active: SyncRunSummary = {
      runId: "active-outside-history",
      syncMode: "INCREMENTAL",
      targetSubdistrictCode: null,
      status: "RUNNING",
      startedByEmail: "other@example.test",
      totalInSource: 2,
      unchangedCount: 0,
      totalQueued: 3,
      processedCount: 2,
      succeededCount: 0,
      failedCount: 2,
      missingInSourceCount: 0,
      retiredCount: 0,
      remainingPending: 1,
      unexpectedFields: [],
      startedAtUtc: "2026-11-26T09:00:00.000Z",
      heartbeatAtUtc: "2026-11-26T09:00:15.000Z",
      finishedAtUtc: null,
      errorSummary: null,
    };
    const api = createMockPortalApi({
      activeSync: { activeRun: active, isStale: false },
      syncFailuresByRun: {
        [active.runId]: [
          {
            runId: active.runId,
            osmId: "synthetic-active-profile",
            volunteerName: null,
            osmCode: null,
            subdistrictCode: null,
            attempts: 1,
            lastErrorCode: "TIMEOUT",
            processedAtUtc: null,
          },
          {
            runId: active.runId,
            osmId: "synthetic-oversized-profile",
            volunteerName: null,
            osmCode: null,
            subdistrictCode: null,
            attempts: 1,
            lastErrorCode: "RESPONSE_TOO_LARGE",
            processedAtUtc: null,
          },
        ],
      },
    });
    let rejectFailures!: (reason: Error) => void;
    const getFailures = vi.spyOn(api, "getSyncRunFailures").mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectFailures = reject;
        }),
    );
    const retryFailed = vi.spyOn(api, "retryFailedSync");

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));
    const status = screen.getByRole("region", { name: "สถานะ Manual Sync" });
    await user.click(
      await within(status).findByRole("button", { name: /รายละเอียดและรายการล้มเหลวของรอบนี้/ }),
    );

    const inspector = within(status).getByRole("region", { name: /รายการที่ดึงข้อมูลล้มเหลว/ });
    expect(within(inspector).getByRole("status")).toHaveTextContent("กำลังโหลดรายการที่ล้มเหลว");
    rejectFailures(new PortalApiError(503, "UNAVAILABLE", "รายการยังไม่พร้อม"));
    expect(await within(inspector).findByRole("alert")).toHaveTextContent("รายการยังไม่พร้อม");
    expect(
      within(inspector).queryByRole("button", { name: /ลองใหม่เฉพาะรายการที่ล้มเหลว/ }),
    ).not.toBeInTheDocument();
    await user.click(within(inspector).getByRole("button", { name: "โหลดรายการที่ล้มเหลวอีกครั้ง" }));

    expect(await within(inspector).findByText("TIMEOUT")).toBeInTheDocument();
    expect(within(inspector).getByText(/ใช้เวลานานเกินกำหนด/)).toBeInTheDocument();
    expect(within(inspector).getByText(/ส่งข้อมูลกลับมามากเกินกำหนด/)).toBeInTheDocument();
    expect(getFailures.mock.calls).toEqual([[active.runId], [active.runId]]);
    expect(within(status).getByText("SYNC_ALREADY_RUNNING")).toBeInTheDocument();
    const retry = within(inspector).getByRole("button", { name: /ลองใหม่เฉพาะรายการที่ล้มเหลว/ });
    expect(retry).toBeDisabled();
    await user.click(retry);
    expect(retryFailed).not.toHaveBeenCalled();
  });

  it("guards tab navigation while a Manual Sync run is executing and allows staying or pausing before leaving", async () => {
    const user = userEvent.setup();
    let finishFirstStep!: () => void;
    const stepGate = new Promise<void>((resolve) => {
      finishFirstStep = resolve;
    });
    const runningRun: SyncRunSummary = {
      runId: "sync_guard_01",
      syncMode: "INCREMENTAL",
      targetSubdistrictCode: null,
      status: "RUNNING",
      startedByEmail: "officer.song@moph.go.th",
      totalInSource: 40,
      unchangedCount: 0,
      totalQueued: 40,
      processedCount: 20,
      succeededCount: 20,
      failedCount: 0,
      missingInSourceCount: 0,
      retiredCount: 0,
      remainingPending: 20,
      unexpectedFields: [],
      startedAtUtc: "2026-11-26T09:00:00.000Z",
      heartbeatAtUtc: "2026-11-26T09:00:10.000Z",
      finishedAtUtc: null,
      errorSummary: null,
    };
    const pausedRun: SyncRunSummary = { ...runningRun, status: "PAUSED" };
    const api = createMockPortalApi();
    vi.spyOn(api, "planSync").mockResolvedValue({
      run: { ...runningRun, processedCount: 0, succeededCount: 0, remainingPending: 40 },
      lookupsRefreshed: 11,
      done: false,
    });
    vi.spyOn(api, "stepSync").mockImplementation(async () => {
      await stepGate;
      return {
        run: runningRun,
        batchProcessed: 20,
        batchSucceeded: 20,
        batchFailed: 0,
        remainingPending: 20,
        tokenRefreshed: false,
        done: false,
      };
    });
    const pauseSync = vi.spyOn(api, "pauseSync").mockResolvedValue({ run: pausedRun });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));
    await user.click(await screen.findByRole("button", { name: /เริ่ม Incremental Sync/ }));

    // Trying to switch tabs or logout during active sync opens the guard dialog
    await user.click(screen.getByRole("link", { name: /สลับบัญชีหรือออกจากระบบ/ }));
    const logoutGuard = await screen.findByRole("dialog", { name: /กำลังซิงก์ข้อมูลจาก ThaiPHC/ });
    await user.click(within(logoutGuard).getByRole("button", { name: "อยู่หน้าซิงก์ต่อ" }));
    expect(window.location.pathname).toBe("/sync");

    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    const guardDialog = await screen.findByRole("dialog", { name: /กำลังซิงก์ข้อมูลจาก ThaiPHC/ });
    await user.click(within(guardDialog).getByRole("button", { name: "อยู่หน้าซิงก์ต่อ" }));
    expect(window.location.pathname).toBe("/sync");

    // Choosing pause-and-leave triggers cooperative pause and navigates away
    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    const secondGuard = await screen.findByRole("dialog", { name: /กำลังซิงก์ข้อมูลจาก ThaiPHC/ });
    await user.click(within(secondGuard).getByRole("button", { name: "พักการซิงก์และเปลี่ยนหน้า" }));
    expect(window.location.pathname).toBe("/");

    finishFirstStep();
    await waitFor(() => expect(pauseSync).toHaveBeenCalledWith("sync_guard_01"));
  });
});
