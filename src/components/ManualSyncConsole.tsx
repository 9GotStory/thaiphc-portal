import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Database,
  Layers,
  Lock,
  MapPin,
  OctagonAlert,
  PauseCircle,
  RefreshCw,
  ShieldCheck,
  UserMinus,
  Zap,
} from "lucide-react";
import { useState } from "react";
import type {
  OperatorSessionResponse,
  SyncRunStatus,
  SyncRunSummary,
} from "../../shared/contracts.ts";
import { PortalApiError, type PortalApiClient } from "../api/portal-api-client.ts";

interface ManualSyncConsoleProps {
  session: OperatorSessionResponse;
  apiClient: PortalApiClient;
}

interface SyncErrorNotice {
  code: string;
  message: string;
  isLockConflict: boolean;
  lockedRun?: SyncRunSummary;
}

function formatBangkokTimestamp(isoUtc: string | null): string {
  if (!isoUtc) {
    return "—";
  }
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return isoUtc;
  }
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

function formatDuration(startedAtUtc: string, finishedAtUtc: string | null): string {
  if (!finishedAtUtc) {
    return "กำลังทำงาน...";
  }
  const diffMs = Math.max(0, Date.parse(finishedAtUtc) - Date.parse(startedAtUtc));
  if (Number.isNaN(diffMs)) {
    return "—";
  }
  const totalSeconds = Math.round(diffMs / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds} วินาที`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes} นาที ${seconds} วินาที`;
}

