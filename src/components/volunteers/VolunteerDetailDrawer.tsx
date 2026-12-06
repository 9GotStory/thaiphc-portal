import { useQuery } from "@tanstack/react-query";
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
  StickyNote,
  UserMinus,
  X,
} from "lucide-react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type {
  QualityRuleSection,
  VolunteerDetailDefectItem,
  VolunteerPiiRevealResponse,
} from "../../../shared/contracts.ts";
import type { PortalApiClient } from "../../api/portal-api-client.ts";
import { formatBangkokTimestamp } from "../../lib/formatters.ts";
import { useDialogFocusTrap } from "../../lib/use-dialog-focus-trap.ts";
import { DefectReasonList } from "./VolunteerDetailPrimitives.tsx";
import {
  VOLUNTEER_DETAIL_TABS,
  VolunteerDetailSections,
  type VolunteerDetailTabId,
} from "./VolunteerDetailSections.tsx";
import {
  TRACKING_NOTES_HEADING_ID,
  VolunteerTrackingNotesPanel,
} from "./VolunteerTrackingNotesPanel.tsx";

const SECTION_TO_TAB: Readonly<Record<QualityRuleSection, VolunteerDetailTabId>> = {
  tab1_general: "general_family",
  tab1_address: "general_family",
  tab1_spouse: "general_family",
  tab1_children: "general_family",
  tab5_trainings: "trainings_elearning",
  tab6_allowance: "allowance_system",
};

function getDefectDestination(defect: VolunteerDetailDefectItem) {
  return defect.ruleCode === "WARNING_VOLUNTEER_STATUS_MISMATCH"
    ? { tab: "allowance_system" as const, fieldName: "system_status" }
    : { tab: SECTION_TO_TAB[defect.section], fieldName: defect.fieldName };
}

interface VolunteerDetailDrawerProps {
  osmId: string;
  fallbackName?: string;
  apiClient: PortalApiClient;
  onClose: () => void;
  onDiscard: () => void;
  onResume: (onResume: () => void) => void;
  setCloseGuard: (guard: (() => boolean) | null) => void;
}

interface DiscardNoteDialogProps {
  returnFocusTo: HTMLElement;
  isSaving: boolean;
  onContinue: () => void;
  onDiscard: () => void;
}

function DiscardNoteDialog({
  returnFocusTo,
  isSaving,
  onContinue,
  onDiscard,
}: DiscardNoteDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  useDialogFocusTrap({
    containerRef: dialogRef,
    initialFocusRef: continueRef,
    returnFocusTo,
    onEscape: onContinue,
  });

  return (
    <div className="absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-slate-900/40 p-4">
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="discard-note-title"
        aria-describedby="discard-note-description"
        className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-drawer)]"
      >
        <h2 id="discard-note-title" className="text-lg font-semibold text-foreground">
          มีการแก้ไขที่ยังไม่ได้บันทึก
        </h2>
        <p id="discard-note-description" className="text-sm text-muted-foreground">
          {isSaving
            ? "กำลังบันทึกติดตามงาน กรุณารอผลการบันทึก"
            : "เขียนต่อในระเบียนนี้ หรือทิ้งการแก้ไขแล้วกลับไปยังหน้าก่อนหน้า"}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onDiscard}
            disabled={isSaving}
            className="min-h-11 rounded-lg border border-critical-border bg-critical-bg px-3 text-sm font-medium text-critical-fg transition-colors duration-150 hover:bg-critical-bg/80 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60"
          >
            ทิ้งการแก้ไข
          </button>
          <button
            ref={continueRef}
            type="button"
            onClick={onContinue}
            className="min-h-11 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            เขียนต่อ
          </button>
        </div>
      </div>
    </div>
  );
}

