import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Layers,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Table2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  FullAuditExportLayout,
  VolunteerExportFilters,
  VolunteerExportMode,
} from "../../../shared/contracts.ts";
import type { PortalApiClient } from "../../api/portal-api-client.ts";
import { triggerBlobDownload } from "../../lib/blob-download.ts";
import { formatNumber } from "../../lib/formatters.ts";
import { useDialogFocusTrap } from "../../lib/use-dialog-focus-trap.ts";
import { PortalErrorAlert } from "../PortalErrorAlert.tsx";

export interface DualModeExportModalProps {
  apiClient: PortalApiClient;
  filters: VolunteerExportFilters;
  estimatedCount: number | null;
  isCountRefreshing?: boolean;
  onRetryCount: () => void;
  scopeLabels: readonly string[];
  returnFocusTo: HTMLElement | null;
  onClose: () => void;
}

type ExportPhase =
  | { status: "idle" }
  | { status: "fetching" }
  | { status: "building" }
  | { status: "done"; filename: string; rowCount: number }
  | { status: "error"; error: unknown };

export function DualModeExportModal({
  apiClient,
  filters,
  estimatedCount,
  isCountRefreshing = false,
  onRetryCount,
  scopeLabels,
  returnFocusTo,
  onClose,
}: DualModeExportModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const mountedRef = useRef(true);

  const [mode, setMode] = useState<VolunteerExportMode>("safe");
  const [fullLayout, setFullLayout] = useState<FullAuditExportLayout>("multi_sheet");
  const [fullAuditConfirmed, setFullAuditConfirmed] = useState(false);
  const [phase, setPhase] = useState<ExportPhase>({ status: "idle" });

  const isBusy = phase.status === "fetching" || phase.status === "building";
  const canExport =
    !isBusy &&
    !isCountRefreshing &&
    estimatedCount !== null &&
    estimatedCount > 0 &&
    (mode === "safe" || fullAuditConfirmed);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useDialogFocusTrap({
    containerRef: dialogRef,
    initialFocusRef: closeButtonRef,
    returnFocusTo,
    onEscape: onClose,
    escapeDisabled: isBusy,
  });

  async function handleExport() {
    if (!canExport) {
      return;
    }
    dialogRef.current?.focus();
    setPhase({ status: "fetching" });
    try {
      const payload = await apiClient.exportVolunteers(mode, filters);
      if (!mountedRef.current) {
        return;
      }
      setPhase({ status: "building" });

      // Code-split client-side .xlsx generation so initial SPA load pays zero workbook bundle cost
      const { buildExportFilename, buildFullAuditWorkbookBlob, buildSafeHandoffWorkbookBlob } =
        await import("../../lib/excel-export.ts");

      const blob =
        payload.mode === "safe"
          ? await buildSafeHandoffWorkbookBlob(payload)
          : await buildFullAuditWorkbookBlob(payload, fullLayout);

      if (!mountedRef.current) {
        return;
      }

      const filename = buildExportFilename(
        payload.mode,
        fullLayout,
        payload.appliedFilters,
        payload.exportedAtUtc,
      );
      triggerBlobDownload(blob, filename);
      setPhase({ status: "done", filename, rowCount: payload.total });
    } catch (error) {
      if (!mountedRef.current) {
        return;
      }
      setPhase({ status: "error", error });
    }
  }

  const scopeSummary = (
    <section
      aria-label="ขอบเขตข้อมูลที่จะส่งออก"
      className="rounded-lg border border-border bg-muted/50 px-3.5 py-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">ขอบเขตข้อมูลตามตัวกรองปัจจุบัน</span>
        <span
          id="dual-mode-export-count"
          role="status"
          className="rounded border border-primary/25 bg-primary-soft px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-primary-hover"
        >
          {isCountRefreshing
            ? "กำลังอัปเดตจำนวน…"
            : estimatedCount === null
              ? "ไม่สามารถโหลดจำนวน อสม. ได้"
              : `${formatNumber(estimatedCount)} คน`}
        </span>
      </div>
      <div id="dual-mode-export-filters" className="mt-2 flex flex-wrap gap-1.5">
        {scopeLabels.map((label) => (
          <span
            key={label}
            className="min-w-0 rounded border border-border bg-card px-2 py-0.5 text-xs wrap-anywhere text-foreground"
          >
            {label}
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">รวมผลลัพธ์ทุกหน้าที่ตรงกับตัวกรอง</p>
      {estimatedCount === 0 && !isCountRefreshing ? (
        <p className="mt-1.5 text-xs font-medium text-warning-fg">
          ไม่พบรายชื่อ อสม. ที่ตรงกับตัวกรองปัจจุบัน กรุณาปิดหน้าต่างนี้และปรับตัวกรองก่อนส่งออก
        </p>
      ) : null}
      {estimatedCount === null && !isCountRefreshing ? (
        <button
          type="button"
          onClick={() => {
            closeButtonRef.current?.focus();
            onRetryCount();
          }}
          className="mt-2 min-h-11 rounded-lg border border-input bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          ลองโหลดจำนวนอีกครั้ง
        </button>
      ) : null}
    </section>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dual-mode-export-title"
        aria-describedby="dual-mode-export-subtitle"
        tabIndex={-1}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        {/* Modal Header */}
        <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <h2
                id="dual-mode-export-title"
                className="text-base font-semibold tracking-tight text-foreground"
              >
                ส่งออกไฟล์ Excel (.xlsx)
              </h2>
            </div>
            <p
              id="dual-mode-export-subtitle"
              className="text-xs leading-relaxed text-muted-foreground"
            >
              ระบบบันทึกประวัติการส่งออกใน Audit Log
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            disabled={isBusy}
            aria-label="ปิดหน้าต่างส่งออก Excel"
            onClick={onClose}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-input bg-card text-foreground transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {scopeSummary}

          {/* Two Unmistakable Export Mode Cards */}
          <fieldset disabled={isBusy} className="space-y-3">
            <legend className="text-xs font-semibold text-foreground">
              เลือกโหมดส่งออก (Export Privacy Mode)
            </legend>

            {/* Mode 1: Safe Handoff Export (Recommended Default) */}
            <label
              className={`block cursor-pointer rounded-xl border-2 p-4 transition-colors duration-150 motion-reduce:transition-none ${
                mode === "safe"
                  ? "border-primary bg-primary-soft/60"
                  : "border-border bg-card hover:border-primary/40 hover:bg-muted/30"
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  name="export-mode"
                  value="safe"
                  checked={mode === "safe"}
                  onChange={() => {
                    setMode("safe");
                    setFullAuditConfirmed(false);
                    setPhase({ status: "idle" });
                  }}
                  className="mt-1 h-4 w-4 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded border border-primary/30 bg-primary-soft px-2 py-0.5 font-mono text-xs font-semibold text-primary-hover">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      SAFE_EXPORT
                    </span>
                    <span className="text-sm font-semibold text-foreground">
                      Safe Handoff Export
                    </span>
                    <span className="rounded bg-primary px-1.5 py-0.5 text-xs font-medium text-primary-foreground">
                      แนะนำ
                    </span>
                  </div>
                  <p className="text-xs font-medium text-primary-hover">ผู้รับ รพ.สต.</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    ประกอบด้วย: ชื่อ-สกุล, รหัส อสม., เลขบัตรประชาชนแบบ Mask, ตำบล/หมู่ที่/ชื่อหมู่บ้าน, หน่วยบริการ,
                    จำนวน Critical/Warning, สรุปรายการฟิลด์ที่ขาด/ไม่ถูกต้องเป็นภาษาไทย และบันทึกติดตามล่าสุด
                  </p>
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-hover">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>ไม่รวมเลขบัตรเต็ม เลขบัญชีธนาคาร คู่สมรส และบุตร</span>
                  </p>
                </div>
              </div>
            </label>

            {/* Mode 2: Full Audit Export (High-Sensitivity Crimson Callout) */}
            <div
              className={`rounded-xl border-2 p-4 transition-colors duration-150 motion-reduce:transition-none ${
                mode === "full"
                  ? "border-critical-border bg-critical-bg/70"
                  : "border-border bg-card hover:border-critical-border/70 hover:bg-critical-bg/20"
              }`}
            >
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="radio"
                  name="export-mode"
                  value="full"
                  checked={mode === "full"}
                  onChange={() => {
                    setMode("full");
                    setPhase({ status: "idle" });
                  }}
                  className="mt-1 h-4 w-4 accent-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded border border-critical-border bg-critical-bg px-2 py-0.5 font-mono text-xs font-semibold text-critical-fg">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      FULL_EXPORT
                    </span>
                    <span className="text-sm font-semibold text-foreground">
                      Full Audit Export — ฉบับเต็มสำหรับ สสอ.
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    มีเลขบัตรประชาชนเต็ม, เบอร์โทร, เลขบัญชีธนาคาร, ข้อมูลคู่สมรสและบุตร
                    รวมถึงประวัติตำแหน่งและความชำนาญทั้งหมด สำหรับใช้ตรวจสอบภายใน สสอ. เท่านั้น
                  </p>
                </div>
              </label>

              {/* Sub-options for Full Audit Export layout */}
              {mode === "full" ? (
                <fieldset className="mt-3 space-y-2">
                  <legend className="mb-2 text-xs font-semibold text-critical-fg">
                    รูปแบบไฟล์ฉบับเต็ม
                  </legend>
                  <label
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-xs transition-colors duration-150 motion-reduce:transition-none ${
                      fullLayout === "multi_sheet"
                        ? "border-critical-border bg-critical-bg/40"
                        : "border-border bg-card hover:bg-muted/40"
                    }`}
                  >
                    <input
                      type="radio"
                      name="full-audit-layout"
                      value="multi_sheet"
                      checked={fullLayout === "multi_sheet"}
                      onChange={() => {
                        setFullLayout("multi_sheet");
                        setPhase({ status: "idle" });
                      }}
                      className="mt-0.5 h-3.5 w-3.5 accent-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    />
                    <span className="flex-1 leading-relaxed text-foreground">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Layers
                          className="h-3.5 w-3.5 shrink-0 text-critical-fg"
                          aria-hidden="true"
                        />
                        Volunteer Profile ครบทั้ง 6 ส่วน (8 ชีต)
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                        แยกข้อมูลแต่ละส่วนและรายการ Quality Defect เป็นชีต
                      </span>
                    </span>
                  </label>
                  <label
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-xs transition-colors duration-150 motion-reduce:transition-none ${
                      fullLayout === "audit_sheet"
                        ? "border-critical-border bg-critical-bg/40"
                        : "border-border bg-card hover:bg-muted/40"
                    }`}
                  >
                    <input
                      type="radio"
                      name="full-audit-layout"
                      value="audit_sheet"
                      checked={fullLayout === "audit_sheet"}
                      onChange={() => {
                        setFullLayout("audit_sheet");
                        setPhase({ status: "idle" });
                      }}
                      className="mt-0.5 h-3.5 w-3.5 accent-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    />
                    <span className="flex-1 leading-relaxed text-foreground">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Table2
                          className="h-3.5 w-3.5 shrink-0 text-critical-fg"
                          aria-hidden="true"
                        />
                        ตารางตรวจสอบฉบับเต็ม (1 ชีต)
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                        รวมข้อมูลหลัก เลขบัตรเต็ม เลขบัญชีธนาคาร สรุปฟิลด์ที่ขาด และบันทึกติดตามไว้ในชีตเดียว
                      </span>
                    </span>
                  </label>
                </fieldset>
              ) : null}
            </div>
          </fieldset>
        </div>

        <footer className="space-y-2.5 border-t border-border bg-muted/30 px-4 py-3 sm:px-5">
          {mode === "full" ? (
            <div
              id="full-audit-confirmation"
              className="space-y-2 rounded-lg border border-critical-border bg-critical-bg px-3 py-2.5 text-xs leading-relaxed text-critical-fg"
            >
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold">ผู้รับ District Operator (สสอ.)</p>
                  <p>
                    ข้อมูลส่วนบุคคลอ่อนไหว ใช้ตรวจสอบภายใน สสอ. ระบบบันทึกลง{" "}
                    <span className="font-semibold">Audit Log (EXPORT_FULL)</span>
                  </p>
                </div>
              </div>
              <label className="flex cursor-pointer items-start gap-2 rounded-md border border-critical-border/70 bg-card/80 px-2.5 py-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={fullAuditConfirmed}
                  disabled={isBusy}
                  onChange={(event) => setFullAuditConfirmed(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
                <span>ยืนยันว่าไฟล์ฉบับเต็มนี้ใช้ตรวจสอบภายใน สสอ. เท่านั้น และจะไม่ส่งต่อออกนอกหน่วยงาน</span>
              </label>
            </div>
          ) : null}
          {phase.status === "fetching" || phase.status === "building" ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-info-border bg-info-bg px-3.5 py-2.5 text-xs font-medium text-info-fg"
            >
              <RefreshCw
                className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>
                {phase.status === "fetching"
                  ? "กำลังดึงข้อมูลตามตัวกรองและบันทึก Audit Log..."
                  : "กำลังสร้างไฟล์ .xlsx ในเบราว์เซอร์..."}
              </span>
            </div>
          ) : phase.status === "done" ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-clean-border bg-clean-bg px-3.5 py-2.5 text-xs text-clean-fg"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold">
                  ดาวน์โหลดไฟล์สำเร็จ ({formatNumber(phase.rowCount)} รายการ)
                </p>
                <p className="mt-0.5 font-mono text-xs wrap-anywhere">{phase.filename}</p>
              </div>
            </div>
          ) : phase.status === "error" ? (
            <PortalErrorAlert
              variant="inline"
              error={phase.error}
              fallbackMessage="ไม่สามารถสร้างไฟล์ Excel ได้ กรุณาลองใหม่อีกครั้ง"
            />
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className={`min-h-11 rounded-lg px-4 py-2 text-xs font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                phase.status === "done"
                  ? "bg-primary font-semibold text-primary-foreground hover:bg-primary-hover"
                  : "border border-input bg-card text-foreground hover:bg-muted"
              }`}
            >
              ปิด
            </button>

            <button
              type="button"
              disabled={!canExport}
              aria-describedby={
                mode === "full"
                  ? "full-audit-confirmation dual-mode-export-count dual-mode-export-filters"
                  : undefined
              }
              onClick={() => void handleExport()}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                phase.status === "done"
                  ? "border border-input bg-card text-foreground hover:bg-muted"
                  : mode === "safe"
                    ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                    : "bg-destructive text-destructive-foreground hover:bg-destructive/90"
              }`}
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {mode === "safe"
                  ? "ดาวน์โหลด Safe Handoff (.xlsx)"
                  : "ยืนยันดาวน์โหลด Full Audit Export (.xlsx)"}
              </span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
