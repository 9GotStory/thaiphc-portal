import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DashboardLastSyncInfo } from "../shared/contracts.ts";
import { createHttpPortalApiClient, type PortalApiClient } from "./api/portal-api-client.ts";
import { OperationalHelpDrawer } from "./components/OperationalHelpDrawer.tsx";
import { SessionStatus } from "./components/SessionStatus.tsx";
import { SyncLeaveGuardDialog } from "./components/SyncLeaveGuardDialog.tsx";
import { TopNavShell } from "./components/TopNavShell.tsx";
import { WorkspaceView } from "./components/WorkspaceView.tsx";
import {
  PORTAL_PATHS,
  pushPortalHistory,
  readPortalTab,
  type PortalHistoryState,
  type PortalTabId,
} from "./lib/portal-routes.ts";
import { ReauthProvider } from "./lib/reauth-context.tsx";
import { useVolunteerProfileVisit } from "./lib/use-volunteer-profile-visit.ts";

const TAB_DOCUMENT_TITLES: Record<PortalTabId, string> = {
  dashboard: "แดชบอร์ดคุณภาพข้อมูล — ThaiPHC Portal (อ.สอง 5406)",
  volunteers: "ตรวจสอบรายชื่อ อสม. — ThaiPHC Portal (อ.สอง 5406)",
  sync: "ซิงก์ข้อมูล ThaiPHC — ThaiPHC Portal (อ.สอง 5406)",
};

export interface AppProps {
  apiClient?: PortalApiClient;
  onReauthenticate?: () => void;
}

export function App({ apiClient, onReauthenticate }: AppProps) {
  const client = useMemo(() => apiClient ?? createHttpPortalApiClient(), [apiClient]);
  const [activeTab, setActiveTab] = useState(readPortalTab);
  const [dashboardSyncRun, setDashboardSyncRun] = useState<DashboardLastSyncInfo | null>(null);
  const [isSyncExecuting, setIsSyncExecuting] = useState(false);
  const [isPausingForLogout, setIsPausingForLogout] = useState(false);
  const [helpReturnFocusEl, setHelpReturnFocusEl] = useState<HTMLElement | null>(null);
  const [helpDrawerOpen, setHelpDrawerOpen] = useState(false);
  const [pendingNav, setPendingNav] = useState<
    | {
        kind: "tab";
        tab: PortalTabId;
        syncRun?: DashboardLastSyncInfo;
        returnFocusTo: HTMLElement | null;
      }
    | {
        kind: "history";
        tab: PortalTabId;
        syncRun: DashboardLastSyncInfo | null;
        returnFocusTo: HTMLElement | null;
      }
    | {
        kind: "logout";
        returnFocusTo: HTMLElement | null;
      }
    | null
  >(null);
  const syncPauseRef = useRef<(() => void) | null>(null);
  const activeTabRef = useRef(activeTab);
  const isSyncExecutingRef = useRef(isSyncExecuting);
  const dashboardSyncVisits = useRef(new Map<string, DashboardLastSyncInfo>());
  const previousTab = useRef(activeTab);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    activeTabRef.current = activeTab;
    isSyncExecutingRef.current = isSyncExecuting;
  }, [activeTab, isSyncExecuting]);

  useEffect(() => {
    if (isPausingForLogout && !isSyncExecuting) {
      window.location.assign("/cdn-cgi/access/logout");
    }
  }, [isPausingForLogout, isSyncExecuting]);

  const acceptHistory = useCallback(({ dashboardSyncVisit }: PortalHistoryState) => {
    const targetTab = readPortalTab();
    const nextSyncRun = dashboardSyncVisit
      ? (dashboardSyncVisits.current.get(dashboardSyncVisit) ?? null)
      : null;
    if (activeTabRef.current === "sync" && isSyncExecutingRef.current && targetTab !== "sync") {
      pushPortalHistory({}, PORTAL_PATHS.sync);
      setPendingNav({
        kind: "history",
        tab: targetTab,
        syncRun: nextSyncRun,
        returnFocusTo:
          document.activeElement instanceof HTMLElement ? document.activeElement : null,
      });
      return;
    }
    setDashboardSyncRun(nextSyncRun);
    setActiveTab(targetTab);
  }, []);
  const profileVisit = useVolunteerProfileVisit(acceptHistory);

  useEffect(() => {
    document.title = TAB_DOCUMENT_TITLES[activeTab];
    if (previousTab.current !== activeTab) {
      previousTab.current = activeTab;
      mainRef.current?.focus({ preventScroll: true });
      document.documentElement.scrollTop = 0;
    }
  }, [activeTab]);

  const commitNavigate = useCallback((tab: PortalTabId, syncRun?: DashboardLastSyncInfo) => {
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
  }, []);

  const navigate = useCallback(
    (tab: PortalTabId, syncRun?: DashboardLastSyncInfo) => {
      if (activeTab === "sync" && tab !== "sync" && isSyncExecuting) {
        setPendingNav({
          kind: "tab",
          tab,
          syncRun,
          returnFocusTo:
            document.activeElement instanceof HTMLElement ? document.activeElement : null,
        });
        return;
      }
      commitNavigate(tab, syncRun);
    },
    [activeTab, isSyncExecuting, commitNavigate],
  );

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
        onReauthenticate={onReauthenticate}
      />
    );
  }

  return (
    <ReauthProvider onReauthenticate={onReauthenticate}>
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
        <TopNavShell
          session={sessionQuery.data}
          activeTab={activeTab}
          onSelectTab={navigate}
          onOpenHelp={(trigger) => {
            setHelpReturnFocusEl(trigger);
            setHelpDrawerOpen(true);
          }}
          onBeforeLogout={(trigger) => {
            if (activeTab === "sync" && isSyncExecuting) {
              setPendingNav({ kind: "logout", returnFocusTo: trigger });
              return false;
            }
            return true;
          }}
        />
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
            onSyncExecutionChange={setIsSyncExecuting}
            syncPauseRef={syncPauseRef}
          />
        </main>
        {helpDrawerOpen ? (
          <OperationalHelpDrawer
            returnFocusTo={helpReturnFocusEl}
            onClose={() => setHelpDrawerOpen(false)}
          />
        ) : null}
        {pendingNav ? (
          <SyncLeaveGuardDialog
            isPausingForLogout={isPausingForLogout}
            returnFocusTo={pendingNav.returnFocusTo}
            onStay={() => {
              if (!isPausingForLogout) {
                setPendingNav(null);
              }
            }}
            onPauseAndLeave={() => {
              syncPauseRef.current?.();
              const target = pendingNav;
              if (target.kind === "logout") {
                setIsPausingForLogout(true);
                return;
              }
              setPendingNav(null);
              if (target.kind === "history") {
                commitNavigate(target.tab, target.syncRun ?? undefined);
                return;
              }
              commitNavigate(target.tab, target.syncRun);
            }}
          />
        ) : null}
      </div>
    </ReauthProvider>
  );
}