function SyncStatusBadge({ status }: { status: SyncRunStatus }) {
  if (status === "COMPLETED") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-clean-border bg-clean-bg px-2 py-0.5 text-xs font-medium whitespace-nowrap text-clean-fg">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="font-mono">COMPLETED</span>
        <span>สำเร็จ</span>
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
      <span className="inline-flex items-center gap-1 rounded border border-warning-border bg-warning-bg px-2 py-0.5 text-xs font-medium whitespace-nowrap text-warning-fg">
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

export function ManualSyncConsole({ session, apiClient }: ManualSyncConsoleProps) {
  const queryClient = useQueryClient();
  const [isExecuting, setIsExecuting] = useState(false);
  const [phaseLabel, setPhaseLabel] = useState<string>("");
  const [liveRun, setLiveRun] = useState<SyncRunSummary | null>(null);
  const [lookupsRefreshed, setLookupsRefreshed] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<SyncErrorNotice | null>(null);

  const activeSyncQuery = useQuery({
    queryKey: ["sync-active"],
    queryFn: () => apiClient.getActiveSync(),
  });

  const syncRunsQuery = useQuery({
    queryKey: ["sync-runs"],
    queryFn: () => apiClient.getSyncRuns(),
  });

  const remoteActiveRun = activeSyncQuery.data?.activeRun ?? null;
  const remoteActiveIsStale = activeSyncQuery.data?.isStale ?? false;
  const isBlockedByActiveLock =
    !isExecuting &&
    remoteActiveRun !== null &&
    remoteActiveRun.status === "RUNNING" &&
    !remoteActiveIsStale;

  async function handleStartIncrementalSync() {
    setSyncError(null);
    setIsExecuting(true);
    setPhaseLabel("กำลังเตรียมแผนซิงก์และอัปเดต Profile Lookup 11 ชุด...");

    try {
      const plan = await apiClient.planSync({ mode: "INCREMENTAL" });
      setLiveRun(plan.run);
      setLookupsRefreshed(plan.lookupsRefreshed);
      await queryClient.invalidateQueries({ queryKey: ["sync-runs"] });

      let currentRun = plan.run;
      let done = plan.done;

      while (!done) {
        setPhaseLabel("กำลังดึงระเบียนข้อมูล อสม. (6 แท็บ) ทีละ 20 รายการ...");
        const step = await apiClient.stepSync(currentRun.runId);
        currentRun = step.run;
        done = step.done;
        setLiveRun(currentRun);
      }

      setPhaseLabel("ซิงก์ข้อมูลเสร็จสมบูรณ์");
    } catch (error) {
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
    } finally {
      setIsExecuting(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sync-runs"] }),
        queryClient.invalidateQueries({ queryKey: ["sync-active"] }),
      ]);
    }
  }

  const displayedLockRun = syncError?.lockedRun ?? (isBlockedByActiveLock ? remoteActiveRun : null);
  const progressRun = liveRun;
  const progressPercent = progressRun ? computeProgressPercent(progressRun) : 0;
  const runs = syncRunsQuery.data?.runs ?? [];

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

      {/* 2a. Active Sync Lock Banner */}
      {displayedLockRun || syncError?.isLockConflict ? (
        <section
          role="alert"
          className="rounded-xl border border-[#FDBA74] bg-[#FFF7ED] p-4 text-[#9A3412] shadow-[var(--shadow-card)]"
        >
          <div className="flex items-start gap-3">
            <PauseCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold">
                  กำลังมีรอบซิงก์ทำงานอยู่ — ระงับการเริ่มซิงก์ซ้อนชั่วคราว
                </h2>
                <span className="rounded border border-[#FDBA74] bg-white/80 px-2 py-0.5 font-mono text-xs font-semibold">
                  SYNC_ALREADY_RUNNING
                </span>
              </div>
              {displayedLockRun ? (
                <p className="text-xs leading-relaxed">
                  ผู้สั่งซิงก์:{" "}
                  <span className="font-mono font-semibold">{displayedLockRun.startedByEmail}</span>{" "}
                  · โหมด:{" "}
                  <span className="font-mono font-semibold">{displayedLockRun.syncMode}</span> ·
                  ความคืบหน้า:{" "}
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

      {/* 2b. Non-Lock Error Callout */}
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
                <span className="rounded border border-critical-border bg-white/80 px-2 py-0.5 font-mono text-xs font-semibold">
                  {syncError.code}
                </span>
              </div>
              <p className="text-xs leading-relaxed">{syncError.message}</p>
            </div>
          </div>
        </section>
      ) : null}

      {/* 2c. Active / Latest Session Run Live Progress Card */}
      {progressRun ? (
        <section
          aria-live="polite"
          className="rounded-xl border border-info-border bg-card p-5 shadow-[var(--shadow-card)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-primary/25 bg-primary-soft px-2 py-0.5 font-mono text-xs font-semibold text-primary-hover">
                {progressRun.syncMode}
              </span>
              <SyncStatusBadge status={progressRun.status} />
              <span className="font-mono text-xs text-muted-foreground">{progressRun.runId}</span>
            </div>
            <span className="text-xs text-muted-foreground">
              {phaseLabel}
              {lookupsRefreshed !== null ? ` · Profile Lookup ${lookupsRefreshed} ชุด` : ""}
            </span>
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

      {/* 3. Sync Mode Launcher (3-Column Grid) */}
      <section aria-labelledby="sync-launcher-heading" className="space-y-3">
        <h2 id="sync-launcher-heading" className="text-base font-semibold text-foreground">
          เลือกโหมดการซิงก์ข้อมูล (Sync Mode)
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Card 1: Incremental Sync (Active in Ticket 02) */}
          <div className="flex flex-col justify-between rounded-xl border-2 border-primary bg-card p-4 shadow-[var(--shadow-card)]">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Zap className="h-4 w-4 text-primary" aria-hidden="true" />
                  Incremental Sync
                </span>
                <span className="rounded-md border border-primary/25 bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary-hover">
                  เร็วที่สุด · แนะนำ
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                อัปเดต Profile Lookup 11 ชุด ดึงรายชื่อปกติทั้งหมด (2 หน้า) และซิงก์รายละเอียดเฉพาะคนใหม่ คนที่{" "}
                <code className="font-mono">updatedAt</code> เปลี่ยน และคนที่ยังไม่เคยดึงรายละเอียด
                (รอบแรกดึงครบอัตโนมัติ)
              </p>
            </div>

            <button
              type="button"
              disabled={isExecuting || isBlockedByActiveLock}
              onClick={() => void handleStartIncrementalSync()}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <RefreshCw
                className={`h-4 w-4 shrink-0 ${isExecuting ? "animate-spin motion-reduce:animate-none" : ""}`}
                aria-hidden="true"
              />
              <span>{isExecuting ? "กำลังซิงก์ Incremental..." : "เริ่ม Incremental Sync"}</span>
            </button>
          </div>

          {/* Card 2: Subdistrict Refresh (Enabled in Ticket 03) */}
          <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 opacity-75 shadow-[var(--shadow-card)]">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <MapPin className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Subdistrict Refresh
                </span>
                <span className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                  เร็วๆ นี้
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                บังคับดึงรายละเอียด 6 แท็บใหม่ทุกคนในตำบลที่เลือก (540601–540608) เหมาะหลัง รพ.สต.
                แจ้งแก้ไขแท็บย่อยครบแล้ว
              </p>
            </div>

            <button
              type="button"
              disabled
              className="mt-4 inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-border bg-muted px-4 py-2 text-sm font-medium text-muted-foreground"
            >
              <span>ซิงก์เฉพาะตำบลที่เลือก</span>
            </button>
          </div>

          {/* Card 3: Full Refresh (Enabled in Ticket 03) */}
          <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 opacity-75 shadow-[var(--shadow-card)]">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Layers className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Full Refresh
                </span>
                <span className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                  เร็วๆ นี้
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                บังคับดึงรายละเอียด 6 แท็บใหม่ครบทุกคนในอำเภอสอง (5406) พร้อมอัปเดต Profile Lookup ทั้ง 11 ชุด
              </p>
            </div>

            <button
              type="button"
              disabled
              className="mt-4 inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-border bg-muted px-4 py-2 text-sm font-medium text-muted-foreground"
            >
              <span>เริ่ม Full Refresh ทั้งอำเภอ</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4. Sync Run History Table */}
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
          <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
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
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-muted text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2.5">เวลาเริ่ม</th>
                  <th className="px-3 py-2.5">โหมด (Sync Mode)</th>
                  <th className="px-3 py-2.5">ผู้สั่งซิงก์</th>
                  <th className="px-3 py-2.5">สถานะ</th>
                  <th className="px-3 py-2.5 text-right">คิวทั้งหมด</th>
                  <th className="px-3 py-2.5 text-right">สำเร็จ</th>
                  <th className="px-3 py-2.5 text-right">ล้มเหลว</th>
                  <th className="px-3 py-2.5 text-right">ไม่พบในต้นทาง</th>
                  <th className="px-3 py-2.5 text-right">ระยะเวลา</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {runs.map((run) => (
                  <tr
                    key={run.runId}
                    className="transition-colors duration-150 hover:bg-muted/50 motion-reduce:transition-none"
                  >
                    <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap text-foreground tabular-nums">
                      {formatBangkokTimestamp(run.startedAtUtc)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap text-foreground">
                      {run.syncMode}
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
