import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FilterX,
  OctagonAlert,
  RefreshCw,
  UserMinus,
  Users,
} from "lucide-react";
import { type ReactNode, useCallback, useRef, useState } from "react";
import {
  SONG_SUBDISTRICTS,
  type DashboardLastSyncInfo,
  type DashboardSummaryResponse,
  type QualityRuleCode,
  type VolunteerAuditDrilldownFilter,
} from "../../shared/contracts.ts";
import type { PortalApiClient } from "../api/portal-api-client.ts";
import {
  formatBangkokTimestamp,
  formatNumber,
  formatPercent,
  formatSyncModeLabel,
} from "../lib/formatters.ts";
import { PortalErrorAlert } from "./PortalErrorAlert.tsx";
import {
  HealthServiceBreakdownTable,
  SubdistrictBreakdownTable,
  TopMissingFieldsChart,
} from "./dashboard/DashboardTables.tsx";
import { DualModeExportModal } from "./export/DualModeExportModal.tsx";
import { describeExportFilterScope } from "./export/export-scope.ts";

interface QualityDashboardProps {
  apiClient: PortalApiClient;
  filters: DashboardSummaryResponse["filters"];
  onChangeFilters: (filters: DashboardSummaryResponse["filters"]) => void;
  onNavigateSync: (run?: DashboardLastSyncInfo) => void;
  onDrillDown: (filter: VolunteerAuditDrilldownFilter) => void;
}

