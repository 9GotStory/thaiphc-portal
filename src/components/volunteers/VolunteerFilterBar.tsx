import { ChevronDown, FileSpreadsheet, Search, SlidersHorizontal, X } from "lucide-react";
import { useRef } from "react";
import {
  ALLOWANCE_STATUS_OPTIONS,
  getQualityRuleDefinition,
  getSongSubdistrictLabel,
  QUALITY_RULE_CATALOG,
  SONG_SUBDISTRICTS,
  UNASSIGNED_HEALTH_SERVICE_CODE,
  UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
  type AllowanceStatusCode,
  type DashboardFilterHealthServiceOption,
  type PresenceStatus,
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
  isUpdating: boolean;
  hasCurrentCount: boolean;
  onPatchDraft: (patch: Partial<VolunteerFilterDraft>) => void;
  onChangeSubdistrict: (code: string) => void;
  onChangeSearchText: (value: string) => void;
  onClearFilters: () => void;
  onExportClick: (triggerElement: HTMLElement | null) => void;
}

const FOCUS_CLASS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

const SELECT_CLASS =
  "w-full min-h-11 rounded-lg border border-input bg-card px-2.5 py-1.5 text-base text-foreground sm:text-sm disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground " +
  FOCUS_CLASS;

const LABEL_CLASS = "grid min-w-0 gap-1 text-sm font-medium text-foreground";
const PRESENCE_LABELS = {
  ACTIVE: "พบในต้นทาง",
  MISSING_IN_SOURCE: "ไม่พบในต้นทาง",
  RETIRED: "พ้นสภาพ",
} satisfies Record<PresenceStatus, string>;

