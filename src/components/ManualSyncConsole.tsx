import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  MapPin,
  OctagonAlert,
  PauseCircle,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  UserMinus,
  Zap,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import {
  getSongSubdistrictLabel,
  SONG_SUBDISTRICTS,
  type ActiveSyncResponse,
  type DashboardLastSyncInfo,
  type OperatorSessionResponse,
  type PlanSyncRequest,
  type SongSubdistrictInfo,
  type SyncRunStatus,
  type SyncRunSummary,
} from "../../shared/contracts.ts";
import { PortalApiError, type PortalApiClient } from "../api/portal-api-client.ts";
import { formatBangkokTimestamp as formatBangkokTs } from "../lib/formatters.ts";
import { FailedQueueInspector } from "./FailedQueueInspector.tsx";
import { FullRefreshConfirmDialog } from "./FullRefreshConfirmDialog.tsx";

interface ManualSyncConsoleProps {
  session: OperatorSessionResponse;
  apiClient: PortalApiClient;
  dashboardRun: DashboardLastSyncInfo | null;
}

interface SyncErrorNotice {
  code: string;
  message: string;
  isLockConflict: boolean;
  lockedRun?: SyncRunSummary;
}

function formatBangkokTimestamp(isoUtc: string | null): string {
  return formatBangkokTs(isoUtc, { includeSeconds: true });
}

