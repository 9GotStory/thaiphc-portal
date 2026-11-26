import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  OctagonAlert,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserMinus,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  QualityRuleSection,
  VolunteerDetailDefectItem,
  VolunteerPiiRevealResponse,
} from "../../../shared/contracts.ts";
import type { PortalApiClient } from "../../api/portal-api-client.ts";
import { formatBangkokTimestamp } from "../../lib/formatters.ts";
import { DefectReasonList } from "./VolunteerDetailPrimitives.tsx";
import {
  VOLUNTEER_DETAIL_TABS,
  VolunteerDetailSections,
  type VolunteerDetailTabId,
} from "./VolunteerDetailSections.tsx";
import { VolunteerTrackingNotesPanel } from "./VolunteerTrackingNotesPanel.tsx";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const SECTION_TO_TAB: Readonly<Record<QualityRuleSection, VolunteerDetailTabId>> = {
  tab1_general: "general_family",
  tab1_address: "general_family",
  tab1_spouse: "general_family",
  tab1_children: "general_family",
  tab5_trainings: "trainings_elearning",
  tab6_allowance: "allowance_system",
};

interface VolunteerDetailDrawerProps {
  osmId: string;
  fallbackName?: string;
  apiClient: PortalApiClient;
  returnFocusTo: HTMLElement | null;
  onClose: () => void;
}

