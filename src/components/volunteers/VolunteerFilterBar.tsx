import {
  FileSpreadsheet,
  FilterX,
  Search,
  StickyNote,
  UserMinus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  ALLOWANCE_STATUS_OPTIONS,
  QUALITY_RULE_CATALOG,
  SONG_SUBDISTRICTS,
  type AllowanceStatusCode,
  type DashboardFilterHealthServiceOption,
  type QualityRuleCode,
  type VolunteerSeverityFilter,
  type VolunteerVillageFilterOption,
} from "../../../shared/contracts.ts";
import { formatNumber } from "../../lib/formatters.ts";
import type { VolunteerFilterDraft } from "./volunteer-filter-draft.ts";

interface VolunteerFilterBarProps {
  draft: VolunteerFilterDraft;
  villages: readonly VolunteerVillageFilterOption[];
  healthServices: readonly DashboardFilterHealthServiceOption[];
  total: number;
  districtTotal: number;
  hasActiveFilters: boolean;
  isFetching: boolean;
  onPatchDraft: (patch: Partial<VolunteerFilterDraft>) => void;
  onChangeSubdistrict: (code: string) => void;
  onChangeSearchText: (value: string) => void;
  onClearFilters: () => void;
  onExportClick: (triggerElement: HTMLElement | null) => void;
}

const SELECT_CLASS =
  "w-full rounded-md border border-input bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground";

