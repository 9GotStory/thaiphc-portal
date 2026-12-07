import { PauseCircle } from "lucide-react";
import { useRef } from "react";
import { useDialogFocusTrap } from "../lib/use-dialog-focus-trap.ts";

export interface SyncLeaveGuardDialogProps {
  isPausingForLogout?: boolean;
  onStay: () => void;
  onPauseAndLeave: () => void;
  returnFocusTo: HTMLElement | null;
}

export function SyncLeaveGuardDialog({
  isPausingForLogout = false,
  onStay,
  onPauseAndLeave,
  returnFocusTo,
}: SyncLeaveGuardDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const stayButtonRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocusTrap({
    containerRef: dialogRef,
    initialFocusRef: stayButtonRef,
    returnFocusTo,
    onEscape: onStay,
    escapeDisabled: isPausingForLogout,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isPausingForLogout) {
          onStay();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-leave-guard-title"
        aria-describedby="sync-leave-guard-description"
        tabIndex={-1}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-paused-border bg-card p-5 shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-paused-bg text-paused-fg">
            <PauseCircle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-1.5">
            <h2 id="sync-leave-guard-title" className="text-base font-semibold text-foreground">
              กำลังซิงก์ข้อมูลจาก ThaiPHC
            </h2>
            <p
              id="sync-leave-guard-description"
              className="text-sm leading-relaxed text-muted-foreground"
            >
              หากออกจากหน้าซิงก์ตอนนี้ ระบบจะส่งคำสั่งพักรอบซิงก์ (Pause) หลังจบชุดปัจจุบันเพื่อป้องกันการล็อกค้าง
              คุณสามารถกลับมาทำต่อจาก Sync Queue ได้ภายหลัง
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            ref={stayButtonRef}
            type="button"
            disabled={isPausingForLogout}
            onClick={onStay}
            className="inline-flex min-h-11 items-center rounded-lg border border-input bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            อยู่หน้าซิงก์ต่อ
          </button>
          <button
            type="button"
            disabled={isPausingForLogout}
            onClick={onPauseAndLeave}
            className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {isPausingForLogout ? "กำลังพักรอบซิงก์ก่อนสลับบัญชี..." : "พักการซิงก์และเปลี่ยนหน้า"}
          </button>
        </div>
      </div>
    </div>
  );
}
