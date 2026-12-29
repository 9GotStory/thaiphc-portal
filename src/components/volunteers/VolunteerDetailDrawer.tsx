import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleMinus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Landmark,
  LockKeyhole,
  OctagonAlert,
  RefreshCw,
  ShieldAlert,
  StickyNote,
  UserMinus,
  X,
} from "lucide-react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  ALLOWANCE_STATUS_OPTIONS,
  type QualityRuleSection,
  type VolunteerDetailDefectItem,
  type VolunteerPiiRevealResponse,
} from "../../../shared/contracts.ts";
import type { PortalApiClient } from "../../api/portal-api-client.ts";
import { formatBangkokTimestamp } from "../../lib/formatters.ts";
import { useDialogFocusTrap } from "../../lib/use-dialog-focus-trap.ts";
import { PortalErrorAlert } from "../PortalErrorAlert.tsx";
import { CopyValueButton, DefectReasonList } from "./VolunteerDetailPrimitives.tsx";
import {
  VOLUNTEER_DETAIL_TABS,
  VolunteerDetailSections,
  type VolunteerDetailTabId,
} from "./VolunteerDetailSections.tsx";
import {
  VolunteerRetirementPanel,
  type RetirementPanelHandle,
} from "./VolunteerRetirementPanel.tsx";
import {
  TRACKING_NOTES_HEADING_ID,
  VolunteerTrackingNotesPanel,
  type TrackingNotesPanelHandle,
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

export interface VolunteerDrawerSequenceNavigation {
  currentIndex: number;
  totalInPage: number;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}

interface VolunteerDetailDrawerProps {
  osmId: string;
  fallbackName?: string;
  apiClient: PortalApiClient;
  navigation?: VolunteerDrawerSequenceNavigation;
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
  navigation,
  onClose,
  onDiscard,
  onResume,
  setCloseGuard,
}: VolunteerDetailDrawerProps) {
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const piiConfirmRef = useRef<HTMLDivElement | null>(null);
  const piiToggleButtonRef = useRef<HTMLButtonElement | null>(null);
  const notesPanelRef = useRef<TrackingNotesPanelHandle | null>(null);
  const retirementPanelRef = useRef<RetirementPanelHandle | null>(null);
  const [activeTab, setActiveTab] = useState<VolunteerDetailTabId>("general_family");
  const [defectDestination, setDefectDestination] = useState<{ fieldName: string } | null>(null);
  const [resolvedExpanded, setResolvedExpanded] = useState(false);
  const [revealedPii, setRevealedPii] = useState<VolunteerPiiRevealResponse | null>(null);
  const [confirmingPiiReveal, setConfirmingPiiReveal] = useState(false);
  const [isRevealing, setIsRevealing] = useState(false);
  const [revealError, setRevealError] = useState<unknown>(null);
  const [hasUnsavedNote, setHasUnsavedNote] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [returnFocusTo, setReturnFocusTo] = useState<HTMLElement | null>(null);
  const [pendingStepAction, setPendingStepAction] = useState<"prev" | "next" | null>(null);

  const handleContinueWriting = useCallback(() => {
    setPendingStepAction(null);
    onResume(() => setReturnFocusTo(null));
  }, [onResume]);

  const requestSequenceStep = useCallback(
    (direction: "prev" | "next") => {
      if (!navigation) {
        return;
      }
      if (direction === "prev" && !navigation.hasPrev) {
        return;
      }
      if (direction === "next" && !navigation.hasNext) {
        return;
      }
      if (hasUnsavedNote) {
        const active = document.activeElement;
        const target =
          active instanceof HTMLElement && drawerRef.current?.contains(active)
            ? active
            : closeButtonRef.current;
        setPendingStepAction(direction);
        setReturnFocusTo((previous) => previous ?? target);
        return;
      }
      if (direction === "prev") {
        navigation.onPrev();
      } else {
        navigation.onNext();
      }
    },
    [navigation, hasUnsavedNote],
  );

  const handleConfirmDiscard = useCallback(() => {
    const step = pendingStepAction;
    setPendingStepAction(null);
    if (step === "prev") {
      navigation?.onPrev();
      return;
    }
    if (step === "next") {
      navigation?.onNext();
      return;
    }
    onDiscard();
  }, [pendingStepAction, navigation, onDiscard]);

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
    // Drop the profile on close: each opening must reach the Worker, which records the Profile View.
    gcTime: 0,
  });

  async function confirmPiiReveal() {
    if (isRevealing) {
      return;
    }
    setIsRevealing(true);
    setRevealError(null);
    try {
      // Keep the audited response in the mounted drawer only, outside the shared query cache.
      setRevealedPii(await apiClient.revealVolunteerPii(osmId));
      setConfirmingPiiReveal(false);
    } catch (error) {
      setRevealError(error);
    } finally {
      setIsRevealing(false);
    }
  }

  function handleTogglePiiClick() {
    if (isRevealing) {
      return;
    }
    if (revealedPii) {
      setRevealedPii(null);
      setConfirmingPiiReveal(false);
      return;
    }
    setRevealError(null);
    setConfirmingPiiReveal((prev) => !prev);
  }

  useDialogFocusTrap({
    containerRef: drawerRef,
    initialFocusRef: closeButtonRef,
    returnFocusTo: null,
    onEscape: () => {
      if (confirmingPiiReveal) {
        setConfirmingPiiReveal(false);
        piiToggleButtonRef.current?.focus();
        return;
      }
      if (notesPanelRef.current?.dismissNumberWarning()) {
        return;
      }
      if (retirementPanelRef.current?.dismissForm()) {
        return;
      }
      onClose();
    },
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

  useLayoutEffect(() => {
    if (!confirmingPiiReveal || revealedPii) {
      return;
    }
    const target = piiConfirmRef.current;
    target?.scrollIntoView?.({ block: "nearest" });
    target?.focus?.({ preventScroll: true });
  }, [confirmingPiiReveal, revealedPii]);

  const headerTitle = detail?.fullName || fallbackName || "รายละเอียดระเบียน อสม.";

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
        aria-describedby={detail ? "volunteer-drawer-subtitle" : undefined}
        tabIndex={-1}
        aria-hidden={returnFocusTo !== null || undefined}
        inert={returnFocusTo !== null}
        onKeyDown={(event) => {
          if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || returnFocusTo) {
            return;
          }
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            requestSequenceStep("prev");
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            requestSequenceStep("next");
          }
        }}
        className="flex h-full w-full flex-col bg-card shadow-[var(--shadow-drawer)] md:max-w-3xl"
      >
        {/* Sticky Drawer Header — compact 2-row bar */}
        <header className="sticky top-0 z-10 border-b border-border bg-card px-5 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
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
                  ) : detail.severity === "NOT_CHECKED" ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      <CircleMinus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="font-mono font-semibold">NOT_CHECKED</span>
                      <span>· ไม่ตรวจคุณภาพ</span>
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    id="volunteer-drawer-subtitle"
                    className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground"
                  >
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <span>รหัส อสม.: {detail.osmCode ?? "—"}</span>
                      {detail.osmCode ? (
                        <CopyValueButton value={detail.osmCode} label="รหัส อสม." />
                      ) : null}
                    </span>
                    <span>
                      {detail.address.subdistrictNameTh
                        ? `ต.${detail.address.subdistrictNameTh}`
                        : "ไม่ระบุตำบล"}
                      {detail.address.villageNo
                        ? ` หมู่ ${detail.address.villageNo.replace(/^0+(?=\d)/, "")}`
                        : ""}
                    </span>
                    {revealedPii ? (
                      <span className="inline-flex items-center gap-1 rounded border border-paused-border bg-paused-bg px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-paused-fg">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{revealedPii.citizenId ?? "—"}</span>
                      </span>
                    ) : detail.general.citizenIdMasked ? (
                      <span className="inline-flex items-center gap-1 rounded border border-border bg-muted px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-foreground">
                        <LockKeyhole
                          className="h-3.5 w-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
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
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-primary/35 bg-primary-soft px-2.5 py-1 text-xs font-medium text-primary-hover transition-colors duration-150 hover:border-primary hover:bg-primary-soft/80 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      <StickyNote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ไปยังบันทึกติดตามงาน
                    </button>
                    <button
                      ref={piiToggleButtonRef}
                      type="button"
                      aria-pressed={Boolean(revealedPii)}
                      aria-expanded={revealedPii ? undefined : confirmingPiiReveal}
                      aria-controls={revealedPii ? undefined : "pii-reveal-scope-confirm"}
                      aria-disabled={isRevealing}
                      onClick={handleTogglePiiClick}
                      className={`inline-flex min-h-10 items-center gap-1.5 rounded-md border px-2.5 py-1 text-left text-xs font-medium transition-colors duration-150 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                        revealedPii
                          ? "border-paused-border bg-paused-bg text-paused-fg hover:bg-warning-bg"
                          : "border-input bg-card text-foreground hover:bg-muted"
                      }`}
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
                            : "แสดงข้อมูลเต็ม (บันทึก Audit)"}
                      </span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {navigation && navigation.totalInPage > 1 && navigation.currentIndex >= 0 ? (
                <div
                  role="group"
                  aria-label="เลื่อนดูรายชื่อ อสม. ในหน้านี้"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-0.5"
                >
                  <button
                    type="button"
                    disabled={!navigation.hasPrev}
                    onClick={() => requestSequenceStep("prev")}
                    aria-label="อสม. คนก่อนหน้า (Alt+ลูกศรซ้าย)"
                    title="คนก่อนหน้า (Alt+←)"
                    className="inline-flex size-10 items-center justify-center rounded-md text-foreground transition-colors duration-150 hover:bg-card disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="px-1 font-mono text-xs font-medium tabular-nums text-muted-foreground">
                    {navigation.currentIndex + 1}/{navigation.totalInPage}
                  </span>
                  <button
                    type="button"
                    disabled={!navigation.hasNext}
                    onClick={() => requestSequenceStep("next")}
                    aria-label="อสม. คนถัดไป (Alt+ลูกศรขวา)"
                    title="คนถัดไป (Alt+→)"
                    className="inline-flex size-10 items-center justify-center rounded-md text-foreground transition-colors duration-150 hover:bg-card disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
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
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          {confirmingPiiReveal && !revealedPii ? (
            <div
              ref={piiConfirmRef}
              id="pii-reveal-scope-confirm"
              tabIndex={-1}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-paused-border bg-paused-bg px-3.5 py-2.5 text-xs text-paused-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
            >
              <p className="min-w-0 flex-1 leading-relaxed">
                <strong className="font-semibold">ยืนยันเปิดดูข้อมูลส่วนบุคคล:</strong> จะแสดงเลขบัตรประชาชน,
                เลขบัญชีธนาคาร, เลขบัตรคู่สมรส และเลขบัตรบุตรของรายนี้ พร้อมบันทึก{" "}
                <span className="font-mono font-semibold">Audit Log (PII_REVEAL)</span>{" "}
                และปิดบังอัตโนมัติเมื่อปิดหน้าต่าง
              </p>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={isRevealing}
                  onClick={() => setConfirmingPiiReveal(false)}
                  className="inline-flex min-h-9 items-center rounded-md border border-input bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={isRevealing}
                  onClick={() => void confirmPiiReveal()}
                  className="inline-flex min-h-9 items-center gap-1 rounded-md bg-paused-fg px-2.5 py-1 text-xs font-semibold text-white transition-colors duration-150 hover:opacity-90 disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{isRevealing ? "กำลังบันทึก Audit Log..." : "ยืนยันแสดงข้อมูลเต็ม"}</span>
                </button>
              </div>
            </div>
          ) : null}

          {revealedPii ? (
            <p
              role="status"
              className="flex items-center gap-1.5 rounded-lg border border-paused-border bg-paused-bg px-3 py-2 text-xs font-medium text-paused-fg"
            >
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>เปิดดูแล้ว · บันทึก Audit Log — ระบบจะปิดบังข้อมูลอีกครั้งเมื่อปิดโปรไฟล์</span>
            </p>
          ) : null}

          {revealError ? (
            <PortalErrorAlert
              variant="inline"
              error={revealError}
              fallbackMessage="ไม่สามารถเปิดดูข้อมูลเต็มได้"
            />
          ) : null}

          {detail?.presenceStatus === "MISSING_IN_SOURCE" ? (
            <div className="flex items-start gap-2 rounded-lg border border-missing-border bg-missing-bg px-3 py-2.5 text-xs text-missing-fg">
              <UserMinus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="leading-relaxed">
                <span className="font-mono font-semibold">MISSING_IN_SOURCE</span> —
                ไม่พบระเบียนนี้ในรายการปกติของ ThaiPHC ล่าสุด และ ThaiPHC ไม่ได้แจ้งว่าพ้นสภาพ ควรตรวจสอบใน
                ThaiPHC ระบบคงข้อมูลและบันทึกติดตามไว้เพื่อการตรวจสอบย้อนหลัง
              </p>
            </div>
          ) : null}
          {detail?.isBasicRecord ? (
            <div className="flex items-start gap-2 rounded-lg border border-border bg-muted px-3 py-2.5 text-xs text-foreground">
              <CircleMinus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="leading-relaxed">
                <span className="font-semibold">เก็บเฉพาะข้อมูลพื้นฐาน</span> เพราะพ้นสภาพก่อนเริ่มใช้พอร์ทัล
                ช่องที่ว่างไม่ใช่ข้อมูลที่ขาด พอร์ทัลไม่เก็บบัญชีธนาคาร สิทธิ์ค่าป่วยการ ครอบครัว ที่อยู่ ช่องทางติดต่อ
                และข้อมูลส่วนตัวอื่นของคนกลุ่มนี้
              </p>
            </div>
          ) : null}
          {detail?.retirement ? (
            <VolunteerRetirementPanel
              ref={retirementPanelRef}
              osmId={osmId}
              retirement={detail.retirement}
              apiClient={apiClient}
            />
          ) : null}
          {detailQuery.isPending ? (
            <div className="space-y-4" aria-busy="true">
              <div
                role="status"
                className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
              >
                <RefreshCw
                  className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <span>กำลังโหลดข้อมูลระเบียน อสม. ทั้ง 6 แท็บ...</span>
              </div>
              <div className="flex flex-wrap gap-1.5" aria-hidden="true">
                {Array.from({ length: 6 }, (_, index) => (
                  <div
                    key={index}
                    className="h-9 w-28 animate-pulse rounded-lg bg-muted motion-reduce:animate-none"
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" aria-hidden="true">
                {Array.from({ length: 8 }, (_, index) => (
                  <div
                    key={index}
                    className="h-16 animate-pulse rounded-lg border border-border bg-muted/40 p-3 motion-reduce:animate-none"
                  >
                    <div className="h-3 w-24 rounded bg-muted" />
                    <div className="mt-2 h-4 w-36 rounded bg-muted" />
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          {detailQuery.isError ? (
            <PortalErrorAlert
              heading={detail ? "ไม่สามารถอัปเดตข้อมูลระเบียน อสม." : "ไม่สามารถโหลดระเบียน อสม. ได้"}
              error={detailQuery.error}
              retryLabel="ลองใหม่"
              onRetry={() => void detailQuery.refetch()}
            />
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
                          <span className="font-mono text-xs tabular-nums">
                            ยืนยันเมื่อ {formatBangkokTimestamp(defect.resolvedAtUtc)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ) : null}

              {/* Compact Allowance & Bank Readiness Strip. A basic record holds neither. */}
              {(() => {
                if (detail.isBasicRecord) {
                  return null;
                }
                const sys = detail.allowanceAndSystem;
                const allowanceLabel =
                  ALLOWANCE_STATUS_OPTIONS.find((opt) => opt.code === sys.allowanceStatus)
                    ?.labelTh ?? sys.allowanceStatus;
                const bankDefectsCount =
                  (defectsByField.get("bank_id")?.length ?? 0) +
                  (defectsByField.get("bank_account_number")?.length ?? 0);
                const bankDisplay = sys.bankNameTh ?? sys.bankId ?? "ยังไม่ระบุธนาคาร";
                const accountSummary = !sys.hasBankAccountNumber
                  ? "ยังไม่มีเลขบัญชี"
                  : revealedPii
                    ? "เปิดดูเลขบัญชีเต็มแล้วในแท็บ 6"
                    : (sys.bankAccountNumberMasked ?? "มีเลขบัญชี (ปิดบัง)");

                return (
                  <section
                    aria-label="สรุปสิทธิ์ค่าป่วยการและบัญชีธนาคาร"
                    className={`flex flex-wrap items-center justify-between gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${
                      bankDefectsCount > 0
                        ? "border-critical-border bg-critical-bg/60 text-critical-fg"
                        : "border-border bg-muted/40 text-foreground"
                    }`}
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Landmark
                          className="h-3.5 w-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span>สิทธิ์ค่าป่วยการ: {allowanceLabel}</span>
                      </span>
                      <span className="text-muted-foreground">
                        ธนาคาร:{" "}
                        <strong className="font-medium text-foreground">{bankDisplay}</strong>
                      </span>
                      <span className="font-mono tabular-nums text-muted-foreground">
                        {accountSummary}
                      </span>
                    </div>
                    {activeTab !== "allowance_system" ? (
                      <button
                        type="button"
                        onClick={() => selectTab("allowance_system")}
                        className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md border border-input bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                      >
                        <span>ดูแท็บ 6 (ค่าป่วยการ/บัญชี)</span>
                        <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </button>
                    ) : null}
                  </section>
                );
              })()}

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
                    const itemCount =
                      tab.id === "official_positions"
                        ? detail.officialPositions.length
                        : tab.id === "special_skills"
                          ? detail.specialSkills.length
                          : tab.id === "club_positions"
                            ? detail.clubPositions.length
                            : tab.id === "trainings_elearning"
                              ? detail.trainings.length + detail.elearning.courses.length
                              : null;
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
                        {itemCount !== null ? (
                          <span className="font-mono text-xs tabular-nums text-muted-foreground">
                            ({itemCount})
                          </span>
                        ) : null}
                        {defectCount > 0 ? (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-xs font-semibold leading-none tabular-nums ${
                              tabDefectMeta?.hasCritical
                                ? "border-critical-border bg-critical-bg text-critical-fg"
                                : "border-warning-border bg-warning-bg text-warning-fg"
                            }`}
                          >
                            {tabDefectMeta?.hasCritical ? (
                              <OctagonAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                            ) : (
                              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            )}
                            <span className="sr-only">
                              {tabDefectMeta?.hasCritical ? ", ข้อบกพร่องสำคัญ " : ", ข้อสังเกต "}
                            </span>
                            {defectCount}
                            <span className="sr-only"> รายการ</span>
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
                ref={notesPanelRef}
                osmId={detail.osmId}
                bankAccountMasked={detail.allowanceAndSystem.bankAccountNumberMasked}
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
          onDiscard={handleConfirmDiscard}
        />
      ) : null}
    </div>
  );
}
