import { AlertTriangle, RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";

interface FullRefreshConfirmDialogProps {
  open: boolean;
  confirmDisabled: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function FullRefreshConfirmDialog({
  open,
  confirmDisabled,
  onCancel,
  onConfirm,
}: FullRefreshConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    cancelButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
        return;
      }

      if (event.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        );
        if (focusables.length === 0) {
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!active || active === first || !dialogRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !dialogRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="full-refresh-dialog-title"
        className="max-h-full w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-4 shadow-lg sm:p-6"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-fg" aria-hidden="true" />
          <div className="space-y-2">
            <h3 id="full-refresh-dialog-title" className="text-base font-semibold text-foreground">
              ยืนยันการทำ Full Refresh ทั้งอำเภอสอง
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              ระบบจะบังคับดึงข้อมูลระเบียน อสม. 6 แท็บใหม่ทุกคนใน{" "}
              <span className="font-mono font-medium text-foreground">
                จ.แพร่ (54) / อ.สอง (5406)
              </span>{" "}
              พร้อมอัปเดต Profile Lookup 11 ชุด ใช้เวลาประมาณ 2.5–3.5 นาที และสามารถกดพักชั่วคราว (Pause)
              ได้ทุกเมื่อโดยไม่สูญเสียข้อมูล
            </p>
          </div>
        </div>

        {confirmDisabled ? (
          <p role="status" className="mt-3 text-sm leading-normal text-paused-fg">
            ยังเริ่ม Full Refresh ไม่ได้ ปิดหน้าต่างนี้เพื่อตรวจสอบสถานะ Manual Sync
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-lg border border-input bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={confirmDisabled}
            onClick={onConfirm}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>ยืนยันเริ่ม Full Refresh</span>
          </button>
        </div>
      </div>
    </div>
  );
}
