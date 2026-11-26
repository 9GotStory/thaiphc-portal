import { useQuery } from "@tanstack/react-query";
import { OctagonAlert, RefreshCw, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import {
  createHttpPortalApiClient,
  PortalApiError,
  type PortalApiClient,
} from "./api/portal-api-client.ts";
import { TopNavShell, type PortalTabId } from "./components/TopNavShell.tsx";
import { WorkspaceView } from "./components/WorkspaceView.tsx";

export interface AppProps {
  apiClient?: PortalApiClient;
}

export function App({ apiClient }: AppProps) {
  const client = useMemo(() => apiClient ?? createHttpPortalApiClient(), [apiClient]);
  const [activeTab, setActiveTab] = useState<PortalTabId>("dashboard");

  const sessionQuery = useQuery({
    queryKey: ["operator-session"],
    queryFn: () => client.getMe(),
  });

  if (sessionQuery.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-5 py-4 text-sm text-muted-foreground shadow-[var(--shadow-card)]">
          <RefreshCw
            className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span>กำลังตรวจสอบสิทธิ์การเข้าใช้งาน Cloudflare Access...</span>
        </div>
      </div>
    );
  }

  if (sessionQuery.isError) {
    const isAuthFailure =
      sessionQuery.error instanceof PortalApiError &&
      (sessionQuery.error.status === 401 || sessionQuery.error.status === 403);
    const errorCode =
      sessionQuery.error instanceof PortalApiError ? sessionQuery.error.code : "SESSION_ERROR";

    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <main className="w-full max-w-lg rounded-xl border border-critical-border bg-card p-6 shadow-[var(--shadow-card)]">
          <div className="flex items-start gap-3">
            {isAuthFailure ? (
              <ShieldAlert
                className="mt-0.5 h-5 w-5 shrink-0 text-critical-fg"
                aria-hidden="true"
              />
            ) : (
              <OctagonAlert
                className="mt-0.5 h-5 w-5 shrink-0 text-critical-fg"
                aria-hidden="true"
              />
            )}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-semibold text-foreground">
                  {isAuthFailure
                    ? "จำเป็นต้องยืนยันตัวตนผ่าน Cloudflare Access"
                    : "ไม่สามารถเชื่อมต่อบริการของพอร์ทัลได้"}
                </h1>
                <span className="rounded border border-critical-border bg-critical-bg px-2 py-0.5 font-mono text-xs font-medium text-critical-fg">
                  {errorCode}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {isAuthFailure
                  ? "พอร์ทัลนี้อนุญาตเฉพาะเจ้าหน้าที่ สสอ. (District Operator) ที่ผ่านการยืนยันตัวตนด้วยอีเมลผ่าน Cloudflare Access เท่านั้น"
                  : sessionQuery.error.message}
              </p>
              <button
                type="button"
                onClick={() => void sessionQuery.refetch()}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>ตรวจสอบสิทธิ์อีกครั้ง</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <TopNavShell session={sessionQuery.data} activeTab={activeTab} onSelectTab={setActiveTab} />
      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-4 sm:px-6 sm:py-6">
        <WorkspaceView
          activeTab={activeTab}
          session={sessionQuery.data}
          apiClient={client}
          onNavigate={setActiveTab}
        />
      </main>
    </div>
  );
}
