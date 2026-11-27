import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  OctagonAlert,
  ShieldCheck,
  StickyNote,
  UserMinus,
} from "lucide-react";
import {
  ALLOWED_VOLUNTEER_PAGE_SIZES,
  getTrackingFollowUpLabel,
  type VolunteerAuditListItem,
  type VolunteerPageSize,
} from "../../../shared/contracts.ts";
import { formatNumber } from "../../lib/formatters.ts";

const MAX_VISIBLE_DEFECT_CHIPS = 3;

interface VolunteerAuditTableProps {
  items: readonly VolunteerAuditListItem[];
  page: number;
  pageSize: VolunteerPageSize;
  total: number;
  totalPages: number;
  onChangePage: (page: number) => void;
  onChangePageSize: (pageSize: VolunteerPageSize) => void;
  onInspectVolunteer: (
    volunteer: VolunteerAuditListItem,
    triggerElement: HTMLElement | null,
  ) => void;
}

function SeverityPill({ item }: { item: VolunteerAuditListItem }) {
  if (item.severity === "CRITICAL") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-critical-border bg-critical-bg px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-critical-fg">
        <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>CRITICAL</span>
        <span>({item.openCriticalCount})</span>
      </span>
    );
  }
  if (item.severity === "WARNING") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-warning-border bg-warning-bg px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-warning-fg">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>WARNING</span>
        <span>({item.openWarningCount})</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-clean-border bg-clean-bg px-2 py-0.5 font-mono text-xs font-semibold text-clean-fg">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>CLEAN</span>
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
          className="w-full min-w-[1040px] border-collapse text-left"
        >
          <thead>
            <tr className="border-b border-border bg-muted/70 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <th scope="col" className="px-3 py-2.5">
                ชื่อ-นามสกุล / รหัส อสม.
              </th>
              <th scope="col" className="px-3 py-2.5">
                เลขบัตรประชาชน
              </th>
              <th scope="col" className="px-3 py-2.5">
                พื้นที่
              </th>
              <th scope="col" className="px-3 py-2.5">
                หน่วยบริการ
              </th>
              <th scope="col" className="px-3 py-2.5">
                ระดับปัญหา
              </th>
              <th scope="col" className="px-3 py-2.5">
                รายการข้อมูลไม่สมบูรณ์
              </th>
              <th scope="col" className="px-3 py-2.5">
                บันทึกติดตาม
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                จัดการ
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-sm">
            {items.map((item) => {
              const visibleDefects = item.openDefects.slice(0, MAX_VISIBLE_DEFECT_CHIPS);
              const overflowCount = Math.max(0, item.openDefects.length - MAX_VISIBLE_DEFECT_CHIPS);

              return (
                <tr
                  key={item.osmId}
                  onClick={(e) => {
                    const rowButton = e.currentTarget.querySelector<HTMLButtonElement>(
                      'button[data-inspect-trigger="true"]',
                    );
                    onInspectVolunteer(item, rowButton);
                  }}
                  className="cursor-pointer transition-colors duration-150 hover:bg-muted/50 motion-reduce:transition-none"
                >
                  {/* 1. Full Name / OSM Code / MISSING_IN_SOURCE */}
                  <td className="px-3 py-2.5 align-top">
                    <div className="space-y-1">
                      <p className="font-medium leading-snug text-foreground">{item.fullName}</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          {item.osmCode ?? "—"}
                        </span>
                        {item.presenceStatus === "MISSING_IN_SOURCE" ? (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-missing-border bg-missing-bg px-1.5 py-0.5 font-mono text-[11px] font-semibold text-missing-fg">
                            <UserMinus className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>MISSING_IN_SOURCE</span>
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </td>

                  {/* 2. Masked Citizen ID */}
                  <td className="px-3 py-2.5 align-top">
                    {item.citizenIdMasked ? (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-primary/20 bg-primary-soft px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-primary-hover">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{item.citizenIdMasked}</span>
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">ไม่ระบุ</span>
                    )}
                  </td>

                  {/* 3. Location */}
                  <td className="px-3 py-2.5 align-top">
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
                  <td className="px-3 py-2.5 align-top">
                    {item.isHealthServiceUnassigned ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-critical-border bg-critical-bg px-2 py-0.5 text-xs font-semibold text-critical-fg">
                        <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>ยังไม่ระบุ</span>
                      </span>
                    ) : (
                      <div className="space-y-0.5">
                        <p className="leading-snug text-foreground">{item.healthServiceNameTh}</p>
                        <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                          {item.healthServiceCode}
                        </p>
                      </div>
                    )}
                  </td>

                  {/* 5. Severity */}
                  <td className="px-3 py-2.5 align-top">
                    <SeverityPill item={item} />
                  </td>

                  {/* 6. Missing / Malformed Field Chips */}
                  <td className="max-w-[280px] px-3 py-2.5 align-top">
                    {visibleDefects.length === 0 ? (
                      <span className="text-xs text-muted-foreground">ครบถ้วน</span>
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
                  <td className="max-w-[200px] px-3 py-2.5 align-top">
                    {item.latestNote ? (
                      <div className="space-y-1">
                        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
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
                  <td className="px-3 py-2.5 text-right align-top">
                    <button
                      type="button"
                      data-inspect-trigger="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectVolunteer(item, e.currentTarget);
                      }}
                      aria-label={`ตรวจสอบ 6 แท็บ ${item.fullName}`}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-input bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      <Eye className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <span>ตรวจสอบ 6 แท็บ</span>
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
              className="rounded-md border border-input bg-card px-2 py-1 font-mono text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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
            className="inline-flex items-center rounded-md border border-input bg-card p-1.5 text-foreground transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="หน้าก่อนหน้า"
            disabled={!canGoPrev}
            onClick={() => onChangePage(page - 1)}
            className="inline-flex items-center gap-1 rounded-md border border-input bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>ก่อนหน้า</span>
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
            className="inline-flex items-center gap-1 rounded-md border border-input bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <span>ถัดไป</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="หน้าสุดท้าย"
            disabled={!canGoNext}
            onClick={() => onChangePage(safeTotalPages)}
            className="inline-flex items-center rounded-md border border-input bg-card p-1.5 text-foreground transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <ChevronsRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </nav>
    </section>
  );
}
