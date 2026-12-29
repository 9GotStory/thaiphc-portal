import {
  AlertTriangle,
  CheckCircle2,
  CircleMinus,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  OctagonAlert,
  LockKeyhole,
  StickyNote,
  UserMinus,
  UserX,
} from "lucide-react";
import {
  ALLOWED_VOLUNTEER_PAGE_SIZES,
  getTrackingFollowUpLabel,
  type VolunteerAuditListItem,
  type VolunteerPageSize,
} from "../../../shared/contracts.ts";
import { formatNumber } from "../../lib/formatters.ts";
import { FOLLOW_UP_STATUS_BADGE_CLASSES } from "./VolunteerTrackingNotesPanel.tsx";

const MAX_VISIBLE_DEFECT_CHIPS = 3;
const COMPACT_VISIBLE_DEFECT_CHIPS = 2;
const DESKTOP_COLUMN_CLASS = "hidden px-3 lg:table-cell";
const PAGER_BUTTON_CLASS =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-input bg-card text-foreground transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

interface VolunteerAuditTableProps {
  items: readonly VolunteerAuditListItem[];
  page: number;
  pageSize: VolunteerPageSize;
  total: number;
  totalPages: number;
  onChangePage: (page: number) => void;
  onChangePageSize: (pageSize: VolunteerPageSize) => void;
  onInspectVolunteer: (volunteer: VolunteerAuditListItem) => void;
}

const SEVERITY_PRESENTATION = {
  CRITICAL: {
    label: "ข้อบกพร่องสำคัญ",
    Icon: OctagonAlert,
    colors: "border-critical-border bg-critical-bg text-critical-fg",
  },
  WARNING: {
    label: "มีข้อสังเกต",
    Icon: AlertTriangle,
    colors: "border-warning-border bg-warning-bg text-warning-fg",
  },
  CLEAN: {
    label: "ข้อมูลสมบูรณ์",
    Icon: CheckCircle2,
    colors: "border-clean-border bg-clean-bg text-clean-fg",
  },
  NOT_CHECKED: {
    label: "ไม่ตรวจคุณภาพ",
    Icon: CircleMinus,
    colors: "border-border bg-muted text-muted-foreground",
  },
} satisfies Record<
  VolunteerAuditListItem["severity"],
  { label: string; Icon: typeof OctagonAlert; colors: string }
>;

function SeverityPill({ item }: { item: VolunteerAuditListItem }) {
  const { label, Icon, colors } = SEVERITY_PRESENTATION[item.severity];
  const count = item.severity === "CRITICAL" ? item.openCriticalCount : item.openWarningCount;

  return (
    <span
      className={`inline-flex flex-col rounded border px-1.5 py-0.5 text-xs font-medium ${colors}`}
    >
      <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-xs font-semibold tabular-nums">
        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
        {item.severity}
        {count > 0 ? ` (${count})` : ""}
      </span>
      <span>{label}</span>
    </span>
  );
}

function formatLocationPrimary(item: VolunteerAuditListItem): string {
  const subdistrictPart = item.subdistrictNameTh ? `ต.${item.subdistrictNameTh}` : "ไม่ระบุตำบล";
  const villagePart = item.villageNo ? `หมู่ ${item.villageNo.replace(/^0+(?=\d)/, "")}` : null;
  return villagePart ? `${subdistrictPart} ${villagePart}` : subdistrictPart;
}

