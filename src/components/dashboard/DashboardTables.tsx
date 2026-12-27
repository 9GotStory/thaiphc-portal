import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  CheckCircle2,
  ChevronRight,
  FilterX,
  Info,
  MapPin,
  OctagonAlert,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  isValidHealthServiceFilterCode,
  type DashboardHealthServiceMetric,
  type DashboardSubdistrictMetric,
  type DashboardTopMissingField,
  type QualityRuleCode,
} from "../../../shared/contracts.ts";
import { formatNumber, formatPercent } from "../../lib/formatters.ts";

interface SortableThProps<K extends string> {
  columnKey: K;
  label: string;
  activeKey: K;
  sortDir: "asc" | "desc";
  align?: "left" | "right";
  paddingClass?: string;
  onSort: (key: K) => void;
}

function SortableTh<K extends string>({
  columnKey,
  label,
  activeKey,
  sortDir,
  align = "left",
  paddingClass = "px-2 py-2",
  onSort,
}: SortableThProps<K>) {
  const isActive = activeKey === columnKey;
  const ariaSort: "ascending" | "descending" | "none" = !isActive
    ? "none"
    : sortDir === "asc"
      ? "ascending"
      : "descending";

  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={`${paddingClass} ${align === "right" ? "text-right" : "text-left"}`}
    >
      <button
        type="button"
        onClick={() => onSort(columnKey)}
        className={`inline-flex min-h-7 items-center gap-1 rounded py-1 transition-colors duration-150 hover:text-foreground motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
          align === "right" ? "justify-end" : ""
        } ${isActive ? "text-foreground" : ""}`}
      >
        <span>{label}</span>
        {isActive ? (
          sortDir === "asc" ? (
            <ArrowUp className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          ) : (
            <ArrowDown className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 shrink-0 opacity-50" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

function CompletionProgressCell({ cleanPercent }: { cleanPercent: number }) {
  const clamped = Math.max(0, Math.min(100, cleanPercent));
  const barColor = clamped >= 90 ? "bg-clean-fg" : clamped >= 60 ? "bg-primary" : "bg-critical-fg";

  return (
    <div className="flex items-center justify-end gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted sm:w-20" aria-hidden="true">
        <div
          className={`h-full rounded-full ${barColor} transition-[width] duration-150 motion-reduce:transition-none`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="w-12 text-right font-mono text-xs font-medium tabular-nums text-foreground">
        {formatPercent(cleanPercent)}
      </span>
    </div>
  );
}

interface TopMissingFieldsChartProps {
  items: readonly DashboardTopMissingField[];
  activeTotal: number;
  isScopeUpdating: boolean;
  hasActiveFilter?: boolean;
  onClearFilters?: () => void;
  onSelectRule: (ruleCode: QualityRuleCode) => void;
}

export function TopMissingFieldsChart({
  items,
  activeTotal,
  isScopeUpdating,
  hasActiveFilter = false,
  onClearFilters,
  onSelectRule,
}: TopMissingFieldsChartProps) {
  const maxAffected = items.reduce((max, item) => Math.max(max, item.affectedCount), 0);

  return (
    <section
      aria-label="ฟิลด์ข้อมูลไม่สมบูรณ์สูงสุด"
      className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)] xl:col-span-7"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            ฟิลด์ข้อมูลไม่สมบูรณ์สูงสุด (Top Missing / Malformed Fields)
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            เรียงลำดับจากมากไปน้อยตามจำนวน อสม. ที่พบข้อบกพร่อง — คลิกแถวเพื่อเจาะดูรายชื่อผู้ได้รับผลกระทบ
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          ฐานคำนวณ {formatNumber(activeTotal)} รายการ
        </span>
      </div>

      {items.length === 0 ? (
        activeTotal === 0 ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 px-4 py-4 text-sm text-foreground">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div>
                <p className="font-medium">ไม่พบ อสม. ปกติภายใต้ตัวกรองปัจจุบัน</p>
                <p className="text-xs text-muted-foreground">
                  ตำบลและหน่วยบริการที่เลือกอาจไม่มีรายชื่อตรงกัน กรุณาปรับหรือล้างตัวกรองเพื่อดูภาพรวม
                </p>
              </div>
            </div>
            {hasActiveFilter && onClearFilters ? (
              <button
                type="button"
                onClick={onClearFilters}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-input bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <FilterX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>ล้างตัวกรอง</span>
              </button>
            ) : null}
          </div>
        ) : (
          <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-clean-border bg-clean-bg px-4 py-4 text-sm text-clean-fg">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-medium">ไม่พบข้อบกพร่องที่เปิดอยู่ภายใต้ตัวกรองปัจจุบัน</p>
              <p className="text-xs">
                อสม. ปกติทั้งหมดในขอบเขตที่เลือกผ่านเกณฑ์คุณภาพข้อมูล (Quality Rule) แล้ว
              </p>
            </div>
          </div>
        )
      ) : (
        <div className="mt-4 space-y-2">
          {items.map((item) => {
            const relativeWidth =
              maxAffected > 0
                ? Math.max(4, Math.round((item.affectedCount / maxAffected) * 100))
                : 0;
            const isCritical = item.severity === "CRITICAL";

            return (
              <button
                key={item.ruleCode}
                type="button"
                disabled={isScopeUpdating}
                onClick={() => onSelectRule(item.ruleCode)}
                className="group block w-full rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors duration-150 enabled:hover:border-border enabled:hover:bg-muted/60 disabled:cursor-wait motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-xs font-semibold ${
                        isCritical
                          ? "border-critical-border bg-critical-bg text-critical-fg"
                          : "border-warning-border bg-warning-bg text-warning-fg"
                      }`}
                    >
                      {isCritical ? (
                        <OctagonAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                      )}
                      {item.severity}
                    </span>
                    <span className="truncate text-sm font-medium text-foreground">
                      {item.labelTh}
                    </span>
                  </span>

                  <span className="flex shrink-0 items-center gap-2 font-mono text-xs tabular-nums">
                    <span className="font-semibold text-foreground">
                      {formatNumber(item.affectedCount)}
                    </span>
                    <span className="w-12 text-right text-muted-foreground">
                      {formatPercent(item.affectedPercent)}
                    </span>
                    <ChevronRight
                      className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  </span>
                </span>

                <span
                  className="mt-1.5 block h-2 w-full overflow-hidden rounded-full bg-muted"
                  aria-hidden="true"
                >
                  <span
                    className={`block h-full rounded-full ${
                      isCritical ? "bg-critical-fg/80" : "bg-warning-fg/80"
                    } transition-[width] duration-150 motion-reduce:transition-none`}
                    style={{ width: `${relativeWidth}%` }}
                  />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

type SubdistrictSortKey =
  "code" | "activeTotal" | "cleanPercent" | "criticalCount" | "warningOnlyCount";

interface SubdistrictBreakdownTableProps {
  subdistricts: readonly DashboardSubdistrictMetric[];
  selectedSubdistrictCode: string | null;
  isScopeUpdating: boolean;
  onSelectSubdistrict: (code: string) => void;
}

export function SubdistrictBreakdownTable({
  subdistricts,
  selectedSubdistrictCode,
  isScopeUpdating,
  onSelectSubdistrict,
}: SubdistrictBreakdownTableProps) {
  const [sortKey, setSortKey] = useState<SubdistrictSortKey>("code");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  function handleSort(nextKey: SubdistrictSortKey) {
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === "code" ? "asc" : "desc");
    }
  }

  const sortedRows = useMemo(() => {
    const copy = [...subdistricts];
    copy.sort((a, b) => {
      const mul = sortDir === "asc" ? 1 : -1;
      if (sortKey === "code") {
        return a.subdistrictCode.localeCompare(b.subdistrictCode) * mul;
      }
      return (a[sortKey] - b[sortKey]) * mul;
    });
    return copy;
  }, [subdistricts, sortKey, sortDir]);

  return (
    <section
      aria-label="ความสมบูรณ์รายตำบล"
      className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)] xl:col-span-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">ความสมบูรณ์รายตำบล (8 ตำบล)</h2>
        </div>
        <span className="font-mono text-xs text-muted-foreground">540601–540608</span>
      </div>
      {selectedSubdistrictCode !== null ? (
        <p className="mt-2.5 text-xs text-muted-foreground">
          แสดงเฉพาะตำบลที่กรองไว้ — ล้างตัวกรองด้านบนเพื่อเลือกดูตำบลอื่น
        </p>
      ) : null}

      <div className="mt-3 overflow-x-auto">
        <table
          aria-label="ตารางความสมบูรณ์รายตำบล"
          className="w-full min-w-[440px] border-collapse text-left"
        >
          <thead>
            <tr className="border-b border-border bg-muted/70 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <SortableTh
                columnKey="code"
                label="ตำบล"
                activeKey={sortKey}
                sortDir={sortDir}
                paddingClass="px-2.5 py-2"
                onSort={handleSort}
              />
              <SortableTh
                columnKey="activeTotal"
                label="ทั้งหมด"
                activeKey={sortKey}
                sortDir={sortDir}
                align="right"
                onSort={handleSort}
              />
              <SortableTh
                columnKey="cleanPercent"
                label="สมบูรณ์ (%)"
                activeKey={sortKey}
                sortDir={sortDir}
                align="right"
                onSort={handleSort}
              />
              <SortableTh
                columnKey="criticalCount"
                label="Critical"
                activeKey={sortKey}
                sortDir={sortDir}
                align="right"
                onSort={handleSort}
              />
              <SortableTh
                columnKey="warningOnlyCount"
                label="Warning"
                activeKey={sortKey}
                sortDir={sortDir}
                align="right"
                onSort={handleSort}
              />
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-sm">
            {sortedRows.map((row) => {
              const isSelected = selectedSubdistrictCode === row.subdistrictCode;
              return (
                <tr
                  key={row.subdistrictCode}
                  className={`transition-colors duration-150 hover:bg-muted/50 motion-reduce:transition-none ${
                    isSelected ? "bg-primary-soft/60" : ""
                  }`}
                >
                  <td className="px-2.5 py-2">
                    <button
                      type="button"
                      disabled={
                        isScopeUpdating || (selectedSubdistrictCode !== null && !isSelected)
                      }
                      onClick={() => onSelectSubdistrict(row.subdistrictCode)}
                      className="group inline-flex min-h-8 items-center gap-1.5 rounded py-1 text-left font-medium text-foreground transition-colors duration-150 enabled:hover:text-primary disabled:text-muted-foreground motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {row.subdistrictCode}
                      </span>
                      <span className="leading-snug">{row.subdistrictNameTh}</span>
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-enabled:group-hover:translate-x-0.5 group-enabled:group-hover:text-primary group-disabled:opacity-30 motion-reduce:transition-none"
                        aria-hidden="true"
                      />
                    </button>
                  </td>
                  <td className="px-2 py-2 text-right font-mono text-xs tabular-nums text-foreground">
                    {formatNumber(row.activeTotal)}
                  </td>
                  <td className="px-2 py-2">
                    <CompletionProgressCell cleanPercent={row.cleanPercent} />
                  </td>
                  <td
                    className={`px-2 py-2 text-right font-mono text-xs tabular-nums ${
                      row.criticalCount > 0
                        ? "font-semibold text-critical-fg"
                        : "font-normal text-muted-foreground"
                    }`}
                  >
                    {formatNumber(row.criticalCount)}
                  </td>
                  <td
                    className={`px-2 py-2 text-right font-mono text-xs tabular-nums ${
                      row.warningOnlyCount > 0
                        ? "font-medium text-warning-fg"
                        : "font-normal text-muted-foreground"
                    }`}
                  >
                    {formatNumber(row.warningOnlyCount)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type HealthServiceSortKey =
  "healthServiceNameTh" | "activeTotal" | "cleanPercent" | "criticalCount" | "warningOnlyCount";

interface HealthServiceBreakdownTableProps {
  healthServices: readonly DashboardHealthServiceMetric[];
  isScopeUpdating: boolean;
  onSelectHealthService: (code: string) => void;
}

export function HealthServiceBreakdownTable({
  healthServices,
  isScopeUpdating,
  onSelectHealthService,
}: HealthServiceBreakdownTableProps) {
  const [sortKey, setSortKey] = useState<HealthServiceSortKey>("criticalCount");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  function handleSort(nextKey: HealthServiceSortKey) {
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === "healthServiceNameTh" ? "asc" : "desc");
    }
  }

  // Always keep Unassigned row pinned at the very top regardless of active sort column
  const sortedRows = useMemo(() => {
    const unassigned = healthServices.filter((h) => h.isUnassigned);
    const assigned = healthServices.filter((h) => !h.isUnassigned);
    assigned.sort((a, b) => {
      const mul = sortDir === "asc" ? 1 : -1;
      if (sortKey === "healthServiceNameTh") {
        return a.healthServiceNameTh.localeCompare(b.healthServiceNameTh, "th") * mul;
      }
      return (a[sortKey] - b[sortKey]) * mul;
    });
    return [...unassigned, ...assigned];
  }, [healthServices, sortKey, sortDir]);

  return (
    <section
      aria-label="ความสมบูรณ์รายหน่วยบริการ"
      className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-foreground">
              ความสมบูรณ์รายหน่วยบริการ (รพ.สต. / รพท.)
            </h2>
            <p className="text-xs text-muted-foreground">
              รายการ อสม. ที่ยังไม่ระบุหน่วยบริการจะถูกปักหมุดไว้บนสุดเสมอเพื่อป้องกันการตกหล่น
            </p>
          </div>
        </div>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {formatNumber(healthServices.length)} กลุ่มหน่วยบริการ
        </span>
      </div>

      {sortedRows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">ไม่พบข้อมูลหน่วยบริการภายใต้ตัวกรองปัจจุบัน</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table
            aria-label="ตารางความสมบูรณ์รายหน่วยบริการ"
            className="w-full min-w-[780px] border-collapse text-left"
          >
            <thead>
              <tr className="border-b border-border bg-muted/70 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <SortableTh
                  columnKey="healthServiceNameTh"
                  label="หน่วยบริการ"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  paddingClass="px-3 py-2"
                  onSort={handleSort}
                />
                <th scope="col" className="px-3 py-2">
                  ตำบลหลัก
                </th>
                <SortableTh
                  columnKey="activeTotal"
                  label="อสม. ทั้งหมด"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  align="right"
                  paddingClass="px-3 py-2"
                  onSort={handleSort}
                />
                <SortableTh
                  columnKey="cleanPercent"
                  label="สมบูรณ์ (%)"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  align="right"
                  paddingClass="px-3 py-2"
                  onSort={handleSort}
                />
                <SortableTh
                  columnKey="criticalCount"
                  label="Critical"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  align="right"
                  paddingClass="px-3 py-2"
                  onSort={handleSort}
                />
                <SortableTh
                  columnKey="warningOnlyCount"
                  label="Warning"
                  activeKey={sortKey}
                  sortDir={sortDir}
                  align="right"
                  paddingClass="px-3 py-2"
                  onSort={handleSort}
                />
                <th scope="col" className="px-3 py-2 text-right">
                  รายชื่อ อสม.
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              {sortedRows.map((row) => (
                <tr
                  key={row.healthServiceCode}
                  className={`transition-colors duration-150 motion-reduce:transition-none ${
                    row.isUnassigned
                      ? "bg-critical-bg/50 hover:bg-critical-bg/80"
                      : "hover:bg-muted/50"
                  }`}
                >
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {row.isUnassigned ? (
                        <OctagonAlert
                          className="h-3.5 w-3.5 shrink-0 text-critical-fg"
                          aria-hidden="true"
                        />
                      ) : (
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                          {row.healthServiceCode}
                        </span>
                      )}
                      <span
                        className={`leading-snug font-medium ${
                          row.isUnassigned ? "text-critical-fg" : "text-foreground"
                        }`}
                      >
                        {row.healthServiceNameTh}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-sm text-muted-foreground">
                    {row.primarySubdistrictNameTh ? (
                      <span>
                        <span className="mr-1 font-mono text-xs tabular-nums">
                          {row.primarySubdistrictCode}
                        </span>
                        {row.primarySubdistrictNameTh}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-foreground">
                    {formatNumber(row.activeTotal)}
                  </td>
                  <td className="px-3 py-2.5">
                    <CompletionProgressCell cleanPercent={row.cleanPercent} />
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono text-xs tabular-nums ${
                      row.criticalCount > 0
                        ? "font-semibold text-critical-fg"
                        : "font-normal text-muted-foreground"
                    }`}
                  >
                    {formatNumber(row.criticalCount)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono text-xs tabular-nums ${
                      row.warningOnlyCount > 0
                        ? "font-medium text-warning-fg"
                        : "font-normal text-muted-foreground"
                    }`}
                  >
                    {formatNumber(row.warningOnlyCount)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {isValidHealthServiceFilterCode(row.healthServiceCode) ? (
                      <button
                        type="button"
                        disabled={isScopeUpdating}
                        onClick={() => onSelectHealthService(row.healthServiceCode)}
                        aria-label={`ดูรายชื่อ ${row.healthServiceNameTh}`}
                        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-input bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors duration-150 enabled:hover:bg-muted disabled:cursor-wait motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        <span>ดูรายชื่อ</span>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    ) : (
                      <span className="text-xs leading-normal text-muted-foreground">
                        รหัสหน่วยบริการไม่ถูกต้อง
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
