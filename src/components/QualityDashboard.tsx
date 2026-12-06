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
import { formatBangkokTimestamp, formatNumber, formatPercent } from "../lib/formatters.ts";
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
            <span>{lastSync.syncMode}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
          <p className="px-2 text-sm text-muted-foreground">
            รอบที่จบอาจมีรายการล้มเหลวหรือซิงก์เฉพาะตำบล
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
            scopeLabels={describeExportFilterScope(filters, {
              healthServices: summaryQuery.data?.filterOptions.healthServices,
            })}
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
        className="rounded-xl border border-border bg-card p-6 shadow-[var(--shadow-card)]"
      >
        <div role="status" className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <RefreshCw
            className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span>กำลังโหลดภาพรวมคุณภาพข้อมูล อสม. จาก D1...</span>
        </div>
      </section>,
    );
  }

  if (summaryQuery.isError) {
    return withExportDialog(
      <section className="rounded-xl border border-critical-border bg-critical-bg p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div role="alert" className="flex items-start gap-2.5 text-critical-fg">
            <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <h1 className="text-base font-semibold">ไม่สามารถโหลดข้อมูลแดชบอร์ดคุณภาพได้</h1>
              <p className="mt-1 text-sm">{summaryQuery.error.message}</p>
            </div>
          </div>
          <button
            ref={exportReturnFocusRef}
            type="button"
            onClick={() => void summaryQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-critical-border bg-card px-3.5 py-2 text-sm font-medium text-critical-fg transition-colors duration-150 hover:bg-critical-bg motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>ลองใหม่อีกครั้ง</span>
          </button>
        </div>
      </section>,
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

  return withExportDialog(
    <div className="space-y-5">
      {/* 1. Context Strip & Quick Actions */}
      <section className="rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-card)] sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              ภาพรวมคุณภาพข้อมูล อสม. — อ.สอง (5406)
            </h1>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span>กรองตามตำบล</span>
                <select
                  aria-label="กรองตามตำบล"
                  value={activeSubdistrict ?? ""}
                  onChange={(e) =>
                    onChangeFilters({ ...filters, subdistrictCode: e.target.value || null })
                  }
                  className="rounded-md border border-input bg-card px-2.5 py-1.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <option value="">ทุกตำบล (8 ตำบล)</option>
                  {SONG_SUBDISTRICTS.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} {s.nameTh}
                    </option>
                  ))}
                </select>
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span>กรองตามหน่วยบริการ</span>
                <select
                  aria-label="กรองตามหน่วยบริการ"
                  value={activeHealthService ?? ""}
                  onChange={(e) =>
                    onChangeFilters({ ...filters, healthServiceCode: e.target.value || null })
                  }
                  className="max-w-[260px] rounded-md border border-input bg-card px-2.5 py-1.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted/80 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>ส่งออก Excel (รพ.สต. / สสอ.)</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Critical drill-down and supporting KPIs */}
      <section
        aria-label="ตัวชี้วัดคุณภาพข้อมูลระดับอำเภอ"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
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
          <span className="inline-flex min-h-11 w-fit max-w-full items-center gap-2 rounded-lg bg-critical-fg px-3 py-2 text-sm font-semibold text-white">
            ดูรายชื่อ Critical
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </span>
        </button>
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
          className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-3 text-left shadow-[var(--shadow-card)] transition-colors duration-150 enabled:hover:border-primary/40 enabled:hover:bg-primary-soft/30 disabled:cursor-wait sm:p-4 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-info-border bg-info-bg px-1.5 py-0.5 font-mono text-[11px] font-semibold text-info-fg">
              <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
              ACTIVE
            </span>
          </div>
          <div className="mt-3">
            <p className="text-xs font-medium text-muted-foreground">อสม. ในรายชื่อปกติทั้งหมด</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
              {formatNumber(kpis.activeTotal)}
            </p>
          </div>
        </button>

        {/* 2. CLEAN */}
        <button
          type="button"
          disabled={isScopeUpdating}
          onClick={() =>
            onDrillDown(buildScopedFilter({ severity: "CLEAN", presenceStatus: "ACTIVE" }))
          }
          className="flex min-w-0 flex-col justify-between rounded-xl border border-border border-l-4 border-l-clean-fg bg-card p-3 text-left shadow-[var(--shadow-card)] transition-colors duration-150 enabled:hover:bg-clean-bg/40 disabled:cursor-wait sm:p-4 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-clean-border bg-clean-bg px-1.5 py-0.5 font-mono text-[11px] font-semibold text-clean-fg">
              <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
              CLEAN
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-clean-fg">
              {formatPercent(kpis.cleanPercent)}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-xs font-medium text-muted-foreground">ข้อมูลสมบูรณ์ 100%</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-clean-fg">
              {formatNumber(kpis.cleanCount)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">ไม่พบข้อบกพร่องเปิดอยู่</p>
          </div>
        </button>

        {/* 4. WARNING-only */}
        <button
          type="button"
          disabled={isScopeUpdating}
          onClick={() =>
            onDrillDown(buildScopedFilter({ severity: "WARNING", presenceStatus: "ACTIVE" }))
          }
          className="flex min-w-0 flex-col justify-between rounded-xl border border-warning-border bg-warning-bg p-3 text-left shadow-[var(--shadow-card)] transition-colors duration-150 enabled:hover:bg-warning-bg/70 disabled:cursor-wait sm:p-4 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-warning-border bg-card px-1.5 py-0.5 font-mono text-[11px] font-semibold text-warning-fg">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              WARNING
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-warning-fg">
              {formatPercent(kpis.warningOnlyPercent)}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-xs font-medium text-warning-fg">มีข้อสังเกตข้ามแท็บหรือด้านการอบรม</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-warning-fg">
              {formatNumber(kpis.warningOnlyCount)}
            </p>
            <p className="mt-1 text-[11px] text-warning-fg">เฉพาะรายการระดับ Warning</p>
          </div>
        </button>

        {/* 5. MISSING_IN_SOURCE */}
        <button
          type="button"
          disabled={isScopeUpdating}
          onClick={() => onDrillDown(buildScopedFilter({ presenceStatus: "MISSING_IN_SOURCE" }))}
          className={`flex min-w-0 flex-col justify-between rounded-xl border p-3 text-left shadow-[var(--shadow-card)] transition-colors duration-150 disabled:cursor-wait sm:p-4 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
            kpis.missingInSourceCount > 0
              ? "border-missing-border bg-missing-bg enabled:hover:bg-missing-bg/75"
              : "border-border bg-card enabled:hover:bg-muted/50"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                kpis.missingInSourceCount > 0
                  ? "border-missing-border bg-card text-missing-fg"
                  : "border-border bg-muted text-muted-foreground"
              }`}
            >
              <UserMinus className="h-3 w-3 shrink-0" aria-hidden="true" />
              MISSING_IN_SOURCE
            </span>
          </div>
          <div className="mt-3">
            <p
              className={`text-xs font-medium ${
                kpis.missingInSourceCount > 0 ? "text-missing-fg" : "text-muted-foreground"
              }`}
            >
              ไม่พบในต้นทาง (รายชื่อปกติของ ThaiPHC)
            </p>
            <p
              className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                kpis.missingInSourceCount > 0 ? "text-missing-fg" : "text-foreground"
              }`}
            >
              {formatNumber(kpis.missingInSourceCount)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">คงระเบียนเดิมไว้ให้ตรวจสอบ</p>
          </div>
        </button>
      </section>

      <section className="rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-card)]">
        <LatestCompletedSync lastSync={summary.lastSync} onNavigateSync={onNavigateSync} />
      </section>

      {/* 3. Main Analytical Split */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <TopMissingFieldsChart
          items={summary.topMissingFields}
          activeTotal={kpis.activeTotal}
          isScopeUpdating={isScopeUpdating}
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
