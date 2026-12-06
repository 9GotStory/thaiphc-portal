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
  ShieldCheck,
  UserMinus,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getSongSubdistrictLabel,
  SONG_SUBDISTRICTS,
  type ActiveSyncResponse,
  type DashboardLastSyncInfo,
  type OperatorSessionResponse,
  type PlanSyncRequest,
  type SongSubdistrictInfo,
  type SyncRunsResponse,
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

function SyncCount({
  label,
  count,
  className,
}: {
  label: string;
  count: number;
  className?: string;
}) {
  return (
    <div className="inline-flex flex-wrap gap-x-1">
      <dt>{label}</dt>
      <dd className={`font-mono tabular-nums ${className ?? "text-foreground"}`}>
        {count.toLocaleString("en-US")}
      </dd>
    </div>
  );
}

function SyncRunDetails({ run }: { run: SyncRunSummary }) {
  const endTime = run.finishedAtUtc ?? (run.status === "RUNNING" ? null : run.heartbeatAtUtc);
  return (
    <div className="space-y-2 text-xs leading-normal text-muted-foreground">
      <dl className="flex flex-wrap gap-x-4 gap-y-1.5">
        <SyncCount label="จำนวนในต้นทาง" count={run.totalInSource} />
        <SyncCount label="ประมวลผลแล้ว" count={run.processedCount} />
        <div className="flex flex-wrap gap-x-1">
          <dt>ระยะเวลา</dt>
          <dd className="text-foreground">{formatDuration(run.startedAtUtc, endTime)}</dd>
        </div>
        {run.targetSubdistrictCode ? (
          <div className="flex flex-wrap gap-x-1">
            <dt>ตำบลเป้าหมาย</dt>
            <dd className="text-foreground">
              {getSongSubdistrictLabel(run.targetSubdistrictCode)}
            </dd>
          </div>
        ) : null}
      </dl>
      {run.errorSummary ? (
        <p className="wrap-anywhere text-critical-fg">
          รหัสข้อผิดพลาดของรอบ <code>{run.errorSummary}</code>
        </p>
      ) : null}
      <div>
        <span className="font-medium text-foreground">ฟิลด์ใหม่ที่พบจากต้นทาง (unexpected_fields)</span>
        {run.unexpectedFields.length ? (
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {run.unexpectedFields.map((field) => (
              <li
                key={field}
                className="rounded border border-warning-border bg-warning-bg px-1.5 py-0.5 font-mono wrap-anywhere text-warning-fg"
              >
                {field}
              </li>
            ))}
          </ul>
        ) : (
          <p>ไม่พบฟิลด์ใหม่เพิ่มเติม</p>
        )}
      </div>
    </div>
  );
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
  const [inspection, setInspection] = useState<{
    runId: string;
    source: "history" | "current";
  } | null>(dashboardRun ? { runId: dashboardRun.runId, source: "history" } : null);
  const [selectedSubdistrict, setSelectedSubdistrict] = useState<SongSubdistrictInfo["code"]>(
    SONG_SUBDISTRICTS[0]!.code,
  );
  const [isFullRefreshDialogOpen, setIsFullRefreshDialogOpen] = useState(false);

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

  const inspectedRunId = inspection?.runId;
  const failuresQuery = useQuery({
    queryKey: ["sync-failures", inspectedRunId],
    queryFn: () => apiClient.getSyncRunFailures(inspectedRunId!),
    enabled: inspectedRunId !== undefined,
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
    if (inspectedRunId) {
      void failuresQuery.refetch();
    }
  }

  function recordRun(run: SyncRunSummary) {
    setLiveRun(run);
    queryClient.setQueryData<SyncRunsResponse>(
      ["sync-runs"],
      (current) =>
        current && { runs: current.runs.map((entry) => (entry.runId === run.runId ? run : entry)) },
    );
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
    void queryClient.invalidateQueries({ queryKey: ["sync-failures", run.runId] });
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
    setLiveRun(showCurrentInspection ? progressRun : null);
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
  const updatedHistoryRun = isExecuting ? liveRun : remoteActiveRun;
  const showCurrentInspection =
    inspection?.source === "current" && progressRun?.runId === inspectedRunId;
  const dashboardFallback =
    !showCurrentInspection &&
    dashboardRun &&
    dashboardRun.runId === inspectedRunId &&
    !syncRunsQuery.isPending &&
    !runs.some((run) => run.runId === inspectedRunId)
      ? dashboardRun
      : null;

  function renderFailures(runId: string, modeDisplay: string, selectedRun?: SyncRunSummary) {
    const failures = failuresQuery.data?.failures ?? [];
    return (
      <FailedQueueInspector
        runId={runId}
        failedCount={selectedRun?.failedCount}
        modeDisplay={modeDisplay}
        failures={failures}
        isPending={failuresQuery.isPending}
        errorMessage={failuresQuery.isError ? failuresQuery.error.message : null}
        onReload={() => void failuresQuery.refetch()}
        retryDisabled={syncActionsDisabled || failuresQuery.isFetching}
        hasPendingItems={!!selectedRun?.remainingPending}
        onRetryFailed={() => handleRetryFailedRun(runId)}
        formatTimestamp={formatBangkokTimestamp}
      />
    );
  }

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
          {!isExecuting && !syncError && liveRun?.status === "COMPLETED" ? (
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

              <button
                type="button"
                aria-expanded={showCurrentInspection}
                onClick={() =>
                  setInspection(
                    showCurrentInspection ? null : { runId: progressRun.runId, source: "current" },
                  )
                }
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-input px-3 py-2 text-left text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {showCurrentInspection ? (
                  <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                )}
                รายละเอียดและรายการล้มเหลวของรอบนี้
              </button>
            </div>
            {showCurrentInspection ? (
              <div className="space-y-3">
                <SyncRunDetails run={progressRun} />
                {renderFailures(progressRun.runId, formatSyncModeDisplay(progressRun), progressRun)}
              </div>
            ) : null}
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

      <section
        aria-labelledby="sync-history-heading"
        className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-card)] sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="sync-history-heading" className="flex items-center gap-2 text-base font-semibold">
            <Clock className="size-4 shrink-0 text-primary" aria-hidden="true" />
            ประวัติการซิงก์ข้อมูล (Sync Run History)
          </h2>
          {syncRunsQuery.data ? (
            <span className="text-xs text-muted-foreground">{runs.length} รายการล่าสุด</span>
          ) : null}
        </div>

        {syncRunsQuery.isPending ? (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            กำลังโหลดประวัติการซิงก์...
          </p>
        ) : null}
        {syncRunsQuery.isError ? (
          <div className="mt-3 rounded-lg border border-critical-border bg-critical-bg p-3">
            <p role="alert" className="text-sm wrap-anywhere text-critical-fg">
              ไม่สามารถโหลดประวัติการซิงก์ได้ · {syncRunsQuery.error.message}
            </p>
            <button
              type="button"
              disabled={syncRunsQuery.isFetching}
              onClick={() => void syncRunsQuery.refetch()}
              className="mt-2 min-h-11 rounded-lg border border-input bg-card px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60"
            >
              โหลดประวัติอีกครั้ง
            </button>
          </div>
        ) : null}
        {syncRunsQuery.isSuccess && runs.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">ยังไม่มีประวัติการซิงก์ข้อมูล</p>
        ) : null}
        {runs.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {runs.map((run) => {
              const isExpanded = !showCurrentInspection && inspectedRunId === run.runId;
              const displayedRun = updatedHistoryRun?.runId === run.runId ? updatedHistoryRun : run;
              return (
                <li key={run.runId} className="rounded-lg border border-border">
                  <div className="grid gap-2 p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setInspection(isExpanded ? null : { runId: run.runId, source: "history" })
                      }
                      className="flex min-h-11 items-start gap-2 rounded-md text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      {isExpanded ? (
                        <ChevronDown
                          className="mt-1 size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronRight
                          className="mt-1 size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      )}
                      <span className="min-w-0 space-y-1">
                        <span className="block text-sm font-semibold wrap-anywhere">
                          {formatSyncModeDisplay(displayedRun)}
                        </span>
                        <span className="block text-xs wrap-anywhere text-muted-foreground">
                          {formatBangkokTimestamp(run.startedAtUtc)} ·{" "}
                          <span className="font-mono">{run.runId}</span>
                        </span>
                        <span className="sr-only">รายละเอียดและรายการล้มเหลว</span>
                      </span>
                    </button>
                    <div className="space-y-2 ps-6 lg:ps-0">
                      <SyncStatusBadge status={displayedRun.status} />
                      <dl className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <SyncCount label="คิวทั้งหมด" count={displayedRun.totalQueued} />
                        <SyncCount
                          label="สำเร็จ"
                          count={displayedRun.succeededCount}
                          className="text-clean-fg"
                        />
                        <SyncCount
                          label="ล้มเหลว"
                          count={displayedRun.failedCount}
                          className="text-critical-fg"
                        />
                        <SyncCount label="ไม่เปลี่ยนแปลง" count={displayedRun.unchangedCount} />
                        <SyncCount
                          label="ไม่พบในต้นทาง"
                          count={displayedRun.missingInSourceCount}
                          className="text-missing-fg"
                        />
                      </dl>
                      <p className="text-xs wrap-anywhere text-muted-foreground">
                        {run.startedByEmail}
                      </p>
                    </div>
                  </div>
                  {isExpanded ? (
                    <div className="space-y-3 border-t border-border bg-background p-3">
                      <SyncRunDetails run={displayedRun} />
                      {renderFailures(run.runId, formatSyncModeDisplay(displayedRun), displayedRun)}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}

        {dashboardFallback ? (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-muted-foreground">
              รอบซิงก์ที่จบล่าสุด {formatBangkokTimestamp(dashboardFallback.finishedAtUtc)} ·{" "}
              {dashboardFallback.syncMode} ·{" "}
              {syncRunsQuery.isError
                ? "โหลดรายละเอียดขอบเขตของรอบนี้ไม่ได้"
                : "ไม่พบรายละเอียดขอบเขตของรอบนี้ในประวัติล่าสุด"}
            </p>
            {renderFailures(dashboardFallback.runId, dashboardFallback.syncMode)}
          </div>
        ) : null}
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