export function VolunteerFilterBar({
  draft,
  villages,
  healthServices,
  total,
  districtTotal,
  isUpdating,
  hasCurrentCount,
  onPatchDraft,
  onChangeSubdistrict,
  onChangeSearchText,
  onClearFilters,
  onExportClick,
}: VolunteerFilterBarProps) {
  const searchInput = useRef<HTMLInputElement>(null);
  const additionalFilters = useRef<HTMLElement>(null);
  const scopedVillages = villages.filter(
    (village) => village.subdistrictCode === draft.subdistrictCode,
  );
  const selectedVillage = scopedVillages.find((village) => village.villageNo === draft.villageNo);
  const selectedService = healthServices.find(
    (service) => service.code === draft.healthServiceCode,
  );
  const serviceLabel =
    draft.healthServiceCode === UNASSIGNED_HEALTH_SERVICE_CODE
      ? UNASSIGNED_HEALTH_SERVICE_LABEL_TH
      : (selectedService?.nameTh ?? draft.healthServiceCode);

  const activeFilters = [
    {
      value: draft.subdistrictCode,
      label: `ตำบล: ${getSongSubdistrictLabel(draft.subdistrictCode) ?? draft.subdistrictCode}`,
      remove: () => onChangeSubdistrict(""),
    },
    {
      value: draft.healthServiceCode,
      label: `หน่วยบริการ: ${serviceLabel}`,
      remove: () => onPatchDraft({ healthServiceCode: "" }),
    },
    {
      value: draft.severity,
      label: `ระดับปัญหา: ${draft.severity}`,
      remove: () => onPatchDraft({ severity: "" }),
    },
    {
      value: draft.villageNo,
      label: `หมู่ที่: ${draft.villageNo} ${selectedVillage?.villageNameTh ?? ""}`.trim(),
      remove: () => onPatchDraft({ villageNo: "" }),
    },
    {
      value: draft.ruleCode,
      label: draft.ruleCode ? `เกณฑ์: ${getQualityRuleDefinition(draft.ruleCode).labelTh}` : "",
      remove: () => onPatchDraft({ ruleCode: "" }),
    },
    {
      value: draft.presenceStatus,
      label: draft.presenceStatus ? `สถานะ: ${PRESENCE_LABELS[draft.presenceStatus]}` : "",
      remove: () => onPatchDraft({ presenceStatus: "" }),
    },
    {
      value: draft.allowanceStatus,
      label: `ค่าป่วยการ: ${ALLOWANCE_STATUS_OPTIONS.find(({ code }) => code === draft.allowanceStatus)?.labelTh ?? draft.allowanceStatus}`,
      remove: () => onPatchDraft({ allowanceStatus: "" }),
    },
    {
      value: draft.hasNote !== null,
      label: draft.hasNote ? "เฉพาะมีบันทึกติดตาม" : "เฉพาะยังไม่มีบันทึกติดตาม",
      remove: () => onPatchDraft({ hasNote: null }),
    },
  ].filter(({ value }) => value);
  const hasSearch = draft.searchText.trim().length > 0;

  return (
    <section
      aria-label="ตัวกรองและค้นหารายชื่อ อสม."
      className="space-y-3 rounded-xl border border-border bg-card p-3 shadow-[var(--shadow-card)] sm:p-4"
    >
      <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
        <div className="col-span-full min-w-0 lg:col-span-1">
          <label htmlFor="volunteer-search-input" className="mb-1 block text-sm font-medium">
            ค้นหา อสม.
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              ref={searchInput}
              id="volunteer-search-input"
              type="text"
              value={draft.searchText}
              onChange={(event) => onChangeSearchText(event.target.value)}
              aria-describedby="volunteer-search-hint"
              placeholder="ชื่อ-สกุล / เลขบัตร / รหัส อสม."
              autoComplete="off"
              className={`${SELECT_CLASS} pl-9 pr-11 placeholder:text-muted-foreground`}
            />
            {draft.searchText.length > 0 ? (
              <button
                type="button"
                aria-label="ล้างคำค้นหา"
                onClick={() => {
                  onChangeSearchText("");
                  searchInput.current?.focus();
                }}
                className={`absolute inset-y-0 right-0.5 grid w-10 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground ${FOCUS_CLASS}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <p
            id="volunteer-search-hint"
            className="mt-1 text-xs leading-normal text-muted-foreground"
          >
            เลขบัตรประชาชนต้องพิมพ์ครบ 13 หลัก
          </p>
        </div>

        <div className={LABEL_CLASS}>
          <label htmlFor="volunteer-subdistrict-select">ตำบล</label>
          <select
            id="volunteer-subdistrict-select"
            value={draft.subdistrictCode}
            onChange={(event) => onChangeSubdistrict(event.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">ทุกตำบล</option>
            {SONG_SUBDISTRICTS.map(({ code, nameTh }) => (
              <option key={code} value={code}>
                {nameTh}
              </option>
            ))}
          </select>
        </div>

        <div className={LABEL_CLASS}>
          <label htmlFor="volunteer-health-service-select">หน่วยบริการ</label>
          <select
            id="volunteer-health-service-select"
            value={draft.healthServiceCode}
            onChange={(event) => onPatchDraft({ healthServiceCode: event.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">ทุกหน่วยบริการ</option>
            {draft.healthServiceCode && !selectedService ? (
              <option value={draft.healthServiceCode}>{serviceLabel}</option>
            ) : null}
            {healthServices.map((service) => (
              <option key={service.code} value={service.code}>
                {service.isUnassigned ? service.nameTh : `${service.code} ${service.nameTh}`}
              </option>
            ))}
          </select>
        </div>

        <div className={`${LABEL_CLASS} col-span-full sm:col-span-1`}>
          <label htmlFor="volunteer-severity-select">ระดับปัญหา</label>
          <select
            id="volunteer-severity-select"
            value={draft.severity}
            onChange={(event) =>
              onPatchDraft({ severity: event.target.value as VolunteerSeverityFilter | "" })
            }
            className={SELECT_CLASS}
          >
            <option value="">ทุกระดับ</option>
            <option value="CRITICAL">Critical · ข้อบกพร่องสำคัญ</option>
            <option value="WARNING">Warning · ข้อสังเกตเท่านั้น</option>
            <option value="CLEAN">Clean · ข้อมูลสมบูรณ์</option>
          </select>
        </div>
      </div>

      <details className="group rounded-lg border border-border bg-muted/40">
        <summary
          ref={additionalFilters}
          className={`flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-3 text-sm font-medium text-foreground hover:bg-muted [&::-webkit-details-marker]:hidden ${FOCUS_CLASS}`}
        >
          <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
          ตัวกรองเพิ่มเติม
          <ChevronDown className="ml-auto h-4 w-4 group-open:rotate-180" aria-hidden="true" />
        </summary>

        <div className="grid gap-3 border-t border-border p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className={LABEL_CLASS}>
            <label htmlFor="volunteer-village-select">หมู่ที่</label>
            <select
              id="volunteer-village-select"
              value={draft.villageNo}
              disabled={!draft.subdistrictCode}
              onChange={(event) => onPatchDraft({ villageNo: event.target.value })}
              className={SELECT_CLASS}
            >
              <option value="">{draft.subdistrictCode ? "ทุกหมู่" : "เลือกตำบลก่อน"}</option>
              {scopedVillages.map((village) => (
                <option key={village.villageNo} value={village.villageNo}>
                  {`หมู่ ${village.villageNo} ${village.villageNameTh ?? ""}`.trim()}
                </option>
              ))}
            </select>
          </div>

          <div className={LABEL_CLASS}>
            <label htmlFor="volunteer-rule-select">เกณฑ์ตรวจคุณภาพ (Quality Rule)</label>
            <select
              id="volunteer-rule-select"
              value={draft.ruleCode}
              onChange={(event) =>
                onPatchDraft({ ruleCode: event.target.value as QualityRuleCode | "" })
              }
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

          <div className={LABEL_CLASS}>
            <label htmlFor="volunteer-presence-select">สถานะในต้นทาง</label>
            <select
              id="volunteer-presence-select"
              value={draft.presenceStatus}
              onChange={(event) =>
                onPatchDraft({ presenceStatus: event.target.value as PresenceStatus | "" })
              }
              className={SELECT_CLASS}
            >
              <option value="">ทั้งหมด (ไม่รวมพ้นสภาพ)</option>
              <option value="ACTIVE">{PRESENCE_LABELS.ACTIVE}</option>
              <option value="MISSING_IN_SOURCE">
                {PRESENCE_LABELS.MISSING_IN_SOURCE} (Missing in Source)
              </option>
              <option value="RETIRED">{PRESENCE_LABELS.RETIRED}</option>
            </select>
          </div>

          <div className={LABEL_CLASS}>
            <label htmlFor="volunteer-allowance-select">สิทธิ์ค่าป่วยการ</label>
            <select
              id="volunteer-allowance-select"
              value={draft.allowanceStatus}
              onChange={(event) =>
                onPatchDraft({ allowanceStatus: event.target.value as AllowanceStatusCode | "" })
              }
              className={SELECT_CLASS}
            >
              <option value="">ทุกสถานะ</option>
              {ALLOWANCE_STATUS_OPTIONS.map(({ code, labelTh }) => (
                <option key={code} value={code}>
                  {labelTh}
                </option>
              ))}
            </select>
          </div>

          <div className={LABEL_CLASS}>
            <label htmlFor="volunteer-note-filter">การมีบันทึกติดตาม</label>
            <select
              id="volunteer-note-filter"
              value={draft.hasNote === null ? "" : String(draft.hasNote)}
              onChange={(event) => {
                const value = event.target.value;
                onPatchDraft({ hasNote: value === "" ? null : value === "true" });
              }}
              className={SELECT_CLASS}
            >
              <option value="">ทั้งหมด</option>
              <option value="true">เฉพาะมีบันทึกติดตาม</option>
              <option value="false">เฉพาะยังไม่มีบันทึกติดตาม</option>
            </select>
          </div>
        </div>
      </details>

      {activeFilters.length > 0 || hasSearch ? (
        <div role="group" aria-label="ตัวกรองที่ใช้" className="flex flex-wrap items-center gap-2">
          {activeFilters.map(({ label, remove }) => (
            <button
              key={label}
              type="button"
              aria-label={`นำตัวกรอง ${label} ออก`}
              onClick={() => {
                remove();
                additionalFilters.current?.focus();
              }}
              className={`inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-primary/25 bg-primary-soft px-3 py-1 text-left text-xs font-medium text-primary-hover hover:border-primary ${FOCUS_CLASS}`}
            >
              <span className="wrap-anywhere">{label}</span>
              <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              onClearFilters();
              additionalFilters.current?.focus();
            }}
            className={`min-h-11 rounded-md px-2 text-sm font-medium text-primary-hover underline underline-offset-3 hover:bg-muted ${FOCUS_CLASS}`}
          >
            ล้างตัวกรอง
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p role="status" className="text-sm font-medium tabular-nums text-muted-foreground">
          {isUpdating
            ? "กำลังอัปเดตรายชื่อ…"
            : hasCurrentCount
              ? draft.presenceStatus === "RETIRED"
                ? `พบ ${formatNumber(total)} รายการ`
                : `พบ ${formatNumber(total)} จาก ${formatNumber(districtTotal)} รายการ`
              : ""}
        </p>
        <button
          type="button"
          onClick={(event) => onExportClick(event.currentTarget)}
          className={`ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-primary/25 bg-primary-soft px-3 py-1.5 text-sm font-medium text-primary-hover hover:border-primary ${FOCUS_CLASS}`}
        >
          <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
          ส่งออก Excel{isUpdating || !hasCurrentCount ? "" : ` (${formatNumber(total)} รายการ)`}
        </button>
      </div>
    </section>
  );
}
