import { FilterX, Lock, RefreshCw } from "lucide-react";
import { useState } from "react";
import type {
  OperatorSessionResponse,
  VolunteerAuditDrilldownFilter,
} from "../../shared/contracts.ts";
import type { PortalApiClient } from "../api/portal-api-client.ts";
import { Gate0ProbePanel } from "./Gate0ProbePanel.tsx";
import { ManualSyncConsole } from "./ManualSyncConsole.tsx";
import { QualityDashboard } from "./QualityDashboard.tsx";
import type { PortalTabId } from "./TopNavShell.tsx";

interface WorkspaceViewProps {
  activeTab: PortalTabId;
  session: OperatorSessionResponse;
  apiClient: PortalApiClient;
  onNavigate: (tab: PortalTabId) => void;
}

export function WorkspaceView({ activeTab, session, apiClient, onNavigate }: WorkspaceViewProps) {
  const [drilldownFilter, setDrilldownFilter] = useState<VolunteerAuditDrilldownFilter | null>(
    null,
  );

  function handleDashboardDrillDown(filter: VolunteerAuditDrilldownFilter) {
    setDrilldownFilter(filter);
    onNavigate("volunteers");
  }

  if (activeTab === "sync") {
    return (
      <div className="space-y-5">
        <ManualSyncConsole session={session} apiClient={apiClient} />
        {session.environment.gate0ProbeEnabled ? <Gate0ProbePanel apiClient={apiClient} /> : null}
      </div>
    );
  }

  if (activeTab === "volunteers") {
    const activeFilterEntries = drilldownFilter
      ? Object.entries(drilldownFilter).filter(([, value]) => Boolean(value))
      : [];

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
          Masked by Default) และบันทึกติดตามงาน (Tracking Note) —
          จะเปิดใช้งานรายการค้นหาและตัวกรองเต็มรูปแบบใน Ticket 05
        </p>

        {activeFilterEntries.length > 0 ? (
          <div className="mt-4 rounded-lg border border-primary/25 bg-primary-soft p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-primary-hover">
                  ตัวกรองที่ส่งต่อจากแดชบอร์ด:
                </span>
                {activeFilterEntries.map(([key, value]) => (
                  <span
                    key={key}
                    className="inline-flex items-center rounded border border-primary/30 bg-card px-2 py-0.5 font-mono text-xs font-medium text-foreground"
                  >
                    {key}={String(value)}
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setDrilldownFilter(null)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <FilterX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>ล้างตัวกรอง</span>
              </button>
            </div>
          </div>
        ) : null}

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
    <QualityDashboard
      apiClient={apiClient}
      onNavigateSync={() => onNavigate("sync")}
      onDrillDown={handleDashboardDrillDown}
    />
  );
}