function LatestCompletedSync({
  lastSync,
  onNavigateSync,
  showStartSyncAction = false,
}: {
  lastSync: DashboardLastSyncInfo | null;
  onNavigateSync: QualityDashboardProps["onNavigateSync"];
  showStartSyncAction?: boolean;
}) {
  const finishedAt = lastSync?.status === "COMPLETED" ? lastSync.finishedAtUtc : null;

  return (
    <div className="space-y-2">
      {finishedAt && lastSync ? (
        <>
          <button
            type="button"
            onClick={() => onNavigateSync(lastSync)}
            className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-2 text-left text-sm font-semibold text-primary-hover hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>รอบซิงก์ที่จบล่าสุด</span>
            <time dateTime={finishedAt} className="font-mono tabular-nums">
              {formatBangkokTimestamp(finishedAt, { includeSeconds: true })}
            </time>
            <span>{formatSyncModeLabel(lastSync.syncMode)}</span>
            <span className="font-mono text-xs font-normal text-muted-foreground">
              ({lastSync.syncMode})
            </span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
          <p className="px-2 text-xs text-muted-foreground">
            กดเพื่อดูรายละเอียดขอบเขตและรายการล้มเหลวของรอบนี้ (รอบที่จบอาจมีรายการล้มเหลวหรือซิงก์เฉพาะตำบล)
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">ยังไม่มีรอบซิงก์ที่จบ</p>
      )}
      {showStartSyncAction || !finishedAt ? (
        <button
          type="button"
          onClick={() => onNavigateSync()}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          {showStartSyncAction ? "ไปหน้า Manual Sync เพื่อเริ่มซิงก์" : "ไปหน้า Manual Sync"}
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

export function QualityDashboard({
  apiClient,
  filters,
  onChangeFilters,
  onNavigateSync,
  onDrillDown,
}: QualityDashboardProps) {
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const exportReturnFocusRef = useRef<HTMLButtonElement>(null);
  const dashboardStatusRef = useRef<HTMLElement>(null);

  const { subdistrictCode: activeSubdistrict, healthServiceCode: activeHealthService } = filters;

  const handleCloseExportModal = useCallback(() => {
    setExportModalOpen(false);
    const target = exportReturnFocusRef.current ?? dashboardStatusRef.current;
    target?.focus();
  }, []);

  const summaryQuery = useQuery({
    queryKey: ["dashboard-summary", activeSubdistrict, activeHealthService],
    queryFn: () =>
      apiClient.getDashboardSummary({
        subdistrictCode: activeSubdistrict,
        healthServiceCode: activeHealthService,
      }),
    placeholderData: keepPreviousData,
  });

  const exportKpis = summaryQuery.isSuccess ? summaryQuery.data.kpis : null;

  function withExportDialog(content: ReactNode) {
    return (
      <>
        {content}
        {exportModalOpen ? (
          <DualModeExportModal
            apiClient={apiClient}
            filters={filters}
            estimatedCount={
              exportKpis ? exportKpis.activeTotal + exportKpis.missingInSourceCount : null
            }
            isCountRefreshing={
              summaryQuery.fetchStatus !== "idle" || summaryQuery.isPlaceholderData
            }
            onRetryCount={() => void summaryQuery.refetch()}
            scopeLabels={[
              ...describeExportFilterScope(filters, {
                healthServices: summaryQuery.data?.filterOptions.healthServices,
              }),
              ...(exportKpis && exportKpis.missingInSourceCount > 0
                ? [
                    `รวมปกติ ${formatNumber(exportKpis.activeTotal)} คน + ไม่พบในต้นทาง (Missing in Source) ${formatNumber(exportKpis.missingInSourceCount)} คน`,
                  ]
                : []),
            ]}
            returnFocusTo={null}
            onClose={handleCloseExportModal}
          />
        ) : null}
      </>
    );
  }

  if (summaryQuery.isPending) {
    return withExportDialog(
      <section
        ref={dashboardStatusRef}
        tabIndex={-1}
        aria-busy="true"
        className="space-y-5 focus-visible:outline-none"
      >
        <div className="rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-card)] sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              ภาพรวมคุณภาพข้อมูล อสม. — อ.สอง (5406)
            </h1>
            <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <RefreshCw
                className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>กำลังโหลดภาพรวมคุณภาพข้อมูล อสม.…</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden="true">
          <div className="col-span-full h-28 animate-pulse rounded-xl border border-border bg-card p-5 motion-reduce:animate-none">
            <div className="h-4 w-48 rounded bg-muted" />
            <div className="mt-3 h-8 w-32 rounded bg-muted" />
          </div>
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="h-28 animate-pulse rounded-xl border border-border bg-card p-4 motion-reduce:animate-none"
            >
              <div className="h-4 w-20 rounded bg-muted" />
              <div className="mt-4 h-7 w-16 rounded bg-muted" />
              <div className="mt-2 h-3 w-28 rounded bg-muted/70" />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12" aria-hidden="true">
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card p-5 xl:col-span-7 motion-reduce:animate-none">
            <div className="h-5 w-56 rounded bg-muted" />
            <div className="mt-4 space-y-3">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="h-8 w-full rounded bg-muted/70" />
              ))}
            </div>
          </div>
          <div className="h-64 animate-pulse rounded-xl border border-border bg-card p-5 xl:col-span-5 motion-reduce:animate-none">
            <div className="h-5 w-44 rounded bg-muted" />
            <div className="mt-4 space-y-3">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="h-8 w-full rounded bg-muted/70" />
              ))}
            </div>
          </div>
        </div>
      </section>,
    );
  }

  if (summaryQuery.isError) {
    return withExportDialog(
      <PortalErrorAlert
        variant="card"
        heading="ไม่สามารถโหลดข้อมูลแดชบอร์ดคุณภาพได้"
        headingAs="h1"
        error={summaryQuery.error}
        retryRef={exportReturnFocusRef}
        retryShowIcon
        onRetry={() => void summaryQuery.refetch()}
      />,
    );
  }

  const summary = summaryQuery.data;

  // Empty & First-Run State (0 synced volunteers in D1 before initial backfill)
  if (!summary.hasData) {
    return withExportDialog(
      <section
        ref={dashboardStatusRef}
        tabIndex={-1}
        className="rounded-xl border border-border bg-card p-6 shadow-[var(--shadow-card)] sm:p-8"
      >
        <div className="max-w-2xl space-y-3">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            ภาพรวมคุณภาพข้อมูล อสม. — อ.สอง (5406)
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            ยังไม่มีระเบียน อสม. ในพอร์ทัล เริ่มซิงก์เพื่อดึง Volunteer Profile จาก ThaiPHC และประเมินคุณภาพข้อมูล
          </p>
          <LatestCompletedSync
            lastSync={summary.lastSync}
            onNavigateSync={onNavigateSync}
            showStartSyncAction
          />
        </div>
      </section>,
    );
  }

  const { kpis, filters: confirmedFilters } = summary;
  const isScopeUpdating = summaryQuery.isPlaceholderData;
  const criticalScope = describeExportFilterScope(confirmedFilters, {
    healthServices: summary.filterOptions.healthServices,
  });

  function buildScopedFilter(extra: VolunteerAuditDrilldownFilter): VolunteerAuditDrilldownFilter {
    return {
      ...(confirmedFilters.subdistrictCode
        ? { subdistrictCode: confirmedFilters.subdistrictCode }
        : {}),
      ...(confirmedFilters.healthServiceCode
        ? { healthServiceCode: confirmedFilters.healthServiceCode }
        : {}),
      ...extra,
    };
  }

  function handleSelectRule(ruleCode: QualityRuleCode) {
    onDrillDown(buildScopedFilter({ ruleCode, presenceStatus: "ACTIVE" }));
  }

  function handleSelectSubdistrictRow(code: string) {
    onDrillDown(buildScopedFilter({ subdistrictCode: code, presenceStatus: "ACTIVE" }));
  }

  function handleSelectHealthServiceRow(code: string) {
    onDrillDown(buildScopedFilter({ healthServiceCode: code, presenceStatus: "ACTIVE" }));
  }

  const hasActiveFilter = activeSubdistrict !== null || activeHealthService !== null;

  function handleSubdistrictChange(nextSubdistrictCode: string | null) {
    onChangeFilters({
      subdistrictCode: nextSubdistrictCode,
      healthServiceCode: filters.healthServiceCode,
    });
  }

  function handleClearDashboardFilters() {
    onChangeFilters({ subdistrictCode: null, healthServiceCode: null });
  }

  return withExportDialog(
    <div className="space-y-5">
      {/* 1. Context Strip & Quick Actions */}
      <section className="rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-card)] sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              ภาพรวมคุณภาพข้อมูล อสม. — อ.สอง (5406)
            </h1>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end">
              <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground sm:flex-row sm:items-center sm:gap-1.5">
                <span className="shrink-0">กรองตามตำบล</span>
                <select
                  aria-label="กรองตามตำบล"
                  value={activeSubdistrict ?? ""}
                  onChange={(e) => handleSubdistrictChange(e.target.value || null)}
                  className="min-h-11 w-full rounded-md border border-input bg-card px-2.5 py-1.5 text-base font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:w-auto sm:text-sm"
                >
                  <option value="">ทุกตำบล (8 ตำบล)</option>
                  {SONG_SUBDISTRICTS.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} {s.nameTh}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground sm:flex-row sm:items-center sm:gap-1.5">
                <span className="shrink-0">กรองตามหน่วยบริการ</span>
                <select
                  aria-label="กรองตามหน่วยบริการ"
                  value={activeHealthService ?? ""}
                  onChange={(e) =>
                    onChangeFilters({ ...filters, healthServiceCode: e.target.value || null })
                  }
                  className="min-h-11 w-full rounded-md border border-input bg-card px-2.5 py-1.5 text-base font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:max-w-[260px] sm:text-sm"
                >
                  <option value="">ทุกหน่วยบริการ</option>
                  {summary.filterOptions.healthServices.map((hs) => (
                    <option key={hs.code} value={hs.code}>
                      {hs.isUnassigned ? hs.nameTh : `${hs.code} ${hs.nameTh}`}
                    </option>
                  ))}
                </select>
              </label>

              {hasActiveFilter ? (
                <button
                  type="button"
                  onClick={() =>
                    onChangeFilters({ subdistrictCode: null, healthServiceCode: null })
                  }
                  className="inline-flex min-h-11 w-fit items-center gap-1 rounded-md border border-border bg-muted px-3 py-1.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted/80 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <FilterX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>ล้างตัวกรอง</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              ref={exportReturnFocusRef}
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>ส่งออก Excel (รพ.สต. / สสอ.)</span>
            </button>
          </div>
        </div>

        {/* Data freshness strip integrated into the top Context Strip */}
        <div className="mt-3 border-t border-border pt-2.5">
          <LatestCompletedSync lastSync={summary.lastSync} onNavigateSync={onNavigateSync} />
        </div>
      </section>

      {/* 2. Critical drill-down and supporting KPIs */}
      <section
        aria-label="ตัวชี้วัดคุณภาพข้อมูลระดับอำเภอ"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        {kpis.criticalCount > 0 ? (
          <button
            type="button"
            disabled={isScopeUpdating}
            onClick={() =>
              onDrillDown(buildScopedFilter({ severity: "CRITICAL", presenceStatus: "ACTIVE" }))
            }
            className="col-span-full grid min-w-0 cursor-pointer gap-4 rounded-xl border border-critical-border bg-critical-bg p-4 text-left text-critical-fg shadow-[var(--shadow-card)] transition-colors duration-150 enabled:hover:border-critical-fg disabled:cursor-wait sm:grid-cols-[1fr_auto] sm:items-center sm:px-6 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <span className="flex min-w-0 flex-col items-start gap-2">
              <span className="inline-flex flex-wrap items-center gap-x-2 text-sm font-semibold">
                <OctagonAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                มีข้อบกพร่องสำคัญ <span className="font-mono text-xs">CRITICAL</span>
              </span>
              <span className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-mono text-4xl font-bold tabular-nums">
                  {formatNumber(kpis.criticalCount)}
                </span>{" "}
                <span className="text-sm font-medium">คน</span>
                <span className="font-mono text-xs tabular-nums">
                  {formatPercent(kpis.criticalPercent)}
                </span>
              </span>
              <span className="text-sm break-words">{criticalScope.join(" · ")}</span>
            </span>
            <span className="inline-flex min-h-11 w-fit max-w-full items-center gap-2 rounded-lg bg-critical-fg px-3 py-2 text-sm font-semibold text-destructive-foreground">
              ดูรายชื่อ Critical
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </span>
          </button>
        ) : kpis.activeTotal > 0 ? (
          <div className="col-span-full flex flex-wrap items-center justify-between gap-4 rounded-xl border border-clean-border bg-clean-bg p-4 text-clean-fg shadow-[var(--shadow-card)] sm:px-6">
            <div className="min-w-0 space-y-1.5">
              <p className="inline-flex flex-wrap items-center gap-x-2 text-sm font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                ไม่พบข้อบกพร่องสำคัญ <span className="font-mono text-xs">CRITICAL (0 คน)</span>
              </p>
              <p className="text-sm">
                อสม. ปกติทั้งหมดในขอบเขตนี้ไม่มีข้อบกพร่องระดับ Critical ที่กระทบสิทธิค่าป่วยการ
              </p>
              <p className="text-xs break-words opacity-90">{criticalScope.join(" · ")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {kpis.warningOnlyCount > 0 ? (
                <button
                  type="button"
                  disabled={isScopeUpdating}
                  onClick={() =>
                    onDrillDown(
                      buildScopedFilter({ severity: "WARNING", presenceStatus: "ACTIVE" }),
                    )
                  }
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-clean-border bg-card px-3.5 py-2 text-sm font-semibold text-clean-fg transition-colors duration-150 enabled:hover:bg-muted disabled:cursor-wait motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <span>ตรวจรายการ Warning ({formatNumber(kpis.warningOnlyCount)})</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isScopeUpdating}
                  onClick={() => onDrillDown(buildScopedFilter({ presenceStatus: "ACTIVE" }))}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-clean-border bg-card px-3.5 py-2 text-sm font-semibold text-clean-fg transition-colors duration-150 enabled:hover:bg-muted disabled:cursor-wait motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <span>ดูรายชื่อ อสม. ทั้งหมด</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        ) : hasActiveFilter ? (
          <div className="col-span-full flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-muted/50 p-4 text-foreground shadow-[var(--shadow-card)] sm:px-6">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold text-foreground">ไม่พบ อสม. ปกติภายใต้ตัวกรองปัจจุบัน</p>
              <p className="text-xs text-muted-foreground break-words">
                {criticalScope.join(" · ")} — ล้างตัวกรองเพื่อกลับไปดูภาพรวมทั้งอำเภอสอง
              </p>
            </div>
            <button
              type="button"
              disabled={isScopeUpdating}
              onClick={() => onChangeFilters({ subdistrictCode: null, healthServiceCode: null })}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-input bg-card px-3.5 py-2 text-sm font-medium text-foreground transition-colors duration-150 enabled:hover:bg-muted disabled:cursor-wait motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <FilterX className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>แสดงทั้งอำเภอสอง</span>
            </button>
          </div>
        ) : null}
        {isScopeUpdating ? (
          <p role="status" className="col-span-full text-sm text-muted-foreground">
            กำลังอัปเดตจำนวนและขอบเขตแดชบอร์ด
          </p>
        ) : null}
        {/* 1. ACTIVE */}
        <button
          type="button"
          disabled={isScopeUpdating}
          onClick={() => onDrillDown(buildScopedFilter({ presenceStatus: "ACTIVE" }))}
          className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-3.5 text-left shadow-[var(--shadow-card)] transition-colors duration-150 enabled:hover:border-primary/40 enabled:hover:bg-muted/30 disabled:cursor-wait sm:p-4 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-info-border bg-info-bg px-1.5 py-0.5 font-mono text-xs font-semibold text-info-fg">
              <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
              ACTIVE
            </span>
          </span>
          <span className="mt-3 block">
            <span className="block text-xs font-medium text-muted-foreground">
              อสม. ในรายชื่อปกติทั้งหมด
            </span>
            <span className="mt-1 block font-mono text-2xl font-bold tabular-nums text-foreground">
              {formatNumber(kpis.activeTotal)}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">
              ไม่รวมไม่พบในต้นทางและพ้นสภาพ
            </span>
          </span>
        </button>

        {/* 2. CLEAN */}
        <button
          type="button"
          disabled={isScopeUpdating}
          onClick={() =>
            onDrillDown(buildScopedFilter({ severity: "CLEAN", presenceStatus: "ACTIVE" }))
          }
          className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-3.5 text-left shadow-[var(--shadow-card)] transition-colors duration-150 enabled:hover:border-clean-border enabled:hover:bg-clean-bg/30 disabled:cursor-wait sm:p-4 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-clean-border bg-clean-bg px-1.5 py-0.5 font-mono text-xs font-semibold text-clean-fg">
              <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
              CLEAN
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-clean-fg">
              {formatPercent(kpis.cleanPercent)}
            </span>
          </span>
          <span className="mt-3 block">
            <span className="block text-xs font-medium text-muted-foreground">ข้อมูลสมบูรณ์ 100%</span>
            <span className="mt-1 block font-mono text-2xl font-bold tabular-nums text-clean-fg">
              {formatNumber(kpis.cleanCount)}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">ไม่พบข้อบกพร่องเปิดอยู่</span>
          </span>
        </button>

        {/* 4. WARNING-only */}
        <button
          type="button"
          disabled={isScopeUpdating}
          onClick={() =>
            onDrillDown(buildScopedFilter({ severity: "WARNING", presenceStatus: "ACTIVE" }))
          }
          className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-3.5 text-left shadow-[var(--shadow-card)] transition-colors duration-150 enabled:hover:border-warning-border enabled:hover:bg-warning-bg/40 disabled:cursor-wait sm:p-4 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-warning-border bg-warning-bg px-1.5 py-0.5 font-mono text-xs font-semibold text-warning-fg">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              WARNING
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-warning-fg">
              {formatPercent(kpis.warningOnlyPercent)}
            </span>
          </span>
          <span className="mt-3 block">
            <span className="block text-xs font-medium text-muted-foreground">
              มีข้อสังเกตข้ามแท็บหรือด้านการอบรม
            </span>
            <span className="mt-1 block font-mono text-2xl font-bold tabular-nums text-warning-fg">
              {formatNumber(kpis.warningOnlyCount)}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">
              เฉพาะรายการระดับ Warning
            </span>
          </span>
        </button>

        {/* 5. MISSING_IN_SOURCE */}
        <button
          type="button"
          disabled={isScopeUpdating}
          onClick={() => onDrillDown(buildScopedFilter({ presenceStatus: "MISSING_IN_SOURCE" }))}
          className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-3.5 text-left shadow-[var(--shadow-card)] transition-colors duration-150 enabled:hover:border-missing-border enabled:hover:bg-missing-bg/40 disabled:cursor-wait sm:p-4 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex max-w-full items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-xs font-semibold wrap-anywhere ${
                kpis.missingInSourceCount > 0
                  ? "border-missing-border bg-missing-bg text-missing-fg"
                  : "border-border bg-muted text-muted-foreground"
              }`}
            >
              <UserMinus className="h-3 w-3 shrink-0" aria-hidden="true" />
              MISSING_IN_SOURCE
            </span>
          </span>
          <span className="mt-3 block">
            <span className="block text-xs font-medium text-muted-foreground">
              ไม่พบในต้นทาง ต้องตรวจสอบ
            </span>
            <span
              className={`mt-1 block font-mono text-2xl font-bold tabular-nums ${
                kpis.missingInSourceCount > 0 ? "text-missing-fg" : "text-muted-foreground"
              }`}
            >
              {formatNumber(kpis.missingInSourceCount)}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">
              ไม่รวมคนที่ ThaiPHC แจ้งว่าพ้นสภาพ
            </span>
          </span>
        </button>
      </section>

      {/* 3. Main Analytical Split */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <TopMissingFieldsChart
          items={summary.topMissingFields}
          activeTotal={kpis.activeTotal}
          isScopeUpdating={isScopeUpdating}
          hasActiveFilter={hasActiveFilter}
          onClearFilters={handleClearDashboardFilters}
          onSelectRule={handleSelectRule}
        />
        <SubdistrictBreakdownTable
          subdistricts={summary.subdistricts}
          selectedSubdistrictCode={confirmedFilters.subdistrictCode}
          isScopeUpdating={isScopeUpdating}
          onSelectSubdistrict={handleSelectSubdistrictRow}
        />
      </div>

      {/* 4. Health Service Breakdown Card (Full Width) */}
      <HealthServiceBreakdownTable
        healthServices={summary.healthServices}
        isScopeUpdating={isScopeUpdating}
        onSelectHealthService={handleSelectHealthServiceRow}
      />
    </div>,
  );
}
