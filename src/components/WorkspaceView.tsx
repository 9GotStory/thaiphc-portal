import { useCallback, useState } from "react";
import type {
  DashboardLastSyncInfo,
  DashboardSummaryResponse,
  OperatorSessionResponse,
  VolunteerAuditDrilldownFilter,
  VolunteerPageSize,
} from "../../shared/contracts.ts";
import type { PortalApiClient } from "../api/portal-api-client.ts";
import type { PortalTabId } from "../lib/portal-routes.ts";
import type { useVolunteerProfileVisit } from "../lib/use-volunteer-profile-visit.ts";
import { Gate0ProbePanel } from "./Gate0ProbePanel.tsx";
import { ManualSyncConsole } from "./ManualSyncConsole.tsx";
import { QualityDashboard } from "./QualityDashboard.tsx";
import { VolunteerAuditWorkspace } from "./VolunteerAuditWorkspace.tsx";
import {
  EMPTY_VOLUNTEER_FILTER_DRAFT,
  type VolunteerFilterDraft,
} from "./volunteers/volunteer-filter-draft.ts";

interface WorkspaceViewProps {
  activeTab: PortalTabId;
  dashboardSyncRun: DashboardLastSyncInfo | null;
  session: OperatorSessionResponse;
  apiClient: PortalApiClient;
  profileVisit: ReturnType<typeof useVolunteerProfileVisit>;
  onNavigate: (tab: PortalTabId, syncRun?: DashboardLastSyncInfo) => void;
  onSyncExecutionChange?: (isExecuting: boolean) => void;
  syncPauseRef?: { current: (() => void) | null };
}

export function WorkspaceView({
  activeTab,
  dashboardSyncRun,
  session,
  apiClient,
  profileVisit,
  onNavigate,
  onSyncExecutionChange,
  syncPauseRef,
}: WorkspaceViewProps) {
  const [dashboardFilters, setDashboardFilters] = useState<DashboardSummaryResponse["filters"]>({
    subdistrictCode: null,
    healthServiceCode: null,
  });
  const [auditDraft, setAuditDraft] = useState<VolunteerFilterDraft>({
    ...EMPTY_VOLUNTEER_FILTER_DRAFT,
  });
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [auditPage, setAuditPage] = useState<number>(1);
  const [auditPageSize, setAuditPageSize] = useState<VolunteerPageSize>(25);

  function handleDashboardDrillDown(filter: VolunteerAuditDrilldownFilter) {
    setAuditDraft({
      ...EMPTY_VOLUNTEER_FILTER_DRAFT,
      subdistrictCode: filter.subdistrictCode ?? "",
      healthServiceCode: filter.healthServiceCode ?? "",
      severity: filter.severity ?? "",
      ruleCode: filter.ruleCode ?? "",
      presenceStatus: filter.presenceStatus ?? "",
    });
    setDebouncedSearch("");
    setAuditPage(1);
    onNavigate("volunteers");
  }

  function handlePatchAuditDraft(patch: Partial<VolunteerFilterDraft>) {
    setAuditDraft((prev) => ({ ...prev, ...patch }));
    setAuditPage(1);
  }

  function handleChangeSubdistrict(code: string) {
    setAuditDraft((prev) => ({
      ...prev,
      subdistrictCode: code,
      villageNo: code === prev.subdistrictCode ? prev.villageNo : "",
    }));
    setAuditPage(1);
  }

  function handleChangeSearchText(searchText: string) {
    setAuditDraft((prev) => ({ ...prev, searchText }));
    if (searchText.trim().length === 0) {
      setDebouncedSearch("");
      setAuditPage(1);
    }
  }

  const handleCommitDebouncedSearch = useCallback((query: string) => {
    setDebouncedSearch(query);
    setAuditPage(1);
  }, []);

  function handleClearAuditFilters() {
    setAuditDraft({ ...EMPTY_VOLUNTEER_FILTER_DRAFT });
    setDebouncedSearch("");
    setAuditPage(1);
  }

  function handleChangePageSize(nextSize: VolunteerPageSize) {
    setAuditPageSize(nextSize);
    setAuditPage(1);
  }

  if (activeTab === "sync") {
    return (
      <div className="space-y-5">
        <ManualSyncConsole
          session={session}
          apiClient={apiClient}
          dashboardRun={dashboardSyncRun}
          onSyncExecutionChange={onSyncExecutionChange}
          pauseRequestRef={syncPauseRef}
          onNavigateDashboard={() => onNavigate("dashboard")}
          onNavigateVolunteers={() => onNavigate("volunteers")}
        />
        {session.environment.appEnv !== "production" && session.environment.gate0ProbeEnabled ? (
          <Gate0ProbePanel apiClient={apiClient} />
        ) : null}
      </div>
    );
  }

  if (activeTab === "volunteers") {
    return (
      <VolunteerAuditWorkspace
        apiClient={apiClient}
        profileVisit={profileVisit}
        draft={auditDraft}
        debouncedSearch={debouncedSearch}
        page={auditPage}
        pageSize={auditPageSize}
        onPatchDraft={handlePatchAuditDraft}
        onChangeSubdistrict={handleChangeSubdistrict}
        onChangeSearchText={handleChangeSearchText}
        onCommitDebouncedSearch={handleCommitDebouncedSearch}
        onClearFilters={handleClearAuditFilters}
        onChangePage={setAuditPage}
        onChangePageSize={handleChangePageSize}
        onNavigateSync={() => onNavigate("sync")}
      />
    );
  }

  return (
    <QualityDashboard
      apiClient={apiClient}
      filters={dashboardFilters}
      onChangeFilters={setDashboardFilters}
      onNavigateSync={(run) => onNavigate("sync", run)}
      onDrillDown={handleDashboardDrillDown}
    />
  );
}