export function VolunteerFilterBar({
  draft,
  villages,
  healthServices,
  total,
  districtTotal,
  hasActiveFilters,
  isFetching,
  onPatchDraft,
  onChangeSubdistrict,
  onChangeSearchText,
  onClearFilters,
  onExportClick,
}: VolunteerFilterBarProps) {
  const scopedVillages = draft.subdistrictCode
    ? villages.filter((v) => v.subdistrictCode === draft.subdistrictCode)
    : [];
  const hasSelectedHealthServiceOption =
    draft.healthServiceCode === "" ||
    healthServices.some((hs) => hs.code === draft.healthServiceCode);

  return (
    <section
      aria-label="ตัวกรองและค้นหารายชื่อ อสม."
      className="space-y-3 rounded-xl border border-border bg-card p-3.5 shadow-[var(--shadow-card)] lg:sticky lg:top-[var(--header-height)] lg:z-20"
    >
      {/* Row 1: Search + Primary Selects */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
        {/* Free-text search */}
        <div className="sm:col-span-2 lg:col-span-3">
          <label
            htmlFor="volunteer-search-input"
            className="mb-1 block text-[11px] font-semibold text-muted-foreground"
          >
            ค้นหา (ชื่อ / เลขบัตร / รหัส อสม.)
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id="volunteer-search-input"
              type="text"
              value={draft.searchText}
              onChange={(e) => onChangeSearchText(e.target.value)}
              placeholder="ชื่อ-สกุล / เลขบัตร / รหัส อสม."
              className="w-full rounded-md border border-input bg-card py-1.5 pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />
            {draft.searchText.length > 0 ? (
              <button
                type="button"
                aria-label="ล้างคำค้นหา"
                onClick={() => onChangeSearchText("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Subdistrict */}
        <div className="lg:col-span-2">
          <label
            htmlFor="volunteer-subdistrict-select"
            className="mb-1 block text-[11px] font-semibold text-muted-foreground"
          >
            ตำบล
          </label>
          <select
            id="volunteer-subdistrict-select"
            value={draft.subdistrictCode}
            onChange={(e) => onChangeSubdistrict(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">ทุกตำบล (8 ตำบล)</option>
            {SONG_SUBDISTRICTS.map((s) => (
              <option key={s.code} value={s.code}>
                {s.code} {s.nameTh}
              </option>
            ))}
          </select>
        </div>

        {/* Village (scoped to selected subdistrict) */}
        <div className="lg:col-span-1">
          <label
            htmlFor="volunteer-village-select"
            className="mb-1 block text-[11px] font-semibold text-muted-foreground"
          >
            หมู่ที่
          </label>
          <select
            id="volunteer-village-select"
            value={draft.villageNo}
            disabled={!draft.subdistrictCode}
            onChange={(e) => onPatchDraft({ villageNo: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">{draft.subdistrictCode ? "ทุกหมู่" : "เลือกตำบลก่อน"}</option>
            {scopedVillages.map((v) => (
              <option key={`${v.subdistrictCode}:${v.villageNo}`} value={v.villageNo}>
                {v.villageNameTh ? `หมู่ ${v.villageNo} ${v.villageNameTh}` : `หมู่ ${v.villageNo}`}
              </option>
            ))}
          </select>
        </div>

        {/* Health Service */}
        <div className="lg:col-span-2">
          <label
            htmlFor="volunteer-health-service-select"
            className="mb-1 block text-[11px] font-semibold text-muted-foreground"
          >
            หน่วยบริการ
          </label>
          <select
            id="volunteer-health-service-select"
            value={draft.healthServiceCode}
            onChange={(e) => onPatchDraft({ healthServiceCode: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">ทุกหน่วยบริการ</option>
            {!hasSelectedHealthServiceOption ? (
              <option value={draft.healthServiceCode}>{draft.healthServiceCode}</option>
            ) : null}
            {healthServices.map((hs) => (
              <option key={hs.code} value={hs.code}>
                {hs.isUnassigned ? hs.nameTh : `${hs.code} ${hs.nameTh}`}
              </option>
            ))}
          </select>
        </div>

        {/* Severity */}
        <div className="lg:col-span-2">
          <label
            htmlFor="volunteer-severity-select"
            className="mb-1 block text-[11px] font-semibold text-muted-foreground"
          >
            ระดับปัญหา
          </label>
          <select
            id="volunteer-severity-select"
            value={draft.severity}
            onChange={(e) =>
              onPatchDraft({ severity: e.target.value as VolunteerSeverityFilter | "" })
            }
            className={SELECT_CLASS}
          >
            <option value="">ทั้งหมด</option>
            <option value="CRITICAL">CRITICAL (ข้อบกพร่องสำคัญ)</option>
            <option value="WARNING">WARNING (ข้อสังเกตเท่านั้น)</option>
            <option value="CLEAN">CLEAN (ข้อมูลสมบูรณ์ 100%)</option>
          </select>
        </div>

        {/* Quality Rule */}
        <div className="lg:col-span-2">
          <label
            htmlFor="volunteer-rule-select"
            className="mb-1 block text-[11px] font-semibold text-muted-foreground"
          >
            ฟิลด์ที่ขาด (Quality Rule)
          </label>
          <select
            id="volunteer-rule-select"
            value={draft.ruleCode}
            onChange={(e) => onPatchDraft({ ruleCode: e.target.value as QualityRuleCode | "" })}
            className={SELECT_CLASS}
          >
            <option value="">ทุกเกณฑ์ตรวจคุณภาพ</option>
            {QUALITY_RULE_CATALOG.map((rule) => (
              <option key={rule.ruleCode} value={rule.ruleCode}>
                [{rule.severity}] {rule.labelTh}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Row 2: Quick Filter Chips + Result Summary + Export CTA */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={draft.presenceStatus === "MISSING_IN_SOURCE"}
            onClick={() =>
              onPatchDraft({
                presenceStatus:
                  draft.presenceStatus === "MISSING_IN_SOURCE" ? "" : "MISSING_IN_SOURCE",
              })
            }
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
              draft.presenceStatus === "MISSING_IN_SOURCE"
                ? "border-missing-border bg-missing-bg text-missing-fg"
                : "border-input bg-card text-foreground hover:bg-muted"
            }`}
          >
            <UserMinus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>เฉพาะ MISSING_IN_SOURCE</span>
          </button>

          {draft.presenceStatus === "ACTIVE" ? (
            <button
              type="button"
              aria-pressed={true}
              onClick={() => onPatchDraft({ presenceStatus: "" })}
              className="inline-flex items-center gap-1.5 rounded-md border border-info-border bg-info-bg px-2.5 py-1 text-xs font-medium text-info-fg transition-colors duration-150 hover:bg-info-bg/80 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>เฉพาะ ACTIVE</span>
              <X className="h-3 w-3 shrink-0" aria-hidden="true" />
            </button>
          ) : null}

          <button
            type="button"
            aria-pressed={draft.hasNoteOnly}
            onClick={() => onPatchDraft({ hasNoteOnly: !draft.hasNoteOnly })}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
              draft.hasNoteOnly
                ? "border-primary/40 bg-primary-soft text-primary-hover"
                : "border-input bg-card text-foreground hover:bg-muted"
            }`}
          >
            <StickyNote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>เฉพาะมีบันทึกติดตาม</span>
          </button>

          <div
            role="group"
            aria-label="สถานะค่าป่วยการ"
            className="inline-flex flex-wrap items-center gap-1 rounded-md border border-border bg-muted/40 px-1.5 py-0.5"
          >
            <span className="inline-flex items-center gap-1 px-1 text-[11px] font-medium text-muted-foreground">
              <Wallet className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>ค่าป่วยการ:</span>
            </span>
            {ALLOWANCE_STATUS_OPTIONS.map((opt) => {
              const isSelected = draft.allowanceStatus === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() =>
                    onPatchDraft({
                      allowanceStatus: isSelected ? "" : (opt.code as AllowanceStatusCode),
                    })
                  }
                  className={`rounded px-2 py-0.5 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                    isSelected
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground hover:bg-card"
                  }`}
                >
                  {opt.labelTh}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            aria-live="polite"
            className="font-mono text-xs font-medium tabular-nums text-muted-foreground"
          >
            พบ {formatNumber(total)} จาก {formatNumber(districtTotal)} รายการ
            {isFetching ? " ..." : ""}
          </span>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted/80 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <FilterX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>ล้างตัวกรอง</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={(e) => onExportClick(e.currentTarget)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>ส่งออก Excel ({formatNumber(total)} รายการ)</span>
          </button>
        </div>
      </div>
    </section>
  );
}
