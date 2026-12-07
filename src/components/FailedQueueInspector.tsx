import { OctagonAlert, RotateCcw } from "lucide-react";
import type { SyncQueueFailureItem } from "../../shared/contracts.ts";
import { describePortalError, describePortalUnknownError } from "../lib/error-messages.ts";
import { formatNumber } from "../lib/formatters.ts";
import { PortalErrorAlert } from "./PortalErrorAlert.tsx";

interface FailedQueueInspectorProps {
  runId: string;
  failedCount?: number;
  modeDisplay: string;
  failures: readonly SyncQueueFailureItem[];
  isPending: boolean;
  errorMessage: string | null;
  error?: unknown;
  onReload: () => void;
  retryDisabled: boolean;
  hasPendingItems: boolean;
  onRetryFailed: () => void;
  formatTimestamp: (isoUtc: string | null) => string;
}

export function FailedQueueInspector({
  runId,
  failedCount,
  modeDisplay,
  failures,
  isPending,
  errorMessage,
  error,
  onReload,
  retryDisabled,
  hasPendingItems,
  onRetryFailed,
  formatTimestamp,
}: FailedQueueInspectorProps) {
  const errorAdvice =
    errorMessage !== null
      ? describePortalUnknownError(error ?? new Error(errorMessage), errorMessage)
      : null;

  return (
    <section
      aria-labelledby="failed-queue-heading"
      className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3 sm:p-4"
    >
      <div>
        <h3 id="failed-queue-heading" className="text-sm font-semibold text-foreground">
          รายการที่ดึงข้อมูลล้มเหลว
        </h3>
        <p className="mt-1 text-xs wrap-anywhere text-muted-foreground">
          <span className="font-mono">{runId}</span> · {modeDisplay}
        </p>
      </div>

      {!isPending &&
      errorMessage === null &&
      failedCount !== undefined &&
      failedCount > failures.length ? (
        <p className="font-mono text-xs tabular-nums text-muted-foreground">
          แสดง {formatNumber(failures.length)} จาก {formatNumber(failedCount)} รายการที่สรุปไว้
        </p>
      ) : null}
      {isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          กำลังโหลดรายการที่ล้มเหลว...
        </p>
      ) : errorAdvice !== null ? (
        <PortalErrorAlert
          heading="ไม่สามารถโหลดรายการที่ล้มเหลวได้"
          advice={errorAdvice}
          retryLabel="โหลดรายการที่ล้มเหลวอีกครั้ง"
          onRetry={onReload}
        />
      ) : failures.length === 0 ? (
        <p className="text-sm text-muted-foreground">ไม่พบรายการที่ค้างสถานะล้มเหลวในคิวของรอบนี้แล้ว</p>
      ) : (
        <>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {failures.map((item) => {
              const advice = describePortalError(item.lastErrorCode);
              return (
                <li
                  key={item.osmId}
                  className="grid gap-2 p-3 text-xs md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-start"
                >
                  <div className="space-y-1 wrap-anywhere">
                    <p className="font-medium text-foreground">
                      {item.volunteerName ?? "ยังไม่เคยบันทึกระเบียนในพอร์ทัล"}
                    </p>
                    <p className="font-mono text-muted-foreground">
                      รหัสอ้างอิง {item.osmId}
                      {item.osmCode ? ` · รหัส อสม. ${item.osmCode}` : null}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex max-w-full items-center gap-1 rounded border border-critical-border bg-critical-bg px-2 py-0.5 font-mono font-semibold wrap-anywhere text-critical-fg">
                        <OctagonAlert className="size-3 shrink-0" aria-hidden="true" />
                        <span>{item.lastErrorCode}</span>
                      </span>
                      <span className="font-medium text-foreground">{advice.titleTh}</span>
                    </div>
                    <p className="text-muted-foreground">{advice.guidanceTh}</p>
                    <p className="font-mono tabular-nums text-muted-foreground">
                      ลองแล้ว {formatNumber(item.attempts)} ครั้ง · ล่าสุด{" "}
                      {formatTimestamp(item.processedAtUtc)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          {hasPendingItems ? (
            <p className="text-sm text-muted-foreground">
              ระบบจะจัดคิวใหม่เฉพาะรายการที่ล้มเหลว และประมวลผลร่วมกับรายการที่ยังรอซิงก์ในรอบนี้
            </p>
          ) : null}
          <button
            type="button"
            disabled={retryDisabled}
            onClick={onRetryFailed}
            className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border border-critical-border bg-critical-bg px-3 py-2 text-left text-sm font-medium text-critical-fg hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
            ลองใหม่เฉพาะรายการที่ล้มเหลว (Retry Failed)
          </button>
        </>
      )}
    </section>
  );
}