export function VolunteerDetailDrawer({
  osmId,
  fallbackName,
  apiClient,
  onClose,
  onDiscard,
  onResume,
  setCloseGuard,
}: VolunteerDetailDrawerProps) {
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [activeTab, setActiveTab] = useState<VolunteerDetailTabId>("general_family");
  const [defectDestination, setDefectDestination] = useState<{ fieldName: string } | null>(null);
  const [resolvedExpanded, setResolvedExpanded] = useState(false);
  const [revealedPii, setRevealedPii] = useState<VolunteerPiiRevealResponse | null>(null);
  const [isRevealing, setIsRevealing] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [hasUnsavedNote, setHasUnsavedNote] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [returnFocusTo, setReturnFocusTo] = useState<HTMLElement | null>(null);

  const handleContinueWriting = useCallback(() => {
    onResume(() => setReturnFocusTo(null));
  }, [onResume]);

  const handleNoteDraftChange = useCallback(
    (isDirty: boolean, isSaving: boolean) => {
      setHasUnsavedNote(isDirty);
      setIsSavingNote(isSaving);
      if (!isDirty) {
        handleContinueWriting();
      }
    },
    [handleContinueWriting],
  );

  useLayoutEffect(() => {
    setCloseGuard(() => {
      if (!hasUnsavedNote) {
        return true;
      }
      const active = document.activeElement;
      const target =
        active instanceof HTMLElement && drawerRef.current?.contains(active)
          ? active
          : closeButtonRef.current;
      setReturnFocusTo((previous) => previous ?? target);
      return false;
    });
    return () => {
      setCloseGuard(null);
    };
  }, [setCloseGuard, hasUnsavedNote]);

  const detailQuery = useQuery({
    queryKey: ["volunteer-detail", osmId],
    queryFn: () => apiClient.getVolunteerDetail(osmId),
  });

  async function togglePii() {
    if (isRevealing) {
      return;
    }
    if (revealedPii) {
      setRevealedPii(null);
      return;
    }
    setIsRevealing(true);
    setRevealError(null);
    try {
      // Keep the audited response in the mounted drawer only, outside the shared query cache.
      setRevealedPii(await apiClient.revealVolunteerPii(osmId));
    } catch (error) {
      setRevealError(error instanceof Error ? error.message : "ไม่สามารถเปิดดูข้อมูลเต็มได้");
    } finally {
      setIsRevealing(false);
    }
  }

  useDialogFocusTrap({
    containerRef: drawerRef,
    initialFocusRef: closeButtonRef,
    returnFocusTo: null,
    onEscape: onClose,
    enabled: returnFocusTo === null,
  });

  const detail = detailQuery.data ?? null;

  function selectTab(tab: VolunteerDetailTabId) {
    setDefectDestination(null);
    setActiveTab(tab);
  }

  function handleTabKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = VOLUNTEER_DETAIL_TABS.length;
    let nextIndex: number;
    switch (event.key) {
      case "ArrowLeft":
        nextIndex = (index + count - 1) % count;
        break;
      case "ArrowRight":
        nextIndex = (index + 1) % count;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = count - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const tab = VOLUNTEER_DETAIL_TABS[nextIndex]!;
    selectTab(tab.id);
    document.getElementById(`volunteer-tab-${tab.id}`)?.focus();
  }

  useLayoutEffect(() => {
    if (!defectDestination) {
      return;
    }
    const target =
      document.getElementById(`volunteer-field-${defectDestination.fieldName}`) ??
      document.getElementById(`volunteer-tabpanel-${activeTab}`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [activeTab, defectDestination]);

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
      const { tab: tabId } = getDefectDestination(defect);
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
        if (e.target === e.currentTarget && !returnFocusTo) {
          onClose();
        }
      }}
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="volunteer-drawer-title"
        aria-hidden={returnFocusTo !== null || undefined}
        inert={returnFocusTo !== null}
        className="flex h-full w-full flex-col bg-card shadow-[var(--shadow-drawer)] transition-transform duration-200 motion-reduce:transition-none md:max-w-3xl"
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

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const heading = document.getElementById(TRACKING_NOTES_HEADING_ID);
                        heading?.focus({ preventScroll: true });
                        heading?.scrollIntoView?.({ block: "start" });
                      }}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-primary/25 bg-primary-soft px-2.5 py-1 text-sm font-medium text-primary-hover transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      <StickyNote className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ไปยังบันทึกติดตามงาน
                    </button>
                    <button
                      type="button"
                      aria-disabled={isRevealing}
                      onClick={() => void togglePii()}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-critical-border bg-critical-bg px-2.5 py-1 text-left text-xs font-medium text-critical-fg transition-colors duration-150 hover:bg-critical-bg/80 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      {revealedPii ? (
                        <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {revealedPii
                          ? "ซ่อนข้อมูล"
                          : isRevealing
                            ? "กำลังบันทึก Audit Log..."
                            : "แสดงข้อมูลเต็ม — เปิดดูเลขบัตร/เลขบัญชี (บันทึก Audit Log)"}
                      </span>
                    </button>
                    {revealedPii ? (
                      <p role="status" className="text-[11px] text-critical-fg">
                        ระบบจะปิดบังข้อมูลอีกครั้งเมื่อปิดโปรไฟล์
                      </p>
                    ) : null}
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
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-input bg-card text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          {detailQuery.isPending ? (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-4 py-5 text-sm text-muted-foreground"
            >
              <RefreshCw
                className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>กำลังโหลดข้อมูลระเบียน อสม. ทั้ง 6 แท็บ...</span>
            </div>
          ) : null}
          {detailQuery.isError ? (
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-critical-border bg-critical-bg px-4 py-4 text-critical-fg">
              <div className="flex items-start gap-2">
                <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div role="alert">
                  <p className="text-sm font-semibold">
                    {detail ? "ไม่สามารถอัปเดตข้อมูลระเบียน อสม." : "ไม่สามารถโหลดระเบียน อสม. ได้"}
                  </p>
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
          ) : null}
          {detail ? (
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
                    <DefectReasonList
                      defects={detail.defects.open}
                      includeFieldLabel
                      onInspectDefect={(defect) => {
                        const destination = getDefectDestination(defect);
                        setActiveTab(destination.tab);
                        setDefectDestination(destination);
                      }}
                    />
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
                  {VOLUNTEER_DETAIL_TABS.map((tab, index) => {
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
                        tabIndex={isSelected ? 0 : -1}
                        onClick={() => selectTab(tab.id)}
                        onKeyDown={(event) => handleTabKeys(event, index)}
                        className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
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

                {VOLUNTEER_DETAIL_TABS.map(({ id }) => (
                  <div
                    key={id}
                    id={`volunteer-tabpanel-${id}`}
                    role="tabpanel"
                    aria-labelledby={`volunteer-tab-${id}`}
                    hidden={id !== activeTab}
                    tabIndex={id === activeTab ? 0 : -1}
                    className="rounded-lg pt-4 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {id === activeTab ? (
                      <VolunteerDetailSections
                        activeTab={id}
                        detail={detail}
                        revealedPii={revealedPii}
                        defectsByField={defectsByField}
                      />
                    ) : null}
                  </div>
                ))}
              </div>

              {/* Internal Tracking Notes Section */}
              <VolunteerTrackingNotesPanel
                osmId={detail.osmId}
                notes={detail.trackingNotes}
                apiClient={apiClient}
                onDraftChange={handleNoteDraftChange}
              />
            </>
          ) : null}
        </div>
      </div>
      {returnFocusTo ? (
        <DiscardNoteDialog
          returnFocusTo={returnFocusTo}
          isSaving={isSavingNote}
          onContinue={handleContinueWriting}
          onDiscard={onDiscard}
        />
      ) : null}
    </div>
  );
}
