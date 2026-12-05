import { Clock, OctagonAlert, RotateCcw } from "lucide-react";
import type { SyncQueueFailureItem } from "../../shared/contracts.ts";

interface FailedQueueInspectorProps {
  runId: string;
  failedCount?: number;
  modeDisplay: string;
  failures: readonly SyncQueueFailureItem[];
  isPending: boolean;
  errorMessage: string | null;
  retryDisabled: boolean;
  onRetryFailed: (runId: string) => void;
  formatTimestamp: (isoUtc: string | null) => string;
}

export function FailedQueueInspector({
  runId,
  failedCount,
  modeDisplay,
  failures,
  isPending,
  errorMessage,
  retryDisabled,
  onRetryFailed,
  formatTimestamp,
}: FailedQueueInspectorProps) {
  return (
    <section
      aria-labelledby="failed-queue-heading"
      className="rounded-xl border border-critical-border bg-card p-5 shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <OctagonAlert className="h-4 w-4 shrink-0 text-critical-fg" aria-hidden="true" />
            <h2 id="failed-queue-heading" className="text-base font-semibold text-foreground">
              รายการที่ดึงข้อมูลล้มเหลว (Failed Queue Items Inspector)
            </h2>
            {failedCount !== undefined ? (
              <span className="rounded border border-critical-border bg-critical-bg px-2 py-0.5 font-mono text-xs font-semibold text-critical-fg tabular-nums">
                {failedCount.toLocaleString("en-US")} รายการ
              </span>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            รอบซิงก์: <span className="font-mono text-foreground">{runId}</span> · โหมด:{" "}
            <span className="font-mono text-foreground">{modeDisplay}</span> ·
            ข้อผิดพลาดรายบุคคลไม่หยุดชุดซิงก์อื่น และสามารถสั่งลองใหม่เฉพาะรายการที่ล้มเหลวได้
          </p>
        </div>

        {failedCount !== undefined && failedCount > 0 ? (
          <button
            type="button"
            disabled={retryDisabled}
            onClick={() => onRetryFailed(runId)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-critical-border bg-critical-bg px-3.5 py-2 text-xs font-medium text-critical-fg transition-colors duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>ลองใหม่เฉพาะรายการที่ล้มเหลว (Retry Failed)</span>
          </button>
        ) : null}
      </div>

      {isPending ? (
        <div role="status" className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>กำลังโหลดรายการที่ล้มเหลว...</span>
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-critical-border bg-critical-bg p-3 text-xs text-critical-fg"
        >
          ไม่สามารถโหลดรายการที่ล้มเหลวได้: {errorMessage}
        </div>
      ) : failures.length === 0 ? (
        <p className="mt-4 text-xs text-muted-foreground">
          ไม่พบรายการที่ค้างสถานะล้มเหลวในคิวของรอบนี้แล้ว
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2">รหัสระเบียน (osm_id)</th>
                <th className="px-3 py-2">ชื่อ อสม. / รหัส อสม.</th>
                <th className="px-3 py-2 text-right">จำนวนครั้ง (Attempts)</th>
                <th className="px-3 py-2">รหัสข้อผิดพลาด (Diagnostic Code)</th>
                <th className="px-3 py-2 text-right">เวลาล่าสุด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {failures.map((item) => (
                <tr key={`${item.runId}:${item.osmId}`}>
                  <td className="px-3 py-2 font-mono text-xs text-foreground">{item.osmId}</td>
                  <td className="px-3 py-2 text-xs leading-snug text-foreground">
                    <div>{item.volunteerName ?? "ยังไม่เคยบันทึกระเบียนใน D1"}</div>
                    {item.osmCode ? (
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {item.osmCode}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-xs text-foreground tabular-nums">
                    {item.attempts}
                  </td>
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-1 rounded border border-critical-border bg-critical-bg px-2 py-0.5 font-mono text-xs font-semibold text-critical-fg">
                      <OctagonAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {item.lastErrorCode}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                    {formatTimestamp(item.processedAtUtc)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
