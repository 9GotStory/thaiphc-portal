import { CheckCircle2, Database, Lock, RefreshCw, ShieldCheck } from "lucide-react";
import type { OperatorSessionResponse } from "../../shared/contracts.ts";
import type { PortalApiClient } from "../api/portal-api-client.ts";
import { Gate0ProbePanel } from "./Gate0ProbePanel.tsx";
import type { PortalTabId } from "./TopNavShell.tsx";

interface PlaceholderViewProps {
  activeTab: PortalTabId;
  session: OperatorSessionResponse;
  apiClient: PortalApiClient;
  onNavigate: (tab: PortalTabId) => void;
}

export function PlaceholderView({
  activeTab,
  session,
  apiClient,
  onNavigate,
}: PlaceholderViewProps) {
  if (activeTab === "sync") {
    return (
      <div className="space-y-5">
        <section className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            ซิงก์ข้อมูลจากระบบ ThaiPHC (Manual Sync Console)
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            โหมดอ่านอย่างเดียว (Read-Only Mirror) ภายใต้ขอบเขต{" "}
            <span className="font-mono text-xs text-foreground">Geographic Scope (54 / 5406)</span>{" "}
            — ยืนยันตัวตนฝั่ง Server ด้วย Cloudflare Secrets โดยไม่ส่งรหัสผ่านมายังเบราว์เซอร์
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-clean-border bg-clean-bg px-2.5 py-1 text-xs font-medium text-clean-fg">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Cloudflare Access Auth พร้อมใช้งาน
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 font-mono text-xs text-muted-foreground">
              <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              D1 audit_logs initialized
            </span>
          </div>
        </section>

        {session.environment.gate0ProbeEnabled ? <Gate0ProbePanel apiClient={apiClient} /> : null}
      </div>
    );
  }

  if (activeTab === "volunteers") {
    return (
      <section className="rounded-xl border border-border bg-card p-6 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2 text-primary">
          <Lock className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            ตรวจสอบรายชื่อ อสม. (Volunteer Audit Workspace)
          </h1>
        </div>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          พื้นที่ตรวจสอบระเบียนข้อมูล อสม. 6 แท็บ พร้อมระบบปิดบังเลขบัตรประชาชนและเลขบัญชีธนาคารโดยค่าเริ่มต้น (PII
          Masked by Default) และบันทึกติดตามงาน (Tracking Note) — จะเปิดใช้งานหลังผ่านการตรวจสอบ Gate 0
          และสร้างตารางซิงก์ข้อมูลในขั้นถัดไป
        </p>
        <div className="mt-4">
          <button
            type="button"
            onClick={() => onNavigate("sync")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-input bg-card px-3.5 py-2 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>เปิดหน้าซิงก์ข้อมูล</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-border bg-card p-6 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-clean-border bg-clean-bg px-2.5 py-0.5 font-mono text-xs font-medium text-clean-fg">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            PORTAL FOUNDATION READY
          </span>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            ภาพรวมคุณภาพข้อมูล อสม. — อ.สอง (5406)
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            ยังไม่มีข้อมูลระเบียน อสม. ในฐานข้อมูล D1 — กรุณาตรวจสอบการเชื่อมต่อ Gate 0 บนสภาพแวดล้อม staging
            และเริ่มซิงก์ข้อมูลจากระบบ ThaiPHC เมื่อพร้อม
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("sync")}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>เปิดหน้าซิงก์ข้อมูล</span>
        </button>
      </div>
    </section>
  );
}