export function VolunteerDetailDrawer({
  osmId,
  fallbackName,
  apiClient,
  returnFocusTo,
  onClose,
}: VolunteerDetailDrawerProps) {
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [activeTab, setActiveTab] = useState<VolunteerDetailTabId>("general_family");
  const [resolvedExpanded, setResolvedExpanded] = useState(false);
  const [revealedPii, setRevealedPii] = useState<VolunteerPiiRevealResponse | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ["volunteer-detail", osmId],
    queryFn: () => apiClient.getVolunteerDetail(osmId),
  });

  const revealMutation = useMutation({
    mutationFn: () => apiClient.revealVolunteerPii(osmId),
    onSuccess: (data) => {
      setRevealedPii(data);
      setRevealError(null);
    },
    onError: (error) => {
      setRevealError(error instanceof Error ? error.message : "ไม่สามารถเปิดดูข้อมูลเต็มได้");
    },
  });

  // Focus management: focus close button on mount, trap Tab, close on Escape, restore focus on unmount
  useEffect(() => {
    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key === "Tab" && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        );
        if (focusables.length === 0) {
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!active || active === first || !drawerRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !drawerRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (returnFocusTo && document.contains(returnFocusTo)) {
        returnFocusTo.focus();
      }
    };
  }, [onClose, returnFocusTo]);

  const detail = detailQuery.data ?? null;

  const defectsByField = useMemo(() => {
    const map = new Map<string, VolunteerDetailDefectItem[]>();
    if (!detail) {
      return map;
    }
    for (const defect of detail.defects.open) {
      const list = map.get(defect.fieldName) ?? [];
      list.push(defect);
      map.set(defect.fieldName, list);
    }
    return map;
  }, [detail]);

  const openDefectMetaByTab = useMemo(() => {
    const counts = new Map<VolunteerDetailTabId, { count: number; hasCritical: boolean }>();
    if (!detail) {
      return counts;
    }
    for (const defect of detail.defects.open) {
      const tabId = SECTION_TO_TAB[defect.section];
      const prev = counts.get(tabId) ?? { count: 0, hasCritical: false };
      counts.set(tabId, {
        count: prev.count + 1,
        hasCritical: prev.hasCritical || defect.severity === "CRITICAL",
      });
    }
    return counts;
  }, [detail]);

  const headerTitle = detail?.fullName ?? fallbackName ?? "รายละเอียดระเบียน อสม.";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="volunteer-drawer-title"
        className="flex h-full w-full max-w-3xl flex-col bg-card shadow-[var(--shadow-drawer)] transition-transform duration-200 motion-reduce:transition-none"
      >
        {/* Sticky Drawer Header */}
        <header className="sticky top-0 z-10 border-b border-border bg-card px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="volunteer-drawer-title"
                  className="text-lg font-semibold tracking-tight text-foreground"
                >
                  {headerTitle}
                </h2>
                {detail ? (
                  detail.severity === "CRITICAL" ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-critical-border bg-critical-bg px-2 py-0.5 text-xs font-medium text-critical-fg">
                      <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="font-mono font-semibold tabular-nums">
                        CRITICAL ({detail.openCriticalCount})
                      </span>
                      <span>· สำคัญ</span>
                    </span>
                  ) : detail.severity === "WARNING" ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-warning-border bg-warning-bg px-2 py-0.5 text-xs font-medium text-warning-fg">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="font-mono font-semibold tabular-nums">
                        WARNING ({detail.openWarningCount})
                      </span>
                      <span>· ข้อสังเกต</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-clean-border bg-clean-bg px-2 py-0.5 text-xs font-medium text-clean-fg">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="font-mono font-semibold">CLEAN</span>
                      <span>· สมบูรณ์</span>
                    </span>
                  )
                ) : null}
              </div>

              {detail ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="font-mono tabular-nums">
                      รหัส อสม.: {detail.osmCode ?? "—"}
                    </span>
                    <span>
                      {detail.address.subdistrictNameTh
                        ? `ต.${detail.address.subdistrictNameTh}`
                        : "ไม่ระบุตำบล"}
                      {detail.address.villageNo ? ` หมู่ ${detail.address.villageNo}` : ""}
                    </span>
                    {revealedPii ? (
                      <span className="inline-flex items-center gap-1 rounded border border-critical-border bg-critical-bg px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-critical-fg">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{revealedPii.citizenId ?? "—"}</span>
                      </span>
                    ) : detail.general.citizenIdMasked ? (
                      <span className="inline-flex items-center gap-1 rounded border border-primary/25 bg-primary-soft px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-primary-hover">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{detail.general.citizenIdMasked}</span>
                      </span>
                    ) : null}
                  </div>

                  {/* Audited Per-Volunteer PII Reveal Control */}
                  <div className="flex flex-wrap items-center gap-2">
                    {revealedPii ? (
                      <>
                        <span className="inline-flex items-center gap-1 rounded border border-critical-border bg-critical-bg px-2 py-1 text-[11px] font-medium text-critical-fg">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>แสดงข้อมูลเต็มเฉพาะหน้าต่างนี้ — ปิดหน้าต่างเพื่อซ่อนอัตโนมัติ</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setRevealedPii(null)}
                          className="inline-flex items-center gap-1 rounded-md border border-input bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        >
                          <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>ซ่อนข้อมูล</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={revealMutation.isPending}
                        onClick={() => revealMutation.mutate()}
                        className="inline-flex items-center gap-1.5 rounded-md border border-critical-border bg-critical-bg px-2.5 py-1 text-xs font-medium text-critical-fg transition-colors duration-150 hover:bg-critical-bg/80 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {revealMutation.isPending
                            ? "กำลังบันทึก Audit Log..."
                            : "แสดงข้อมูลเต็ม — เปิดดูเลขบัตร/เลขบัญชี (บันทึก Audit Log)"}
                        </span>
                      </button>
                    )}
                  </div>

                  {revealError ? (
                    <p
                      role="alert"
                      className="flex items-center gap-1.5 text-xs font-medium text-critical-fg"
                    >
                      <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{revealError}</span>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              aria-label="ปิดหน้าต่างรายละเอียด อสม."
              onClick={onClose}
              className="rounded-lg border border-input bg-card p-1.5 text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {detail?.presenceStatus === "MISSING_IN_SOURCE" ? (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-missing-border bg-missing-bg px-3 py-2 text-xs text-missing-fg">
              <UserMinus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="leading-relaxed">
                <span className="font-mono font-semibold">MISSING_IN_SOURCE</span> —
                ไม่พบระเบียนนี้ในรายการปกติของ ThaiPHC ล่าสุด ระบบคงข้อมูลและบันทึกติดตามไว้เพื่อการตรวจสอบย้อนหลัง
              </p>
            </div>
          ) : null}
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {detailQuery.isPending ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-4 py-5 text-sm text-muted-foreground">
              <RefreshCw
                className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>กำลังโหลดข้อมูลระเบียน อสม. ทั้ง 6 แท็บ...</span>
            </div>
          ) : detailQuery.isError ? (
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-critical-border bg-critical-bg px-4 py-4 text-critical-fg">
              <div className="flex items-start gap-2">
                <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold">ไม่สามารถโหลดระเบียน อสม. ได้</p>
                  <p className="mt-0.5 text-xs">{detailQuery.error.message}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void detailQuery.refetch()}
                className="rounded-md border border-critical-border bg-card px-3 py-1.5 text-xs font-medium text-critical-fg transition-colors duration-150 hover:bg-critical-bg motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                ลองใหม่
              </button>
            </div>
          ) : detail ? (
            <>
              {/* Open Defects Summary Banner (CRITICAL uses crimson; WARNING-only uses amber) */}
              {detail.defects.open.length > 0 ? (
                <section
                  aria-label="สรุปรายการข้อมูลไม่สมบูรณ์"
                  data-banner-severity={detail.openCriticalCount > 0 ? "CRITICAL" : "WARNING"}
                  className={`rounded-lg border p-3.5 ${
                    detail.openCriticalCount > 0
                      ? "border-critical-border bg-critical-bg/60"
                      : "border-warning-border bg-warning-bg/70"
                  }`}
                >
                  <h3
                    className={`flex items-center gap-1.5 text-xs font-semibold ${
                      detail.openCriticalCount > 0 ? "text-critical-fg" : "text-warning-fg"
                    }`}
                  >
                    {detail.openCriticalCount > 0 ? (
                      <OctagonAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>รายการข้อมูลไม่สมบูรณ์ที่ยังเปิดอยู่ ({detail.defects.open.length} รายการ)</span>
                  </h3>
                  <div className="mt-2">
                    <DefectReasonList defects={detail.defects.open} includeFieldLabel />
                  </div>
                </section>
              ) : null}

              {/* Collapsible Resolved Defects History */}
              {detail.defects.resolved.length > 0 ? (
                <section className="rounded-lg border border-clean-border bg-clean-bg/50">
                  <button
                    type="button"
                    aria-expanded={resolvedExpanded}
                    onClick={() => setResolvedExpanded((prev) => !prev)}
                    className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-clean-fg transition-colors duration-150 hover:bg-clean-bg motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        รายการที่แก้ไขแล้ว (Resolved) ({detail.defects.resolved.length} รายการ)
                      </span>
                    </span>
                    {resolvedExpanded ? (
                      <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                  {resolvedExpanded ? (
                    <ul className="space-y-1.5 border-t border-clean-border px-3.5 py-2.5 text-xs text-clean-fg">
                      {detail.defects.resolved.map((defect) => (
                        <li
                          key={defect.ruleCode}
                          className="flex flex-wrap items-baseline justify-between gap-2"
                        >
                          <span>
                            <span className="font-mono font-semibold">RESOLVED</span>{" "}
                            <strong className="font-semibold">{defect.labelTh}</strong> (
                            {defect.defectReasonTh})
                          </span>
                          <span className="font-mono text-[11px] tabular-nums">
                            ยืนยันเมื่อ {formatBangkokTimestamp(defect.resolvedAtUtc)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ) : null}

              {/* 6 ThaiPHC Section Tabs */}
              <div>
                <div
                  role="tablist"
                  aria-label="แท็บข้อมูลระเบียน อสม. 6 แท็บ"
                  className="flex flex-wrap gap-1.5 border-b border-border pb-2.5"
                >
                  {VOLUNTEER_DETAIL_TABS.map((tab) => {
                    const isSelected = activeTab === tab.id;
                    const tabDefectMeta = openDefectMetaByTab.get(tab.id);
                    const defectCount = tabDefectMeta?.count ?? 0;
                    return (
                      <button
                        key={tab.id}
                        id={`volunteer-tab-${tab.id}`}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        aria-controls={`volunteer-tabpanel-${tab.id}`}
                        onClick={() => setActiveTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                          isSelected
                            ? "border-primary/40 bg-primary-soft text-primary-hover"
                            : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        <span>
                          {tab.orderLabel}. {tab.labelTh}
                        </span>
                        {defectCount > 0 ? (
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums ${
                              tabDefectMeta?.hasCritical
                                ? "border-critical-border bg-critical-bg text-critical-fg"
                                : "border-warning-border bg-warning-bg text-warning-fg"
                            }`}
                          >
                            {defectCount}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <div
                  id={`volunteer-tabpanel-${activeTab}`}
                  role="tabpanel"
                  aria-labelledby={`volunteer-tab-${activeTab}`}
                  className="pt-4"
                >
                  <VolunteerDetailSections
                    activeTab={activeTab}
                    detail={detail}
                    revealedPii={revealedPii}
                    defectsByField={defectsByField}
                  />
                </div>
              </div>

              {/* Internal Tracking Notes Section */}
              <VolunteerTrackingNotesPanel
                osmId={detail.osmId}
                notes={detail.trackingNotes}
                apiClient={apiClient}
              />
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
