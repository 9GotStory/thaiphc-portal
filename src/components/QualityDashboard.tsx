import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  FileSpreadsheet,
  FilterX,
  OctagonAlert,
  RefreshCw,
  UserMinus,
  Users,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import {
  SONG_SUBDISTRICTS,
  type QualityRuleCode,
  type VolunteerAuditDrilldownFilter,
  type VolunteerExportFilters,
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
  onNavigateSync: () => void;
  onDrillDown: (filter: VolunteerAuditDrilldownFilter) => void;
}

export function QualityDashboard({
  apiClient,
  onNavigateSync,
  onDrillDown,
}: QualityDashboardProps) {
  const [subdistrictCode, setSubdistrictCode] = useState<string>("");
  const [healthServiceCode, setHealthServiceCode] = useState<string>("");
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportTriggerEl, setExportTriggerEl] = useState<HTMLElement | null>(null);

  const activeSubdistrict = subdistrictCode || null;
  const activeHealthService = healthServiceCode || null;

  const handleCloseExportModal = useCallback(() => {
    setExportModalOpen(false);
  }, []);

  const dashboardExportFilters = useMemo<VolunteerExportFilters>(
    () => ({
      subdistrictCode: activeSubdistrict,
      healthServiceCode: activeHealthService,
    }),
    [activeSubdistrict, activeHealthService],
  );

  const summaryQuery = useQuery({
    queryKey: ["dashboard-summary", activeSubdistrict, activeHealthService],
    queryFn: () =>
      apiClient.getDashboardSummary({
        subdistrictCode: activeSubdistrict,
        healthServiceCode: activeHealthService,
      }),
    placeholderData: keepPreviousData,
  });

  if (summaryQuery.isPending) {
    return (
      <section className="rounded-xl border border-border bg-card p-6 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <RefreshCw
            className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span>กำลังโหลดภาพรวมคุณภาพข้อมูล อสม. จาก D1...</span>
        </div>
      </section>
    );
  }

  if (summaryQuery.isError) {
    return (
      <section className="rounded-xl border border-critical-border bg-critical-bg p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-2.5 text-critical-fg">
            <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <h1 className="text-base font-semibold">ไม่สามารถโหลดข้อมูลแดชบอร์ดคุณภาพได้</h1>
              <p className="mt-1 text-sm">{summaryQuery.error.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void summaryQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-critical-border bg-card px-3.5 py-2 text-sm font-medium text-critical-fg transition-colors duration-150 hover:bg-critical-bg motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>ลองใหม่อีกครั้ง</span>
          </button>
        </div>
      </section>
    );
  }

  const summary = summaryQuery.data;

  // Empty & First-Run State (0 synced volunteers in D1 before initial backfill)
  if (!summary.hasData) {
    return (
      <section className="rounded-xl border border-border bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
        <div className="max-w-2xl space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-info-border bg-info-bg px-2.5 py-0.5 font-mono text-xs font-medium text-info-fg">
            <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            INITIAL BACKFILL REQUIRED
          </span>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            ภาพรวมคุณภาพข้อมูล อสม. — อ.สอง (5406)
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            ยังไม่มีระเบียนข้อมูล อสม. (Volunteer Profile) ในฐานข้อมูล D1 — กรุณาเริ่มการซิงก์ข้อมูลจากระบบ ThaiPHC
            เพื่อดึงข้อมูลทั้ง 6 แท็บและประเมินเกณฑ์คุณภาพข้อมูล (Quality Rule) โดยอัตโนมัติ
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onNavigateSync}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>ไปหน้าซิงก์ข้อมูล (เริ่มต้นดึง 1,571 รายการ)</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  const { kpis } = summary;
  const lastSyncTimestamp = formatBangkokTimestamp(
    summary.lastSync?.finishedAtUtc ?? summary.lastSync?.startedAtUtc,
    { fallback: "ยังไม่มีประวัติซิงก์" },
  );

  function buildScopedFilter(extra: VolunteerAuditDrilldownFilter): VolunteerAuditDrilldownFilter {
    return {
      ...(activeSubdistrict ? { subdistrictCode: activeSubdistrict } : {}),
      ...(activeHealthService ? { healthServiceCode: activeHealthService } : {}),
      ...extra,
    };
  }

  function handleSelectRule(ruleCode: QualityRuleCode) {
    onDrillDown(buildScopedFilter({ ruleCode, presenceStatus: "ACTIVE" }));
  }

  function handleSelectSubdistrictRow(code: string) {
    onDrillDown({
      subdistrictCode: code,
      ...(activeHealthService ? { healthServiceCode: activeHealthService } : {}),
      presenceStatus: "ACTIVE",
    });
  }

  function handleSelectHealthServiceRow(code: string) {
    onDrillDown({
      ...(activeSubdistrict ? { subdistrictCode: activeSubdistrict } : {}),
      healthServiceCode: code,
      presenceStatus: "ACTIVE",
    });
  }

  const hasActiveFilter = activeSubdistrict !== null || activeHealthService !== null;

  return (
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
                  value={subdistrictCode}
                  onChange={(e) => setSubdistrictCode(e.target.value)}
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
                  value={healthServiceCode}
                  onChange={(e) => setHealthServiceCode(e.target.value)}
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
                  onClick={() => {
                    setSubdistrictCode("");
                    setHealthServiceCode("");
                  }}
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
              type="button"
              onClick={onNavigateSync}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted px-3 py-2 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted/70 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Clock className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>ซิงก์ล่าสุด:</span>
              <span className="font-mono tabular-nums">{lastSyncTimestamp}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                setExportTriggerEl(e.currentTarget);
                setExportModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>ส่งออก Excel (รพ.สต. / สสอ.)</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Primary KPI Row (5-Column Dense Grid) */}
      <section
        aria-label="ตัวชี้วัดคุณภาพข้อมูลระดับอำเภอ"
        className="grid grid-cols-2 gap-3 lg:grid-cols-5"
      >
        {/* 1. ACTIVE */}
        <button
          type="button"
          onClick={() => onDrillDown(buildScopedFilter({ presenceStatus: "ACTIVE" }))}
          className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 text-left shadow-[var(--shadow-card)] transition-colors duration-150 hover:border-primary/40 hover:bg-primary-soft/30 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-info-border bg-info-bg px-1.5 py-0.5 font-mono text-[11px] font-semibold text-info-fg">
              <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
              ACTIVE
            </span>
          </div>
          <div className="mt-3">
            <p className="text-xs font-medium text-muted-foreground">อสม. ปกติทั้งหมด</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
              {formatNumber(kpis.activeTotal)}
            </p>
            <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground tabular-nums">
              {lastSyncTimestamp}
            </p>
          </div>
        </button>

        {/* 2. CLEAN */}
        <button
          type="button"
          onClick={() =>
            onDrillDown(buildScopedFilter({ severity: "CLEAN", presenceStatus: "ACTIVE" }))
          }
          className="flex flex-col justify-between rounded-xl border border-border border-l-4 border-l-clean-fg bg-card p-4 text-left shadow-[var(--shadow-card)] transition-colors duration-150 hover:bg-clean-bg/40 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <div className="flex items-center justify-between gap-2">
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

        {/* 3. CRITICAL */}
        <button
          type="button"
          onClick={() =>
            onDrillDown(buildScopedFilter({ severity: "CRITICAL", presenceStatus: "ACTIVE" }))
          }
          className="flex flex-col justify-between rounded-xl border border-critical-border bg-critical-bg p-4 text-left shadow-[var(--shadow-card)] transition-colors duration-150 hover:bg-critical-bg/70 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-critical-border bg-card px-1.5 py-0.5 font-mono text-[11px] font-semibold text-critical-fg">
              <OctagonAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
              CRITICAL
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-critical-fg">
              {formatPercent(kpis.criticalPercent)}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-xs font-medium text-critical-fg">มีข้อบกพร่องสำคัญ</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-critical-fg">
              {formatNumber(kpis.criticalCount)}
            </p>
            <p className="mt-1 text-[11px] text-critical-fg">ต้องแจ้ง รพ.สต. แก้ไขด่วน</p>
          </div>
        </button>

        {/* 4. WARNING-only */}
        <button
          type="button"
          onClick={() =>
            onDrillDown(buildScopedFilter({ severity: "WARNING", presenceStatus: "ACTIVE" }))
          }
          className="flex flex-col justify-between rounded-xl border border-warning-border bg-warning-bg p-4 text-left shadow-[var(--shadow-card)] transition-colors duration-150 hover:bg-warning-bg/70 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-warning-border bg-card px-1.5 py-0.5 font-mono text-[11px] font-semibold text-warning-fg">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              WARNING
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-warning-fg">
              {formatPercent(kpis.warningOnlyPercent)}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-xs font-medium text-warning-fg">มีข้อสังเกตข้ามแท็บ (เท่านั้น)</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-warning-fg">
              {formatNumber(kpis.warningOnlyCount)}
            </p>
            <p className="mt-1 text-[11px] text-warning-fg">คู่สมรส / บุตร / ประวัติอบรม</p>
          </div>
        </button>

        {/* 5. MISSING_IN_SOURCE */}
        <button
          type="button"
          onClick={() => onDrillDown(buildScopedFilter({ presenceStatus: "MISSING_IN_SOURCE" }))}
          className={`col-span-2 flex flex-col justify-between rounded-xl border p-4 text-left shadow-[var(--shadow-card)] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:col-span-1 ${
            kpis.missingInSourceCount > 0
              ? "border-missing-border bg-missing-bg hover:bg-missing-bg/75"
              : "border-border bg-card hover:bg-muted/50"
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
              ไม่พบในต้นทาง (คงข้อมูลไว้)
            </p>
            <p
              className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                kpis.missingInSourceCount > 0 ? "text-missing-fg" : "text-foreground"
              }`}
            >
              {formatNumber(kpis.missingInSourceCount)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">ไม่มีการลบข้อมูลอัตโนมัติ</p>
          </div>
        </button>
      </section>

      {/* 3. Main Analytical Split */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <TopMissingFieldsChart
          items={summary.topMissingFields}
          activeTotal={kpis.activeTotal}
          onSelectRule={handleSelectRule}
        />
        <SubdistrictBreakdownTable
          subdistricts={summary.subdistricts}
          selectedSubdistrictCode={activeSubdistrict}
          onSelectSubdistrict={handleSelectSubdistrictRow}
        />
      </div>

      {/* 4. Health Service Breakdown Card (Full Width) */}
      <HealthServiceBreakdownTable
        healthServices={summary.healthServices}
        onSelectHealthService={handleSelectHealthServiceRow}
      />

      {exportModalOpen ? (
        <DualModeExportModal
          apiClient={apiClient}
          filters={dashboardExportFilters}
          estimatedCount={kpis.activeTotal + kpis.missingInSourceCount}
          isCountRefreshing={summaryQuery.isFetching}
          scopeLabels={describeExportFilterScope(dashboardExportFilters, {
            healthServices: summary.filterOptions.healthServices,
          })}
          returnFocusTo={exportTriggerEl}
          onClose={handleCloseExportModal}
        />
      ) : null}
    </div>
  );
}
