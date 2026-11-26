import { useMutation } from "@tanstack/react-query";
import { Activity, CheckCircle2, OctagonAlert, RefreshCw, ShieldCheck } from "lucide-react";
import type { Gate0ProbeReport } from "../../shared/contracts.ts";
import { PortalApiError, type PortalApiClient } from "../api/portal-api-client.ts";

interface Gate0ProbePanelProps {
  apiClient: PortalApiClient;
}

function StepStatusBadge({ ok, code }: { ok: boolean; code: string | null }) {
  if (ok) {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-clean-border bg-clean-bg px-2 py-0.5 font-mono text-xs font-medium text-clean-fg">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        PASS
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-critical-border bg-critical-bg px-2 py-0.5 font-mono text-xs font-medium text-critical-fg">
      <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {code ?? "FAIL"}
    </span>
  );
}

function ProbeReportView({ report }: { report: Gate0ProbeReport }) {
  const isPass = report.overallStatus === "PASS";
  const schema = report.steps.singleProfile.schemaChecks;

  return (
    <div className="mt-4 space-y-4 rounded-lg border border-border bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
        <span className="font-mono text-xs text-muted-foreground">{report.executedAtUtc}</span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-md border border-border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">1. Auth Login JSON</span>
            <StepStatusBadge ok={report.steps.login.ok} code={report.steps.login.errorCode} />
          </div>
          <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
            <div className="flex justify-between">
              <dt>HTTP Status</dt>
              <dd className="font-mono text-foreground tabular-nums">
                {report.steps.login.httpStatus ?? "—"}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Latency</dt>
              <dd className="font-mono text-foreground tabular-nums">
                {report.steps.login.latencyMs} ms
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Token TTL</dt>
              <dd className="font-mono text-foreground tabular-nums">
                {report.steps.login.expiresInSeconds !== null
                  ? `${report.steps.login.expiresInSeconds}s`
                  : "—"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-md border border-border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              2. Assignments (pageSize=1000)
            </span>
            <StepStatusBadge
              ok={report.steps.assignments.ok}
              code={report.steps.assignments.errorCode}
            />
          </div>
          <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
            <div className="flex justify-between">
              <dt>HTTP Status / Latency</dt>
              <dd className="font-mono text-foreground tabular-nums">
                {report.steps.assignments.httpStatus ?? "—"} / {report.steps.assignments.latencyMs}{" "}
                ms
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Returned / District Total</dt>
              <dd className="font-mono text-foreground tabular-nums">
                {report.steps.assignments.returnedCount.toLocaleString("en-US")} /{" "}
                {report.steps.assignments.reportedTotal !== null
                  ? report.steps.assignments.reportedTotal.toLocaleString("en-US")
                  : "—"}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>In-Scope / Out-of-Scope</dt>
              <dd className="font-mono text-foreground tabular-nums">
                {report.steps.assignments.inScopeCount} / {report.steps.assignments.outOfScopeCount}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-md border border-border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              3. Single Volunteer Profile
            </span>
            <StepStatusBadge
              ok={report.steps.singleProfile.ok}
              code={report.steps.singleProfile.errorCode}
            />
          </div>
          <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
            <div className="flex justify-between">
              <dt>HTTP Status / Latency</dt>
              <dd className="font-mono text-foreground tabular-nums">
                {report.steps.singleProfile.httpStatus ?? "—"} /{" "}
                {report.steps.singleProfile.latencyMs} ms
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Geographic Scope (54/5406)</dt>
              <dd className="font-mono text-foreground">
                {schema ? (schema.withinGeographicScope5406 ? "VALID" : "MISMATCH") : "—"}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Unexpected Keys</dt>
              <dd className="font-mono text-foreground tabular-nums">
                {schema ? schema.unexpectedTopLevelKeys.length : "—"}
              </dd>
            </div>
          </dl>
        </div>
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
    <section className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-warning-border bg-warning-bg px-2 py-0.5 font-mono text-xs font-semibold text-warning-fg">
              <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              GATE 0 · STAGING ONLY
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-primary/25 bg-primary-soft px-2 py-0.5 font-mono text-xs font-medium text-primary-hover">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              READ-ONLY · ZERO PII
            </span>
          </div>
          <h2 className="text-base font-semibold text-foreground">
            ทดสอบการเชื่อมต่อ ThaiPHC จาก Cloudflare Workers (Gate 0 Egress Probe)
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            ตรวจสอบแบบอ่านอย่างเดียวไปยัง{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
              https://api-thaiphc.hss.moph.go.th
            </code>{" "}
            (ปิด redirect และไม่ส่งข้อมูลส่วนบุคคลหรือรหัสผ่านกลับมายังเบราว์เซอร์)
          </p>
        </div>

        <button
          type="button"
          disabled={probeMutation.isPending}
          onClick={() => probeMutation.mutate()}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <RefreshCw
            className={`h-4 w-4 shrink-0 ${probeMutation.isPending ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>
            {probeMutation.isPending ? "กำลังตรวจสอบ ThaiPHC..." : "รัน Gate 0 Egress Probe"}
          </span>
        </button>
      </div>

      {probeMutation.isError ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-critical-border bg-critical-bg p-3 text-sm text-critical-fg"
        >
          <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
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
