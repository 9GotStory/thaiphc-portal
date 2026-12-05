import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  Lock,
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
import { Fragment, useEffect, useRef, useState } from "react";
import {
  getSongSubdistrictLabel,
  SONG_SUBDISTRICTS,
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

  const isBlockedByActiveLock =
    !isExecuting &&
    remoteActiveRun !== null &&
    remoteActiveRun.status === "RUNNING" &&
    !remoteActiveIsStale;

  const canResumeRemoteRun =
    !isExecuting &&
    remoteActiveRun !== null &&
    (remoteActiveRun.status === "PAUSED" ||
      (remoteActiveRun.status === "RUNNING" && remoteActiveIsStale));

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
    if (error instanceof PortalApiError) {
      setSyncError({
        code: error.code,
        message: error.message,
        isLockConflict: error.status === 409 && error.code === "SYNC_ALREADY_RUNNING",
        lockedRun: error.activeRun,
      });
    } else {
      setSyncError({
        code: "SYNC_EXECUTION_ERROR",
        message: error instanceof Error ? error.message : "เกิดข้อผิดพลาดระหว่างการซิงก์ข้อมูล",
        isLockConflict: false,
      });
    }
  }

  async function refreshSyncQueries(runIdForFailures?: string | null) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["sync-runs"] }),
      queryClient.invalidateQueries({ queryKey: ["sync-active"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] }),
      queryClient.invalidateQueries({
        queryKey: runIdForFailures ? ["sync-failures", runIdForFailures] : ["sync-failures"],
      }),
    ]);
  }

  async function pauseAndStopLoop(currentRun: SyncRunSummary): Promise<void> {
    if (currentRun.status !== "PAUSED") {
      const paused = await apiClient.pauseSync(currentRun.runId);
      setLiveRun(paused.run);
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
      setLiveRun(currentRun);

      if (!done && (pauseRequestedRef.current || currentRun.status === "PAUSED")) {
        await pauseAndStopLoop(currentRun);
        return;
      }
    }

    setPhaseLabel("ซิงก์ข้อมูลเสร็จสมบูรณ์");
  }

  async function runSyncOperation(
    initialPhaseLabel: string,
    operation: () => Promise<string | null>,
  ) {
    setSyncError(null);
    setElapsedSeconds(0);
    setIsPausing(false);
    pauseRequestedRef.current = false;
    setIsExecuting(true);
    setPhaseLabel(initialPhaseLabel);

    let affectedRunId: string | null = null;
    try {
      affectedRunId = await operation();
    } catch (error) {
      captureError(error);
    } finally {
      pauseRequestedRef.current = false;
      setIsPausing(false);
      setIsExecuting(false);
      await refreshSyncQueries(affectedRunId);
    }
  }

  function handleStartPlan(request: PlanSyncRequest) {
    // Clear any previous run card before Phase 1 so stale Pause controls cannot appear
    setLiveRun(null);
    setLookupsRefreshed(null);
    void runSyncOperation("กำลังเตรียมแผนซิงก์และอัปเดต Profile Lookup 11 ชุด...", async () => {
      const plan = await apiClient.planSync(request);
      setLiveRun(plan.run);
      setLookupsRefreshed(plan.lookupsRefreshed);
      await queryClient.invalidateQueries({ queryKey: ["sync-runs"] });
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
    setLookupsRefreshed(null);
    void runSyncOperation("กำลังจัดคิวใหม่เฉพาะรายการที่ล้มเหลว (Retry Failed)...", async () => {
      const retried = await apiClient.retryFailedSync(runId);
      setLiveRun(retried.run);
      await executeStepLoop(retried.run, retried.run.remainingPending === 0);
      return runId;
    });
  }

  const displayedLockRun = syncError?.lockedRun ?? (isBlockedByActiveLock ? remoteActiveRun : null);
  const progressRun = liveRun;
  const progressPercent = progressRun ? computeProgressPercent(progressRun) : 0;
  const failures = failuresQuery.data?.failures ?? [];

  return (
    <div className="space-y-5">
      {/* 1. Security & Read-Only Boundary Banner */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              ซิงก์ข้อมูลจากระบบ ThaiPHC (Manual Sync Console)
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              ดึงข้อมูล 11 ชุด <span className="font-medium text-foreground">Profile Lookup</span>{" "}
              และระเบียนข้อมูล อสม. 6 แท็บแบบแบ่งชุดละ 20 รายการเข้าสู่ฐานข้อมูล Cloudflare D1
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void activeSyncQuery.refetch();
              void syncRunsQuery.refetch();
              if (failureRunId) {
                void failuresQuery.refetch();
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-input bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>รีเฟรชสถานะ</span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/25 bg-primary-soft px-2.5 py-1 font-mono text-xs font-medium text-primary-hover">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            จ.{session.environment.geographicScope.provinceNameTh} (
            {session.environment.geographicScope.provinceCode}) / อ.
            {session.environment.geographicScope.districtNameTh} (
            {session.environment.geographicScope.districtCode})
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-clean-border bg-clean-bg px-2.5 py-1 text-xs font-medium text-clean-fg">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Read-Only Mirror (ไม่แก้ไขข้อมูลต้นทางใน ThaiPHC)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ยืนยันตัวตนฝั่ง Server ด้วย Cloudflare Secrets (ไม่ส่งรหัสผ่านมายังเบราว์เซอร์)
          </span>
        </div>
      </section>

      {/* 2a. Active Sync Lock Banner (Fresh lock held by another/active run) */}
      {displayedLockRun || syncError?.isLockConflict ? (
        <section
          role="alert"
          className="rounded-xl border border-paused-border bg-paused-bg p-4 text-paused-fg shadow-[var(--shadow-card)]"
        >
          <div className="flex items-start gap-3">
            <PauseCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold">
                  กำลังมีรอบซิงก์ทำงานอยู่ — ระงับการเริ่มซิงก์ซ้อนชั่วคราว
                </h2>
                <span className="rounded border border-paused-border bg-card px-2 py-0.5 font-mono text-xs font-semibold">
                  SYNC_ALREADY_RUNNING
                </span>
              </div>
              {displayedLockRun ? (
                <p className="text-xs leading-relaxed">
                  ผู้สั่งซิงก์:{" "}
                  <span className="font-mono font-semibold">{displayedLockRun.startedByEmail}</span>{" "}
                  · โหมด:{" "}
                  <span className="font-mono font-semibold">
                    {formatSyncModeDisplay(displayedLockRun)}
                  </span>{" "}
                  · ความคืบหน้า:{" "}
                  <span className="font-mono font-semibold tabular-nums">
                    {displayedLockRun.processedCount} / {displayedLockRun.totalQueued}
                  </span>{" "}
                  · อัปเดตล่าสุด:{" "}
                  <span className="font-mono">
                    {formatBangkokTimestamp(displayedLockRun.heartbeatAtUtc)}
                  </span>
                </p>
              ) : (
                <p className="text-xs leading-relaxed">{syncError?.message}</p>
              )}
              <p className="text-xs opacity-90">
                ระบบใช้ Single Active Sync Lock เพื่อป้องกันการดึงข้อมูลซ้ำซ้อน กรุณารอให้รอบปัจจุบันเสร็จสิ้น
                (หรือรอหากไม่มีการอัปเดตเกิน 15 นาที)
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {/* 2b. Resumable Run Banner (PAUSED or Stale-Lock > 15 min) */}
      {canResumeRemoteRun && remoteActiveRun ? (
        <section
          role="region"
          aria-label="รอบซิงก์ที่สามารถทำต่อได้"
          className="rounded-xl border border-paused-border bg-paused-bg p-4 text-paused-fg shadow-[var(--shadow-card)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <PauseCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold">
                    {remoteActiveIsStale
                      ? "พบรอบซิงก์ค้างเกิน 15 นาที — สามารถรับช่วงซิงก์ต่อได้ทันที"
                      : "มีรอบซิงก์ที่พักชั่วคราวค้างอยู่ — พร้อมซิงก์ต่อจากคิวที่เหลือ"}
                  </h2>
                  <span className="rounded border border-paused-border bg-card px-2 py-0.5 font-mono text-xs font-semibold">
                    {remoteActiveIsStale ? "STALE_LOCK" : "PAUSED"}
                  </span>
                </div>
                <p className="text-xs leading-relaxed">
                  Run ID: <span className="font-mono font-semibold">{remoteActiveRun.runId}</span> ·
                  ผู้สั่งซิงก์:{" "}
                  <span className="font-mono font-semibold">{remoteActiveRun.startedByEmail}</span>{" "}
                  · โหมด:{" "}
                  <span className="font-mono font-semibold">
                    {formatSyncModeDisplay(remoteActiveRun)}
                  </span>{" "}
                  · ค้างอยู่:{" "}
                  <span className="font-mono font-semibold tabular-nums">
                    {remoteActiveRun.remainingPending.toLocaleString("en-US")}
                  </span>{" "}
                  รายการ (เสร็จแล้ว{" "}
                  <span className="font-mono tabular-nums">
                    {remoteActiveRun.processedCount} / {remoteActiveRun.totalQueued}
                  </span>
                  ) · อัปเดตล่าสุด:{" "}
                  <span className="font-mono">
                    {formatBangkokTimestamp(remoteActiveRun.heartbeatAtUtc)}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleResumeRun(remoteActiveRun)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>ทำต่อ (Resume)</span>
            </button>
          </div>
        </section>
      ) : null}

      {/* 2c. Non-Lock Error Callout */}
      {syncError && !syncError.isLockConflict ? (
        <section
          role="alert"
          className="rounded-xl border border-critical-border bg-critical-bg p-4 text-critical-fg shadow-[var(--shadow-card)]"
        >
          <div className="flex items-start gap-2.5">
            <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold">การซิงก์หยุดทำงานเนื่องจากข้อผิดพลาด</p>
                <span className="rounded border border-critical-border bg-card px-2 py-0.5 font-mono text-xs font-semibold">
                  {syncError.code}
                </span>
              </div>
              <p className="text-xs leading-relaxed">{syncError.message}</p>
            </div>
          </div>
        </section>
      ) : null}

      {/* 2d. Live Progress Card */}
      {progressRun ? (
        <section
          aria-live="polite"
          className="rounded-xl border border-info-border bg-card p-5 shadow-[var(--shadow-card)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-primary/25 bg-primary-soft px-2 py-0.5 font-mono text-xs font-semibold text-primary-hover">
                {formatSyncModeDisplay(progressRun)}
              </span>
              <SyncStatusBadge status={progressRun.status} />
              <span className="font-mono text-xs text-muted-foreground">{progressRun.runId}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>
                {phaseLabel}
                {lookupsRefreshed !== null ? ` · Profile Lookup ${lookupsRefreshed} ชุด` : ""}
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-border bg-muted px-2 py-0.5 font-mono text-foreground tabular-nums">
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                {isExecuting
                  ? formatSeconds(elapsedSeconds)
                  : formatDuration(progressRun.startedAtUtc, progressRun.finishedAtUtc)}
              </span>

              {isExecuting ? (
                <button
                  type="button"
                  disabled={isPausing}
                  onClick={handleRequestPause}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-paused-border bg-paused-bg px-3 py-1.5 text-xs font-medium text-paused-fg transition-colors duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{isPausing ? "กำลังพัก..." : "พักชั่วคราว (Pause)"}</span>
                </button>
              ) : null}

              {!isExecuting && progressRun.status === "PAUSED" && !isBlockedByActiveLock ? (
                <button
                  type="button"
                  onClick={() => handleResumeRun(progressRun)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>ทำต่อ (Resume)</span>
                </button>
              ) : null}

              {!isExecuting && progressRun.failedCount > 0 && !isBlockedByActiveLock ? (
                <button
                  type="button"
                  onClick={() => handleRetryFailedRun(progressRun.runId)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-critical-border bg-critical-bg px-3 py-1.5 text-xs font-medium text-critical-fg transition-colors duration-150 hover:opacity-90 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>ลองใหม่เฉพาะรายการที่ล้มเหลว (Retry Failed)</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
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

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-clean-border bg-clean-bg p-3">
              <div className="text-xs font-medium text-clean-fg">สำเร็จ</div>
              <div className="mt-0.5 font-mono text-xl font-bold text-clean-fg tabular-nums">
                {progressRun.succeededCount.toLocaleString("en-US")}
              </div>
            </div>
            <div className="rounded-lg border border-info-border bg-info-bg p-3">
              <div className="text-xs font-medium text-info-fg">รอคิว</div>
              <div className="mt-0.5 font-mono text-xl font-bold text-info-fg tabular-nums">
                {progressRun.remainingPending.toLocaleString("en-US")}
              </div>
            </div>
            <div className="rounded-lg border border-critical-border bg-critical-bg p-3">
              <div className="text-xs font-medium text-critical-fg">ล้มเหลว</div>
              <div className="mt-0.5 font-mono text-xl font-bold text-critical-fg tabular-nums">
                {progressRun.failedCount.toLocaleString("en-US")}
              </div>
            </div>
            <div className="rounded-lg border border-missing-border bg-missing-bg p-3">
              <div className="flex items-center gap-1 text-xs font-medium text-missing-fg">
                <UserMinus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="font-mono">MISSING_IN_SOURCE</span>
              </div>
              <div className="mt-0.5 font-mono text-xl font-bold text-missing-fg tabular-nums">
                {progressRun.missingInSourceCount.toLocaleString("en-US")}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* 3. Sync Mode Launcher (3-Column Card Grid) */}
      <section aria-labelledby="sync-launcher-heading" className="space-y-3">
        <h2 id="sync-launcher-heading" className="text-base font-semibold text-foreground">
          สั่งซิงก์ข้อมูล (Manual Sync — เลือก Sync Mode)
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Card 1: Incremental Sync */}
          <article className="flex flex-col justify-between rounded-xl border-2 border-primary bg-card p-5 shadow-[var(--shadow-card)]">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Zap className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  Incremental Sync
                </span>
                <span className="rounded-md border border-primary/25 bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary-hover">
                  เร็วที่สุด · ค่าเริ่มต้น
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
                disabled={isExecuting || isBlockedByActiveLock}
                onClick={() => handleStartPlan({ mode: "INCREMENTAL" })}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <RefreshCw
                  className={`h-4 w-4 shrink-0 ${isExecuting ? "animate-spin motion-reduce:animate-none" : ""}`}
                  aria-hidden="true"
                />
                <span>{isExecuting ? "กำลังซิงก์ Incremental..." : "เริ่ม Incremental Sync"}</span>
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
                  disabled={isExecuting || isBlockedByActiveLock}
                  onChange={(e) =>
                    setSelectedSubdistrict(e.target.value as SongSubdistrictInfo["code"])
                  }
                  className="mt-1 block w-full rounded-lg border border-input bg-card px-3 py-2 text-xs font-medium text-foreground disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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
                disabled={isExecuting || isBlockedByActiveLock}
                onClick={() =>
                  handleStartPlan({
                    mode: "SUBDISTRICT_REFRESH",
                    targetSubdistrictCode: selectedSubdistrict,
                  })
                }
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-input bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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
                disabled={isExecuting || isBlockedByActiveLock}
                onClick={() => setIsFullRefreshDialogOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-input bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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
          retryDisabled={isExecuting || isBlockedByActiveLock}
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
                                    disabled={isExecuting || isBlockedByActiveLock}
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
        onCancel={() => {
          setIsFullRefreshDialogOpen(false);
          fullRefreshTriggerRef.current?.focus();
        }}
        onConfirm={() => {
          setIsFullRefreshDialogOpen(false);
          handleStartPlan({ mode: "FULL_REFRESH" });
        }}
      />
    </div>
  );
}
