import { useMutation } from "@tanstack/react-query";
import { Activity, CheckCircle2, OctagonAlert, RefreshCw } from "lucide-react";
import type { Gate0ProbeReport } from "../../shared/contracts.ts";
import { PortalApiError, type PortalApiClient } from "../api/portal-api-client.ts";

interface Gate0ProbePanelProps {
  apiClient: PortalApiClient;
}

interface DiagnosticMetricRow {
  label: string;
  value: string;
}

function StepStatusBadge({ ok, code }: { ok: boolean; code: string | null }) {
  if (ok) {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-clean-border bg-clean-bg px-2 py-0.5 text-xs font-medium text-clean-fg">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="font-mono">PASS</span>
        <span>ผ่าน</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-critical-border bg-critical-bg px-2 py-0.5 text-xs font-medium text-critical-fg">
      <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="font-mono wrap-anywhere">{code ?? "FAIL"}</span>
      <span>ไม่ผ่าน</span>
    </span>
  );
}

function DiagnosticStepCard({
  title,
  ok,
  errorCode,
  rows,
}: {
  title: string;
  ok: boolean;
  errorCode: string | null;
  rows: DiagnosticMetricRow[];
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <StepStatusBadge ok={ok} code={errorCode} />
      </div>
      <dl className="mt-2 space-y-1 text-xs wrap-anywhere text-muted-foreground">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
            <dt>{row.label}</dt>
            <dd className="font-mono text-foreground tabular-nums">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ProbeReportView({ report }: { report: Gate0ProbeReport }) {
  const isPass = report.overallStatus === "PASS";
  const schema = report.steps.singleProfile.schemaChecks;

  return (
    <div className="mt-4 space-y-3 rounded-lg border border-border bg-background p-3 sm:p-4">
      <h3 className="text-sm font-semibold text-foreground">ผลตรวจ Gate 0</h3>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs font-semibold ${
              isPass
                ? "border-clean-border bg-clean-bg text-clean-fg"
                : "border-critical-border bg-critical-bg text-critical-fg"
            }`}
          >
            {isPass ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <OctagonAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{report.goNoGoRecommendation}</span>
            <span className="font-sans font-medium">
              ({isPass ? "ผ่านเกณฑ์ Gate 0" : "ยังไม่ผ่านเกณฑ์ Gate 0"})
            </span>
          </span>
          <span className="rounded border border-border bg-card px-2 py-0.5 font-mono text-xs text-muted-foreground tabular-nums">
            {report.totalLatencyMs.toLocaleString("en-US")} ms · {report.subrequestCount}{" "}
            subrequests
          </span>
        </div>
        <time
          dateTime={report.executedAtUtc}
          className="font-mono text-xs wrap-anywhere text-muted-foreground"
        >
          {report.executedAtUtc}
        </time>
      </div>

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
        <DiagnosticStepCard
          title="เข้าสู่ระบบ ThaiPHC"
          ok={report.steps.login.ok}
          errorCode={report.steps.login.errorCode}
          rows={[
            { label: "HTTP Status", value: String(report.steps.login.httpStatus ?? "—") },
            { label: "Latency", value: `${report.steps.login.latencyMs} ms` },
            {
              label: "Token TTL",
              value:
                report.steps.login.expiresInSeconds !== null
                  ? `${report.steps.login.expiresInSeconds}s`
                  : "—",
            },
          ]}
        />

        <DiagnosticStepCard
          title="ดึงรายชื่อ อสม."
          ok={report.steps.assignments.ok}
          errorCode={report.steps.assignments.errorCode}
          rows={[
            {
              label: "HTTP Status / Latency",
              value: `${report.steps.assignments.httpStatus ?? "—"} / ${report.steps.assignments.latencyMs} ms`,
            },
            {
              label: "Returned / District Total",
              value: `${report.steps.assignments.returnedCount.toLocaleString("en-US")} / ${
                report.steps.assignments.reportedTotal !== null
                  ? report.steps.assignments.reportedTotal.toLocaleString("en-US")
                  : "—"
              }`,
            },
            {
              label: "In-Scope / Out-of-Scope",
              value: `${report.steps.assignments.inScopeCount} / ${report.steps.assignments.outOfScopeCount}`,
            },
          ]}
        />

        <DiagnosticStepCard
          title="เปิด Volunteer Profile ตัวอย่าง"
          ok={report.steps.singleProfile.ok}
          errorCode={report.steps.singleProfile.errorCode}
          rows={[
            {
              label: "HTTP Status / Latency",
              value: `${report.steps.singleProfile.httpStatus ?? "—"} / ${report.steps.singleProfile.latencyMs} ms`,
            },
            {
              label: "Geographic Scope (54/5406)",
              value: schema ? (schema.withinGeographicScope5406 ? "VALID" : "MISMATCH") : "—",
            },
            {
              label: "Unexpected Keys",
              value: schema ? String(schema.unexpectedTopLevelKeys.length) : "—",
            },
          ]}
        />
      </div>
    </div>
  );
}

export function Gate0ProbePanel({ apiClient }: Gate0ProbePanelProps) {
  const probeMutation = useMutation({
    mutationFn: () => apiClient.runGate0Probe(),
  });

  const errorCode =
    probeMutation.error instanceof PortalApiError ? probeMutation.error.code : "PROBE_ERROR";

  return (
    <section
      aria-labelledby="gate0-heading"
      className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-card)] sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2
            id="gate0-heading"
            className="flex items-center gap-2 text-base font-semibold text-foreground"
          >
            <Activity className="size-4 shrink-0 text-primary" aria-hidden="true" />
            ทดสอบการเชื่อมต่อ ThaiPHC (Gate 0)
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            ตรวจสอบจาก Cloudflare Workers แบบอ่านอย่างเดียว โดยผลตรวจมีเฉพาะข้อมูลวินิจฉัย
          </p>
        </div>

        <button
          type="button"
          disabled={probeMutation.isPending}
          onClick={() => probeMutation.mutate()}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <RefreshCw
            className={`h-4 w-4 shrink-0 ${probeMutation.isPending ? "animate-spin motion-reduce:animate-none" : ""}`}
            aria-hidden="true"
          />
          <span>รัน Gate 0 Egress Probe</span>
        </button>
      </div>

      <div role="status">
        {probeMutation.isPending ? (
          <p className="mt-3 text-sm text-muted-foreground">กำลังตรวจสอบการเชื่อมต่อ ThaiPHC...</p>
        ) : null}
        {probeMutation.data ? (
          <span className="sr-only">ผลตรวจ Gate 0 {probeMutation.data.goNoGoRecommendation}</span>
        ) : null}
      </div>

      {probeMutation.isError ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-critical-border bg-critical-bg p-3 text-sm text-critical-fg"
        >
          <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 wrap-anywhere">
            <p className="font-semibold">
              ไม่สามารถรัน Gate 0 Probe ได้ (<span className="font-mono">{errorCode}</span>)
            </p>
            <p className="mt-0.5 text-xs">{probeMutation.error.message}</p>
          </div>
        </div>
      ) : null}

      {probeMutation.data ? <ProbeReportView report={probeMutation.data} /> : null}
    </section>
  );
}