function formatSeconds(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.round(totalSeconds));
  if (safeSeconds < 60) {
    return `${safeSeconds} วินาที`;
  }
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes} นาที ${seconds} วินาที`;
}

function formatDuration(startedAtUtc: string, finishedAtUtc: string | null): string {
  if (!finishedAtUtc) {
    return "กำลังทำงาน...";
  }
  const diffMs = Math.max(0, Date.parse(finishedAtUtc) - Date.parse(startedAtUtc));
  if (Number.isNaN(diffMs)) {
    return "—";
  }
  return formatSeconds(diffMs / 1000);
}

function SyncStatusBadge({ status }: { status: SyncRunStatus }) {
  if (status === "COMPLETED") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-clean-border bg-clean-bg px-2 py-0.5 text-xs font-medium whitespace-nowrap text-clean-fg">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="font-mono">COMPLETED</span>
        <span>จบรอบ</span>
      </span>
    );
  }
  if (status === "RUNNING") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-info-border bg-info-bg px-2 py-0.5 text-xs font-medium whitespace-nowrap text-info-fg">
        <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="font-mono">RUNNING</span>
        <span>กำลังซิงก์</span>
      </span>
    );
  }
  if (status === "PAUSED") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-paused-border bg-paused-bg px-2 py-0.5 text-xs font-medium whitespace-nowrap text-paused-fg">
        <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="font-mono">PAUSED</span>
        <span>พักชั่วคราว</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-critical-border bg-critical-bg px-2 py-0.5 text-xs font-medium whitespace-nowrap text-critical-fg">
      <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="font-mono">FAILED</span>
      <span>ล้มเหลว</span>
    </span>
  );
}

function computeProgressPercent(run: SyncRunSummary): number {
  if (run.totalQueued <= 0) {
    return run.status === "COMPLETED" ? 100 : 0;
  }
  return Math.min(100, Math.round((run.processedCount / run.totalQueued) * 100));
}

function formatSyncModeDisplay(run: SyncRunSummary): string {
  if (run.syncMode === "SUBDISTRICT_REFRESH" && run.targetSubdistrictCode) {
    return `${run.syncMode} · ${getSongSubdistrictLabel(run.targetSubdistrictCode)}`;
  }
  return run.syncMode;
}

export function ManualSyncConsole({ session, apiClient, dashboardRun }: ManualSyncConsoleProps) {
  const queryClient = useQueryClient();
  const [isExecuting, setIsExecuting] = useState(false);
  const [isPausing, setIsPausing] = useState(false);
  const [phaseLabel, setPhaseLabel] = useState<string>("");
  const [liveRun, setLiveRun] = useState<SyncRunSummary | null>(null);
  const [lookupsRefreshed, setLookupsRefreshed] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<SyncErrorNotice | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(dashboardRun?.runId ?? null);
  const [selectedSubdistrict, setSelectedSubdistrict] = useState<SongSubdistrictInfo["code"]>(
    SONG_SUBDISTRICTS[0]!.code,
  );
  const [isFullRefreshDialogOpen, setIsFullRefreshDialogOpen] = useState(false);
  const [selectedFailureRunId, setSelectedFailureRunId] = useState<string | null>(null);

  const pauseRequestedRef = useRef(false);
  const fullRefreshTriggerRef = useRef<HTMLButtonElement | null>(null);
  const statusHeadingRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    if (!isExecuting) {
      return;
    }
    const startedAtMs = Date.now();
    const timerId = window.setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)));
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [isExecuting]);

  const activeSyncQuery = useQuery({
    queryKey: ["sync-active"],
    queryFn: () => apiClient.getActiveSync(),
  });

  const syncRunsQuery = useQuery({
    queryKey: ["sync-runs"],
    queryFn: () => apiClient.getSyncRuns(),
  });

  const runs = syncRunsQuery.data?.runs ?? [];
  const dashboardHistoryRun = runs.find((run) => run.runId === dashboardRun?.runId);
  const dashboardRunWithoutHistory =
    !syncRunsQuery.isPending && !dashboardHistoryRun ? dashboardRun : null;
  const remoteActiveRun = activeSyncQuery.data?.activeRun ?? null;
  const remoteActiveIsStale = activeSyncQuery.data?.isStale ?? false;
  const lockConflict = syncError?.isLockConflict ? syncError : null;

  const isBlockedByActiveLock =
    lockConflict !== null ||
    (!isExecuting && remoteActiveRun?.status === "RUNNING" && !remoteActiveIsStale);
  const syncActionsDisabled = isExecuting || activeSyncQuery.isPending || isBlockedByActiveLock;

  const canResumeRemoteRun =
    !syncActionsDisabled &&
    (remoteActiveRun?.status === "PAUSED" ||
      (remoteActiveRun?.status === "RUNNING" && remoteActiveIsStale));

  const cancelFullRefresh = useCallback(() => {
    setIsFullRefreshDialogOpen(false);
    const trigger = fullRefreshTriggerRef.current;
    (trigger && !trigger.disabled ? trigger : statusHeadingRef.current)?.focus();
  }, []);

  const inspectedFailureRun: SyncRunSummary | null = (() => {
    if (selectedFailureRunId) {
      const explicit = runs.find((r) => r.runId === selectedFailureRunId && r.failedCount > 0);
      if (explicit) {
        return explicit;
      }
      if (liveRun && liveRun.runId === selectedFailureRunId && liveRun.failedCount > 0) {
        return liveRun;
      }
    }
    if (liveRun && liveRun.failedCount > 0) {
      return liveRun;
    }
    if (dashboardHistoryRun && dashboardHistoryRun.failedCount > 0) {
      return dashboardHistoryRun;
    }
    if (dashboardRun && !dashboardHistoryRun) {
      return null;
    }
    if (remoteActiveRun && remoteActiveRun.failedCount > 0) {
      return remoteActiveRun;
    }
    return runs.find((r) => r.failedCount > 0) ?? null;
  })();

  const failureRun = inspectedFailureRun ?? dashboardRunWithoutHistory;
  const failureRunId = failureRun?.runId;
  const failuresQuery = useQuery({
    queryKey: ["sync-failures", failureRunId ?? "none"],
    queryFn: () => apiClient.getSyncRunFailures(failureRunId!),
    enabled: failureRunId !== undefined,
  });

  function captureError(error: unknown) {
    const notice: SyncErrorNotice =
      error instanceof PortalApiError
        ? {
            code: error.code,
            message: error.message,
            isLockConflict: error.status === 409 && error.code === "SYNC_ALREADY_RUNNING",
            lockedRun: error.activeRun,
          }
        : {
            code: "SYNC_EXECUTION_ERROR",
            message: error instanceof Error ? error.message : "เกิดข้อผิดพลาดระหว่างการซิงก์ข้อมูล",
            isLockConflict: false,
          };
    setSyncError(notice);
    return notice;
  }

  async function refreshActiveStatus(lockToClear: SyncErrorNotice | null) {
    const { isSuccess } = await activeSyncQuery.refetch();
    if (isSuccess && lockToClear) {
      setSyncError((notice) => (notice === lockToClear ? null : notice));
    }
  }

  function refreshSyncQueries(runIdForFailures: string | null) {
    void queryClient.invalidateQueries({ queryKey: ["sync-runs"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    void queryClient.invalidateQueries({
      queryKey: runIdForFailures ? ["sync-failures", runIdForFailures] : ["sync-failures"],
    });
  }

  function handleRefreshStatus() {
    void refreshActiveStatus(lockConflict);
    void syncRunsQuery.refetch();
    if (failureRunId) {
      void failuresQuery.refetch();
    }
  }

  function recordRun(run: SyncRunSummary) {
    setLiveRun(run);
    queryClient.setQueryData<ActiveSyncResponse>(["sync-active"], (current) => {
      const active = current?.activeRun;
      if (
        run.status === "RUNNING" ||
        (run.status === "PAUSED" && (active?.status !== "RUNNING" || active.runId === run.runId))
      ) {
        return { activeRun: run, isStale: false };
      }
      return active?.runId === run.runId ? { activeRun: null, isStale: false } : current;
    });
  }

  async function pauseAndStopLoop(currentRun: SyncRunSummary): Promise<void> {
    if (currentRun.status !== "PAUSED") {
      const paused = await apiClient.pauseSync(currentRun.runId);
      recordRun(paused.run);
    }
    setPhaseLabel("พักการซิงก์ชั่วคราวแล้ว — คงรายการที่เหลือไว้ใน Sync Queue");
  }

  async function executeStepLoop(initialRun: SyncRunSummary, initiallyDone: boolean) {
    let currentRun = initialRun;
    let done = initiallyDone;

    while (!done) {
      if (pauseRequestedRef.current) {
        await pauseAndStopLoop(currentRun);
        return;
      }

      setPhaseLabel("กำลังดึงระเบียนข้อมูล อสม. (6 แท็บ) ทีละ 20 รายการ...");
      const step = await apiClient.stepSync(currentRun.runId);
      currentRun = step.run;
      done = step.done;
      recordRun(currentRun);

      if (currentRun.status === "FAILED") {
        setSyncError({
          code: currentRun.errorSummary ?? "SYNC_EXECUTION_ERROR",
          message: "ตรวจสอบสถานะรอบซิงก์ก่อนเริ่มรอบใหม่",
          isLockConflict: false,
        });
        setPhaseLabel("");
        return;
      }

      if (!done && (pauseRequestedRef.current || currentRun.status === "PAUSED")) {
        await pauseAndStopLoop(currentRun);
        return;
      }
    }

    setPhaseLabel("จบรอบการซิงก์");
  }

  async function runSyncOperation(
    initialPhaseLabel: string,
    operation: () => Promise<string | null>,
  ) {
    statusHeadingRef.current?.focus();
    setSyncError(null);
    setElapsedSeconds(0);
    setIsPausing(false);
    pauseRequestedRef.current = false;
    setIsExecuting(true);
    setPhaseLabel(initialPhaseLabel);

    let affectedRunId: string | null = null;
    let lockToClear: SyncErrorNotice | null = null;
    try {
      affectedRunId = await operation();
    } catch (error) {
      const notice = captureError(error);
      lockToClear = notice.isLockConflict ? notice : null;
      setPhaseLabel("");
    } finally {
      pauseRequestedRef.current = false;
      setIsPausing(false);
      setIsExecuting(false);
      refreshSyncQueries(affectedRunId);
      void refreshActiveStatus(lockToClear);
    }
  }

  function handleStartPlan(request: PlanSyncRequest) {
    // Clear any previous run card before Phase 1 so stale Pause controls cannot appear
    setLiveRun(null);
    setLookupsRefreshed(null);
    void runSyncOperation("กำลังเตรียมแผนซิงก์และอัปเดต Profile Lookup 11 ชุด...", async () => {
      const plan = await apiClient.planSync(request);
      recordRun(plan.run);
      setLookupsRefreshed(plan.lookupsRefreshed);
      void queryClient.invalidateQueries({ queryKey: ["sync-runs"] });
      await executeStepLoop(plan.run, plan.done);
      return plan.run.runId;
    });
  }

  function handleRequestPause() {
    if (!isExecuting || isPausing) {
      return;
    }
    // Cooperative pause: stops cleanly right after the current 20-item chunk commits without racing /step
    pauseRequestedRef.current = true;
    setIsPausing(true);
    setPhaseLabel("กำลังพักรอบซิงก์หลังจบชุดปัจจุบัน...");
    statusHeadingRef.current?.focus();
  }

  function handleResumeRun(runToResume: SyncRunSummary) {
    setLiveRun(runToResume);
    setLookupsRefreshed(null);
    void runSyncOperation("กำลังเชื่อมต่อคิวซิงก์และทำงานต่อจากรายการที่ค้าง...", async () => {
      await executeStepLoop(runToResume, runToResume.remainingPending === 0);
      return runToResume.runId;
    });
  }

  function handleRetryFailedRun(runId: string) {
    setLiveRun(null);
    setLookupsRefreshed(null);
    void runSyncOperation("กำลังจัดคิวใหม่เฉพาะรายการที่ล้มเหลว (Retry Failed)...", async () => {
      const retried = await apiClient.retryFailedSync(runId);
      recordRun(retried.run);
      await executeStepLoop(retried.run, retried.run.remainingPending === 0);
      return runId;
    });
  }

  const progressRun = lockConflict
    ? (lockConflict.lockedRun ?? (remoteActiveRun?.status === "RUNNING" ? remoteActiveRun : null))
    : isExecuting
      ? liveRun
      : (remoteActiveRun ?? liveRun);
  const progressPercent = progressRun ? computeProgressPercent(progressRun) : 0;
  const failures = failuresQuery.data?.failures ?? [];

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">ซิงก์ข้อมูลจาก ThaiPHC</h1>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-2 leading-normal">
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
            จ.{session.environment.geographicScope.provinceNameTh} (
            {session.environment.geographicScope.provinceCode}) / อ.
            {session.environment.geographicScope.districtNameTh} (
            {session.environment.geographicScope.districtCode})
          </span>
          <span className="inline-flex items-center gap-2 leading-normal">
            <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
            อ่านข้อมูลจาก ThaiPHC เท่านั้น
          </span>
        </div>
      </header>

      <section
        aria-labelledby="sync-status-heading"
        className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-card)] sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="sync-status-heading"
            ref={statusHeadingRef}
            tabIndex={-1}
            className="rounded-sm text-base font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            สถานะ Manual Sync
          </h2>
          <button
            type="button"
            onClick={handleRefreshStatus}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-input px-3 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
            รีเฟรชสถานะ
          </button>
        </div>

        {isBlockedByActiveLock ? (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-paused-border bg-paused-bg p-3 text-sm leading-normal text-paused-fg"
          >
            <p className="flex items-center gap-2 font-semibold">
              <PauseCircle className="size-4 shrink-0" aria-hidden="true" />
              กำลังมีรอบซิงก์ทำงานอยู่ จึงเริ่มรอบใหม่ไม่ได้
            </p>
            <p className="mt-1">
              รอให้รอบนี้จบหรือพัก แล้วกดรีเฟรชสถานะ หากไม่มีการอัปเดตเกิน 15 นาที ระบบจะแสดงทางเลือกให้ทำต่อ
            </p>
            <span className="font-mono text-xs">SYNC_ALREADY_RUNNING</span>
          </div>
        ) : null}

        {canResumeRemoteRun ? (
          <p className="mt-3 rounded-lg border border-paused-border bg-paused-bg p-3 text-sm leading-normal text-paused-fg">
            {remoteActiveIsStale ? (
              <>
                ไม่มีการอัปเดตเกิน 15 นาที สามารถทำต่อจากคิวเดิมได้{" "}
                <span className="font-mono text-xs">STALE_LOCK</span>
              </>
            ) : (
              "รอบนี้พักอยู่ สามารถทำต่อจากรายการที่เหลือใน Sync Queue ได้"
            )}
          </p>
        ) : null}

        {syncError && !syncError.isLockConflict ? (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-critical-border bg-critical-bg p-3 text-sm leading-normal text-critical-fg"
          >
            <p className="font-semibold">การซิงก์หยุดทำงานเนื่องจากข้อผิดพลาด</p>
            <p className="mt-1 wrap-anywhere">{syncError.message}</p>
            <span className="font-mono text-xs wrap-anywhere">{syncError.code}</span>
          </div>
        ) : null}

        <p role="status" className="text-sm leading-normal text-muted-foreground not-empty:mt-3">
          {isExecuting
            ? phaseLabel
            : activeSyncQuery.isFetching
              ? "กำลังตรวจสอบรอบซิงก์..."
              : !progressRun && !syncError && !activeSyncQuery.isError
                ? "ไม่มีรอบซิงก์ที่กำลังทำงานหรือพักอยู่"
                : null}
          {!isExecuting && liveRun?.status === "COMPLETED" ? (
            <span className="block">
              จบรอบการซิงก์
              {liveRun.runId !== progressRun?.runId ? (
                <>
                  {" "}
                  <span className="font-mono wrap-anywhere tabular-nums">
                    {liveRun.runId}
                  </span> · {formatSyncModeDisplay(liveRun)} · ประมวลผล{" "}
                  <span className="font-mono tabular-nums">
                    {liveRun.processedCount} / {liveRun.totalQueued}
                  </span>{" "}
                  · สำเร็จ <span className="font-mono tabular-nums">{liveRun.succeededCount}</span> ·
                  ล้มเหลว <span className="font-mono tabular-nums">{liveRun.failedCount}</span>
                </>
              ) : null}
            </span>
          ) : null}
        </p>
        {activeSyncQuery.isError ? (
          <p role="alert" className="mt-2 text-sm leading-normal text-critical-fg">
            ตรวจสอบรอบปัจจุบันไม่ได้ กดรีเฟรชสถานะเพื่อตรวจสอบอีกครั้ง
          </p>
        ) : null}

        {progressRun ? (
          <div className="mt-3 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-primary/25 bg-primary-soft px-2 py-1 font-mono text-xs font-semibold wrap-anywhere text-primary-hover">
                {formatSyncModeDisplay(progressRun)}
              </span>
              <SyncStatusBadge status={progressRun.status} />
            </div>
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs leading-normal wrap-anywhere text-muted-foreground">
              <span className="font-mono tabular-nums">{progressRun.runId}</span>
              <span>ผู้สั่งซิงก์ {progressRun.startedByEmail}</span>
              <span>อัปเดตล่าสุด {formatBangkokTimestamp(progressRun.heartbeatAtUtc)}</span>
              {isExecuting ? <span>ใช้เวลา {formatSeconds(elapsedSeconds)}</span> : null}
              {lookupsRefreshed !== null && progressRun.runId === liveRun?.runId ? (
                <span>อัปเดต Profile Lookup {lookupsRefreshed} ชุด</span>
              ) : null}
            </p>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-medium text-foreground">
                  ความคืบหน้าคิวซิงก์รายบุคคล (ทีละ 20 รายการ)
                </span>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span className="text-foreground">
                    {progressRun.processedCount} / {progressRun.totalQueued}
                  </span>
                  <span className="font-semibold text-primary">{progressPercent}%</span>
                </div>
              </div>
              <div
                role="progressbar"
                aria-valuenow={progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="ความคืบหน้าการซิงก์ข้อมูล อสม."
                className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary transition-all duration-200 motion-reduce:transition-none"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
              <div className="rounded-lg border border-clean-border bg-clean-bg p-3">
                <dt className="text-xs font-medium text-clean-fg">สำเร็จ</dt>
                <dd className="mt-0.5 font-mono text-xl font-bold text-clean-fg tabular-nums">
                  {progressRun.succeededCount.toLocaleString("en-US")}
                </dd>
              </div>
              <div className="rounded-lg border border-info-border bg-info-bg p-3">
                <dt className="text-xs font-medium text-info-fg">รอคิว</dt>
                <dd className="mt-0.5 font-mono text-xl font-bold text-info-fg tabular-nums">
                  {progressRun.remainingPending.toLocaleString("en-US")}
                </dd>
              </div>
              <div className="rounded-lg border border-critical-border bg-critical-bg p-3">
                <dt className="text-xs font-medium text-critical-fg">ล้มเหลว</dt>
                <dd className="mt-0.5 font-mono text-xl font-bold text-critical-fg tabular-nums">
                  {progressRun.failedCount.toLocaleString("en-US")}
                </dd>
              </div>
              <div className="rounded-lg border border-missing-border bg-missing-bg p-3">
                <dt className="flex items-start gap-1 text-xs font-medium text-missing-fg">
                  <UserMinus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>ไม่พบในต้นทาง</span>
                </dt>
                <dd className="mt-0.5 font-mono text-xl font-bold text-missing-fg tabular-nums">
                  {progressRun.missingInSourceCount.toLocaleString("en-US")}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-2">
              {isExecuting &&
              !syncError &&
              (progressRun.status === "RUNNING" || progressRun.status === "PAUSED") ? (
                <button
                  type="button"
                  disabled={isPausing}
                  onClick={handleRequestPause}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-paused-border bg-paused-bg px-3 text-sm font-medium text-paused-fg hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <PauseCircle className="size-4 shrink-0" aria-hidden="true" />
                  {isPausing ? "กำลังพัก..." : "พักชั่วคราว (Pause)"}
                </button>
              ) : null}

              {canResumeRemoteRun && remoteActiveRun ? (
                <button
                  type="button"
                  onClick={() => handleResumeRun(remoteActiveRun)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <Play className="size-4 shrink-0" aria-hidden="true" />
                  ทำต่อ (Resume)
                </button>
              ) : null}

              {!syncActionsDisabled && liveRun === progressRun && progressRun.failedCount > 0 ? (
                <button
                  type="button"
                  onClick={() => handleRetryFailedRun(progressRun.runId)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-critical-border bg-critical-bg px-3 py-2 text-left text-sm font-medium text-critical-fg hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
                  ลองใหม่เฉพาะรายการที่ล้มเหลว (Retry Failed)
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>

      {/* 3. Sync Mode Launcher (3-Column Card Grid) */}
      <section aria-labelledby="sync-launcher-heading" className="space-y-3">
        <h2 id="sync-launcher-heading" className="text-base font-semibold text-foreground">
          เริ่มรอบซิงก์ใหม่
        </h2>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Card 1: Incremental Sync */}
          <article className="flex flex-col justify-between rounded-xl border-2 border-primary bg-card p-5 shadow-[var(--shadow-card)]">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Zap className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  Incremental Sync
                </span>
                <span className="rounded-md border border-primary/25 bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary-hover">
                  ค่าเริ่มต้น
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                ดึงรายชื่อปกติทั้งหมด (2 หน้า) + อัปเดต Profile Lookup 11 ชุด และซิงก์รายละเอียดเฉพาะคนใหม่ คนที่{" "}
                <code className="font-mono">updatedAt</code> เปลี่ยน และคนที่ยังไม่เคยดึงรายละเอียด
                (รอบแรกดึงครบทุกคนอัตโนมัติ)
              </p>
            </div>

            <div className="mt-4">
              <button
                type="button"
                disabled={syncActionsDisabled}
                onClick={() => handleStartPlan({ mode: "INCREMENTAL" })}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>เริ่ม Incremental Sync</span>
              </button>
            </div>
          </article>

          {/* Card 2: Subdistrict Refresh */}
          <article className="flex flex-col justify-between rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  Subdistrict Refresh
                </span>
                <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  รีเฟรชเฉพาะตำบล
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                บังคับดึงรายละเอียด 6 แท็บใหม่ทุกคนในตำบลที่เลือก (เหมาะหลัง รพ.สต. แจ้งว่าแก้ไขแท็บย่อยครบแล้ว
                ~15–30 วินาที)
              </p>

              <div className="pt-1">
                <label
                  htmlFor="subdistrict-refresh-select"
                  className="block text-xs font-medium text-foreground"
                >
                  เลือกตำบลในอำเภอสอง (540601–540608)
                </label>
                <select
                  id="subdistrict-refresh-select"
                  value={selectedSubdistrict}
                  disabled={syncActionsDisabled}
                  onChange={(e) =>
                    setSelectedSubdistrict(e.target.value as SongSubdistrictInfo["code"])
                  }
                  className="mt-1 block min-h-11 w-full rounded-lg border border-input bg-card px-3 py-2 text-xs font-medium text-foreground disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  {SONG_SUBDISTRICTS.map((sub) => (
                    <option key={sub.code} value={sub.code}>
                      {sub.code} — ต.{sub.nameTh} ({sub.nameEn})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4">
              <button
                type="button"
                disabled={syncActionsDisabled}
                onClick={() =>
                  handleStartPlan({
                    mode: "SUBDISTRICT_REFRESH",
                    targetSubdistrictCode: selectedSubdistrict,
                  })
                }
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-input bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>ซิงก์เฉพาะตำบลที่เลือก</span>
              </button>
            </div>
          </article>

          {/* Card 3: Full Refresh */}
          <article className="flex flex-col justify-between rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Database className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  Full Refresh
                </span>
                <span className="rounded-md border border-warning-border bg-warning-bg px-2 py-0.5 text-xs font-medium text-warning-fg">
                  รีเฟรชทั้งอำเภอ
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                บังคับดึงรายละเอียด 6 แท็บใหม่ครบทุกคนที่ได้รับอนุมัติใน จ.แพร่ (54) / อ.สอง (5406) + อัปเดต Profile
                Lookup ทั้ง 11 ชุด (~2.5–3.5 นาที)
              </p>
            </div>

            <div className="mt-4">
              <button
                ref={fullRefreshTriggerRef}
                type="button"
                disabled={syncActionsDisabled}
                onClick={() => setIsFullRefreshDialogOpen(true)}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-input bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <RefreshCw className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>เริ่ม Full Refresh ทั้งอำเภอ</span>
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* 4. Failed Queue Items Inspector */}
      {dashboardRunWithoutHistory ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          รอบซิงก์ที่จบล่าสุด {formatBangkokTimestamp(dashboardRunWithoutHistory.finishedAtUtc)} ·{" "}
          {dashboardRunWithoutHistory.syncMode} ·{" "}
          {syncRunsQuery.isError
            ? "โหลดรายละเอียดขอบเขตของรอบนี้ไม่ได้"
            : "ไม่พบรายละเอียดขอบเขตของรอบนี้ในประวัติล่าสุด"}
        </p>
      ) : null}
      {failureRun ? (
        <FailedQueueInspector
          runId={failureRun.runId}
          failedCount={inspectedFailureRun?.failedCount}
          modeDisplay={
            inspectedFailureRun ? formatSyncModeDisplay(inspectedFailureRun) : failureRun.syncMode
          }
          failures={failures}
          isPending={failuresQuery.isPending}
          errorMessage={failuresQuery.isError ? failuresQuery.error.message : null}
          retryDisabled={syncActionsDisabled}
          onRetryFailed={handleRetryFailedRun}
          formatTimestamp={formatBangkokTimestamp}
        />
      ) : null}

      {/* 5. Sync Run History Table */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-base font-semibold text-foreground">
              ประวัติการซิงก์ข้อมูล (Sync Run History)
            </h2>
          </div>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {runs.length} รายการล่าสุด
          </span>
        </div>

        {syncRunsQuery.isPending ? (
          <div role="status" className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>กำลังโหลดประวัติการซิงก์...</span>
          </div>
        ) : syncRunsQuery.isError ? (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-critical-border bg-critical-bg p-3 text-xs text-critical-fg"
          >
            ไม่สามารถโหลดประวัติการซิงก์ได้: {syncRunsQuery.error.message}
          </div>
        ) : runs.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-border bg-background px-4 py-6 text-center text-sm text-muted-foreground">
            ยังไม่มีประวัติการซิงก์ข้อมูล — กด &ldquo;เริ่ม Incremental Sync&rdquo; เพื่อดึงข้อมูลชุดแรกจากระบบ
            ThaiPHC
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-muted text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2.5">เวลาเริ่ม / Run ID</th>
                  <th className="px-3 py-2.5">โหมด (Sync Mode)</th>
                  <th className="px-3 py-2.5">ผู้สั่งซิงก์</th>
                  <th className="px-3 py-2.5">สถานะ</th>
                  <th className="px-3 py-2.5 text-right">คิวทั้งหมด</th>
                  <th className="px-3 py-2.5 text-right">สำเร็จ</th>
                  <th className="px-3 py-2.5 text-right">ไม่เปลี่ยนแปลง</th>
                  <th className="px-3 py-2.5 text-right">ล้มเหลว</th>
                  <th className="px-3 py-2.5 text-right">ไม่พบในต้นทาง</th>
                  <th className="px-3 py-2.5 text-right">ระยะเวลา</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {runs.map((run) => {
                  const isExpanded = expandedRunId === run.runId;
                  return (
                    <Fragment key={run.runId}>
                      <tr className="transition-colors duration-150 hover:bg-muted/50 motion-reduce:transition-none">
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedRunId(isExpanded ? null : run.runId)}
                            className="inline-flex items-start gap-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                          >
                            {isExpanded ? (
                              <ChevronDown
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            ) : (
                              <ChevronRight
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            )}
                            <div>
                              <div className="font-mono text-xs whitespace-nowrap text-foreground tabular-nums">
                                {formatBangkokTimestamp(run.startedAtUtc)}
                              </div>
                              <div className="font-mono text-[11px] text-muted-foreground">
                                {run.runId}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap text-foreground">
                          {formatSyncModeDisplay(run)}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs text-foreground">
                          {run.startedByEmail}
                        </td>
                        <td className="px-3 py-2.5">
                          <SyncStatusBadge status={run.status} />
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                          {run.totalQueued.toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs text-clean-fg tabular-nums">
                          {run.succeededCount.toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs text-muted-foreground tabular-nums">
                          {run.unchangedCount.toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs text-critical-fg tabular-nums">
                          {run.failedCount.toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs text-missing-fg tabular-nums">
                          {run.missingInSourceCount.toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                          {formatDuration(run.startedAtUtc, run.finishedAtUtc)}
                        </td>
                      </tr>
                      {isExpanded ? (
                        <tr className="bg-background">
                          <td colSpan={10} className="px-4 py-3 text-xs text-muted-foreground">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                                <span>
                                  จำนวนในต้นทาง:{" "}
                                  <strong className="font-mono text-foreground tabular-nums">
                                    {run.totalInSource.toLocaleString("en-US")}
                                  </strong>
                                </span>
                                <span>
                                  ประมวลผลแล้ว:{" "}
                                  <strong className="font-mono text-foreground tabular-nums">
                                    {run.processedCount.toLocaleString("en-US")}
                                  </strong>
                                </span>
                                {run.targetSubdistrictCode ? (
                                  <span>
                                    ตำบลเป้าหมาย:{" "}
                                    <strong className="font-mono text-foreground">
                                      {getSongSubdistrictLabel(run.targetSubdistrictCode)}
                                    </strong>
                                  </span>
                                ) : null}
                                {run.errorSummary ? (
                                  <span className="font-mono text-critical-fg">
                                    Error: {run.errorSummary}
                                  </span>
                                ) : null}
                              </div>

                              {run.failedCount > 0 ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedFailureRunId(run.runId)}
                                    className="inline-flex items-center gap-1 rounded border border-input bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                                  >
                                    <span>ตรวจสอบรายการที่ล้มเหลว</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={syncActionsDisabled}
                                    onClick={() => handleRetryFailedRun(run.runId)}
                                    className="inline-flex items-center gap-1 rounded border border-critical-border bg-critical-bg px-2.5 py-1 text-xs font-medium text-critical-fg transition-colors duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                                  >
                                    <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>ลองใหม่รายการล้มเหลว</span>
                                  </button>
                                </div>
                              ) : null}
                            </div>

                            <div className="mt-2">
                              <span className="font-medium text-foreground">
                                ฟิลด์ใหม่ที่พบจากต้นทาง (unexpected_fields):
                              </span>{" "}
                              {run.unexpectedFields.length === 0 ? (
                                <span>ไม่พบฟิลด์ใหม่เพิ่มเติม</span>
                              ) : (
                                <span className="mt-1 inline-flex flex-wrap gap-1.5">
                                  {run.unexpectedFields.map((field) => (
                                    <code
                                      key={field}
                                      className="rounded border border-warning-border bg-warning-bg px-1.5 py-0.5 font-mono text-[11px] text-warning-fg"
                                    >
                                      {field}
                                    </code>
                                  ))}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Explicit Confirmation Dialog for Full Refresh */}
      <FullRefreshConfirmDialog
        open={isFullRefreshDialogOpen}
        confirmDisabled={syncActionsDisabled}
        onCancel={cancelFullRefresh}
        onConfirm={() => {
          setIsFullRefreshDialogOpen(false);
          handleStartPlan({ mode: "FULL_REFRESH" });
        }}
      />
    </div>
  );
}
