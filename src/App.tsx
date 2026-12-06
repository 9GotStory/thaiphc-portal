import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DashboardLastSyncInfo } from "../shared/contracts.ts";
import { createHttpPortalApiClient, type PortalApiClient } from "./api/portal-api-client.ts";
import { SessionStatus } from "./components/SessionStatus.tsx";
import { TopNavShell } from "./components/TopNavShell.tsx";
import { WorkspaceView } from "./components/WorkspaceView.tsx";
import {
  PORTAL_PATHS,
  pushPortalHistory,
  readPortalTab,
  type PortalHistoryState,
  type PortalTabId,
} from "./lib/portal-routes.ts";
import { useVolunteerProfileVisit } from "./lib/use-volunteer-profile-visit.ts";

export interface AppProps {
  apiClient?: PortalApiClient;
}

export function App({ apiClient }: AppProps) {
  const client = useMemo(() => apiClient ?? createHttpPortalApiClient(), [apiClient]);
  const [activeTab, setActiveTab] = useState(readPortalTab);
  const [dashboardSyncRun, setDashboardSyncRun] = useState<DashboardLastSyncInfo | null>(null);
  const dashboardSyncVisits = useRef(new Map<string, DashboardLastSyncInfo>());
  const previousTab = useRef(activeTab);
  const mainRef = useRef<HTMLElement>(null);

  const acceptHistory = useCallback(({ dashboardSyncVisit }: PortalHistoryState) => {
    setDashboardSyncRun(
      dashboardSyncVisit ? (dashboardSyncVisits.current.get(dashboardSyncVisit) ?? null) : null,
    );
    setActiveTab(readPortalTab());
  }, []);
  const profileVisit = useVolunteerProfileVisit(acceptHistory);

  useEffect(() => {
    if (previousTab.current !== activeTab) {
      previousTab.current = activeTab;
      mainRef.current?.focus({ preventScroll: true });
      document.documentElement.scrollTop = 0;
    }
  }, [activeTab]);

  function navigate(tab: PortalTabId, syncRun?: DashboardLastSyncInfo) {
    const path = PORTAL_PATHS[tab];
    if (window.location.pathname !== path) {
      if (syncRun) {
        const visit = crypto.randomUUID();
        dashboardSyncVisits.current.set(visit, syncRun);
        pushPortalHistory({ dashboardSyncVisit: visit }, path);
      } else {
        pushPortalHistory({}, path);
      }
      setDashboardSyncRun(syncRun ?? null);
    }
    setActiveTab(tab);
  }

  const sessionQuery = useQuery({
    queryKey: ["operator-session"],
    queryFn: () => client.getMe(),
    networkMode: "always",
  });

  if (sessionQuery.isPending || sessionQuery.isError) {
    return (
      <SessionStatus
        error={sessionQuery.error}
        isChecking={sessionQuery.isPending || sessionQuery.isFetching}
        onRetry={() => void sessionQuery.refetch()}
      />
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#workspace"
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-40 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:ring-2 focus:ring-ring"
      >
        ข้ามไปยังเนื้อหาหลัก
      </a>
      <TopNavShell session={sessionQuery.data} activeTab={activeTab} onSelectTab={navigate} />
      <main
        id="workspace"
        ref={mainRef}
        tabIndex={-1}
        className="mx-auto max-w-[1440px] space-y-5 px-4 py-4 sm:px-6 sm:py-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <WorkspaceView
          activeTab={activeTab}
          dashboardSyncRun={dashboardSyncRun}
          session={sessionQuery.data}
          apiClient={client}
          profileVisit={profileVisit}
          onNavigate={navigate}
        />
      </main>
    </div>
  );
}