export function VolunteerAuditTable({
  items,
  page,
  pageSize,
  total,
  totalPages,
  onChangePage,
  onChangePageSize,
  onInspectVolunteer,
}: VolunteerAuditTableProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const startRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRow = total === 0 ? 0 : Math.min(total, (page - 1) * pageSize + items.length);
  const canGoPrev = page > 1;
  const canGoNext = totalPages > 0 && page < totalPages;

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-card)]">
      <div className="overflow-x-auto">
        <table
          aria-label="ตารางตรวจสอบรายชื่อ อสม."
          className="w-full border-collapse text-left lg:min-w-[1040px]"
        >
          <thead>
            <tr className="border-b border-border bg-muted/70 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <th
                scope="col"
                className="px-2 py-2.5 sm:px-3 lg:sticky lg:left-0 lg:z-10 lg:bg-muted"
              >
                ชื่อ-นามสกุล / รหัส อสม.
              </th>
              <th scope="col" className={`${DESKTOP_COLUMN_CLASS} py-2.5`}>
                เลขบัตรประชาชน
              </th>
              <th scope="col" className={`${DESKTOP_COLUMN_CLASS} py-2.5`}>
                พื้นที่
              </th>
              <th scope="col" className={`${DESKTOP_COLUMN_CLASS} py-2.5`}>
                หน่วยบริการ
              </th>
              <th scope="col" className="px-1 py-2.5 sm:px-3">
                ระดับปัญหา
              </th>
              <th scope="col" className={`${DESKTOP_COLUMN_CLASS} py-2.5`}>
                รายการข้อมูลไม่สมบูรณ์
              </th>
              <th scope="col" className={`${DESKTOP_COLUMN_CLASS} py-2.5`}>
                บันทึกติดตาม
              </th>
              <th
                scope="col"
                className="px-2 py-2.5 text-right sm:px-3 lg:sticky lg:right-0 lg:z-10 lg:bg-muted"
              >
                จัดการ
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-sm">
            {items.map((item) => {
              const visibleDefects = item.openDefects.slice(0, MAX_VISIBLE_DEFECT_CHIPS);
              const overflowCount = Math.max(0, item.openDefects.length - MAX_VISIBLE_DEFECT_CHIPS);
              const compactDefects = item.openDefects.slice(0, COMPACT_VISIBLE_DEFECT_CHIPS);
              const compactOverflowCount = Math.max(
                0,
                item.openDefects.length - COMPACT_VISIBLE_DEFECT_CHIPS,
              );

              return (
                <tr
                  key={item.osmId}
                  onClick={() => {
                    if (window.getSelection()?.toString()) {
                      return;
                    }
                    onInspectVolunteer(item);
                  }}
                  className="group cursor-pointer transition-colors duration-150 hover:bg-muted motion-reduce:transition-none"
                >
                  {/* 1. Full Name / OSM Code / Presence Status + Compact <lg Triage Summary */}
                  <td className="px-2 py-2.5 align-top sm:px-3 lg:sticky lg:left-0 lg:z-10 lg:bg-card lg:group-hover:bg-muted">
                    <div className="space-y-1">
                      <p className="font-medium leading-snug wrap-anywhere text-foreground">
                        {item.fullName}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs wrap-anywhere tabular-nums text-muted-foreground">
                          {item.osmCode ?? "—"}
                        </span>
                        {item.presenceStatus === "MISSING_IN_SOURCE" ? (
                          <span className="inline-flex min-w-0 items-start gap-1 rounded border border-missing-border bg-missing-bg px-1.5 py-0.5 text-xs font-semibold text-missing-fg">
                            <UserMinus className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="min-w-0">
                              <span className="block font-mono text-xs wrap-anywhere">
                                MISSING_IN_SOURCE
                              </span>
                              ไม่พบในต้นทาง
                            </span>
                          </span>
                        ) : item.presenceStatus === "RETIRED" ? (
                          <span className="inline-flex items-center gap-1 rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">
                            <UserX className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>
                              <span className="font-mono">RETIRED</span> · พ้นสภาพ
                            </span>
                          </span>
                        ) : null}
                      </div>
                      {/* Compact inline metadata below lg (<1024px) so laptop/zoomed viewports never lose triage context */}
                      <div className="space-y-1.5 pt-0.5 lg:hidden">
                        {item.citizenIdMasked ? (
                          <p className="flex items-center gap-1 font-mono text-xs tabular-nums text-muted-foreground">
                            <LockKeyhole
                              className="h-3 w-3 shrink-0 text-primary-hover"
                              aria-hidden="true"
                            />
                            <span className="sr-only">เลขบัตรประชาชนแบบปิดบัง </span>
                            <span className="min-w-0 wrap-anywhere">{item.citizenIdMasked}</span>
                          </p>
                        ) : null}
                        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                          <span>{formatLocationPrimary(item)}</span>
                          <span aria-hidden="true">·</span>
                          {item.isHealthServiceUnassigned && item.severity === "NOT_CHECKED" ? (
                            <span>ไม่ระบุหน่วยบริการ</span>
                          ) : item.isHealthServiceUnassigned ? (
                            <span className="inline-flex items-center gap-1 rounded border border-critical-border bg-critical-bg px-1.5 py-0.5 font-semibold text-critical-fg">
                              <OctagonAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                              ยังไม่ระบุหน่วยบริการ
                            </span>
                          ) : (
                            <span className="text-foreground">{item.healthServiceNameTh}</span>
                          )}
                        </p>
                        {compactDefects.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {compactDefects.map((defect) => (
                              <span
                                key={`compact-${defect.ruleCode}`}
                                className={`inline-flex max-w-full items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium ${
                                  defect.severity === "CRITICAL"
                                    ? "border-critical-border bg-critical-bg text-critical-fg"
                                    : "border-warning-border bg-warning-bg text-warning-fg"
                                }`}
                              >
                                {defect.severity === "CRITICAL" ? (
                                  <OctagonAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                                ) : (
                                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                )}
                                <span className="sr-only">{defect.severity} </span>
                                <span className="min-w-0 truncate">{defect.labelTh}</span>
                              </span>
                            ))}
                            {compactOverflowCount > 0 ? (
                              <span className="inline-flex items-center rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums text-muted-foreground">
                                +{compactOverflowCount} อื่นๆ
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                        {item.latestNote ? (
                          <p
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium ${FOLLOW_UP_STATUS_BADGE_CLASSES[item.latestNote.followUpStatus]}`}
                          >
                            <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{getTrackingFollowUpLabel(item.latestNote.followUpStatus)}</span>
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </td>

                  {/* 2. Masked Citizen ID */}
                  <td className={`${DESKTOP_COLUMN_CLASS} py-2.5 align-top`}>
                    {item.citizenIdMasked ? (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-xs font-medium tabular-nums text-foreground">
                        <LockKeyhole
                          className="h-3.5 w-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span>{item.citizenIdMasked}</span>
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">ไม่ระบุ</span>
                    )}
                  </td>

                  {/* 3. Location */}
                  <td className={`${DESKTOP_COLUMN_CLASS} py-2.5 align-top`}>
                    <div className="space-y-0.5">
                      <p className="whitespace-nowrap text-sm leading-snug text-foreground">
                        {formatLocationPrimary(item)}
                      </p>
                      {item.villageNameTh ? (
                        <p className="text-xs text-muted-foreground">{item.villageNameTh}</p>
                      ) : null}
                    </div>
                  </td>

                  {/* 4. Health Service */}
                  <td className={`${DESKTOP_COLUMN_CLASS} py-2.5 align-top`}>
                    {item.isHealthServiceUnassigned && item.severity === "NOT_CHECKED" ? (
                      <span className="text-muted-foreground">ไม่ระบุ</span>
                    ) : item.isHealthServiceUnassigned ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-critical-border bg-critical-bg px-2 py-0.5 text-xs font-semibold text-critical-fg">
                        <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>ยังไม่ระบุ</span>
                      </span>
                    ) : (
                      <div className="space-y-0.5">
                        <p className="leading-snug text-foreground">{item.healthServiceNameTh}</p>
                        <p className="font-mono text-xs tabular-nums text-muted-foreground">
                          {item.healthServiceCode}
                        </p>
                      </div>
                    )}
                  </td>

                  {/* 5. Severity */}
                  <td className="px-1 py-2.5 align-top sm:px-3">
                    <SeverityPill item={item} />
                  </td>

                  {/* 6. Missing / Malformed Field Chips */}
                  <td className={`${DESKTOP_COLUMN_CLASS} max-w-[280px] py-2.5 align-top`}>
                    {visibleDefects.length === 0 ? (
                      <span className="text-xs text-muted-foreground">
                        {item.severity === "NOT_CHECKED" ? "ไม่ตรวจ" : "ครบถ้วน"}
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {visibleDefects.map((defect) => (
                          <span
                            key={defect.ruleCode}
                            title={`${defect.severity}: ${defect.labelTh}`}
                            className={`relative inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-xs font-medium ${
                              defect.severity === "CRITICAL"
                                ? "border-critical-border bg-critical-bg text-critical-fg"
                                : "border-warning-border bg-warning-bg text-warning-fg"
                            }`}
                          >
                            {defect.severity === "CRITICAL" ? (
                              <OctagonAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                            ) : (
                              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            )}
                            <span className="sr-only">{defect.severity} </span>
                            <span className="min-w-0 truncate">{defect.labelTh}</span>
                          </span>
                        ))}
                        {overflowCount > 0 ? (
                          <span className="inline-flex items-center whitespace-nowrap rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums text-muted-foreground">
                            +{overflowCount} อื่นๆ
                          </span>
                        ) : null}
                      </div>
                    )}
                  </td>

                  {/* 7. Latest Tracking Note */}
                  <td className={`${DESKTOP_COLUMN_CLASS} max-w-[200px] py-2.5 align-top`}>
                    {item.latestNote ? (
                      <div className="space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-2 py-0.5 text-xs font-medium ${FOLLOW_UP_STATUS_BADGE_CLASSES[item.latestNote.followUpStatus]}`}
                        >
                          <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{getTrackingFollowUpLabel(item.latestNote.followUpStatus)}</span>
                        </span>
                        <p
                          className="truncate text-xs text-muted-foreground"
                          title={item.latestNote.noteText}
                        >
                          {item.latestNote.noteText}
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>

                  {/* 8. Action */}
                  <td className="px-2 py-2.5 text-right align-top sm:px-3 lg:sticky lg:right-0 lg:z-10 lg:bg-card lg:group-hover:bg-muted">
                    <button
                      type="button"
                      data-inspect-trigger={item.osmId}
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectVolunteer(item);
                      }}
                      aria-label={`เปิดโปรไฟล์ ${item.fullName}`}
                      className="inline-flex min-h-11 scroll-mt-[var(--sticky-scroll-offset)] items-center gap-1 whitespace-nowrap rounded-lg border border-primary/40 bg-primary-soft px-2 py-1 text-xs font-medium text-primary-hover transition-colors duration-150 hover:border-primary motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:px-2.5"
                    >
                      <Eye className="hidden h-3.5 w-3.5 shrink-0 sm:block" aria-hidden="true" />
                      <span>เปิดโปรไฟล์</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Keyboard-Operable Pagination Bar */}
      <nav
        aria-label="การแบ่งหน้ารายชื่อ อสม."
        className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/40 px-4 py-2.5"
      >
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <label className="inline-flex items-center gap-1.5 font-medium">
            <span>แสดงหน้าละ</span>
            <select
              aria-label="แสดงหน้าละ"
              value={String(pageSize)}
              onChange={(e) => onChangePageSize(Number(e.target.value) as VolunteerPageSize)}
              className="min-h-11 rounded-md border border-input bg-card px-2 py-1 font-mono text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {ALLOWED_VOLUNTEER_PAGE_SIZES.map((size) => (
                <option key={size} value={String(size)}>
                  {size}
                </option>
              ))}
            </select>
            <span>รายการ</span>
          </label>

          <span className="font-mono tabular-nums">
            แสดง {formatNumber(startRow)}–{formatNumber(endRow)} จาก {formatNumber(total)} รายการ
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="หน้าแรก"
            disabled={!canGoPrev}
            onClick={() => onChangePage(1)}
            className={PAGER_BUTTON_CLASS}
          >
            <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="หน้าก่อนหน้า"
            disabled={!canGoPrev}
            onClick={() => onChangePage(page - 1)}
            className={PAGER_BUTTON_CLASS}
          >
            <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden pr-2 text-xs sm:inline">ก่อนหน้า</span>
          </button>

          <span className="px-2 font-mono text-xs font-semibold tabular-nums text-foreground">
            หน้า {formatNumber(totalPages === 0 ? 0 : page)} /{" "}
            {formatNumber(totalPages === 0 ? 0 : safeTotalPages)}
          </span>

          <button
            type="button"
            aria-label="หน้าถัดไป"
            disabled={!canGoNext}
            onClick={() => onChangePage(page + 1)}
            className={PAGER_BUTTON_CLASS}
          >
            <span className="hidden pl-2 text-xs sm:inline">ถัดไป</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="หน้าสุดท้าย"
            disabled={!canGoNext}
            onClick={() => onChangePage(safeTotalPages)}
            className={PAGER_BUTTON_CLASS}
          >
            <ChevronsRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </nav>
    </section>
  );
}
