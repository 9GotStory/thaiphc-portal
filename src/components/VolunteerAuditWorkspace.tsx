import { keepPreviousData, useIsMutating, useQuery } from "@tanstack/react-query";
import { Database, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  parseCompleteCitizenId,
  type VolunteerAuditListItem,
  type VolunteerExportFilters,
  type VolunteerListFilters,
  type VolunteerPageSize,
} from "../../shared/contracts.ts";
import type { PortalApiClient } from "../api/portal-api-client.ts";
import type {
  useVolunteerProfileVisit,
  VolunteerProfileVisit,
} from "../lib/use-volunteer-profile-visit.ts";
import { PortalErrorAlert } from "./PortalErrorAlert.tsx";
import { DualModeExportModal } from "./export/DualModeExportModal.tsx";
import { describeExportFilterScope } from "./export/export-scope.ts";
import { VolunteerAuditTable } from "./volunteers/VolunteerAuditTable.tsx";
import { VolunteerDetailDrawer } from "./volunteers/VolunteerDetailDrawer.tsx";
import { VolunteerFilterBar } from "./volunteers/VolunteerFilterBar.tsx";
import type { VolunteerFilterDraft } from "./volunteers/volunteer-filter-draft.ts";

const SEARCH_DEBOUNCE_MS = 250;

interface VolunteerAuditWorkspaceProps {
  apiClient: PortalApiClient;
  profileVisit: ReturnType<typeof useVolunteerProfileVisit>;
  draft: VolunteerFilterDraft;
  debouncedSearch: string;
  page: number;
  pageSize: VolunteerPageSize;
  onPatchDraft: (patch: Partial<VolunteerFilterDraft>) => void;
  onChangeSubdistrict: (code: string) => void;
  onChangeSearchText: (searchText: string) => void;
  onCommitDebouncedSearch: (query: string) => void;
  onClearFilters: () => void;
  onChangePage: (page: number) => void;
  onChangePageSize: (pageSize: VolunteerPageSize) => void;
  onNavigateSync: () => void;
}

export function VolunteerAuditWorkspace({
  apiClient,
  profileVisit,
  draft,
  debouncedSearch,
  page,
  pageSize,
  onPatchDraft,
  onChangeSubdistrict,
  onChangeSearchText,
  onCommitDebouncedSearch,
  onClearFilters,
  onChangePage,
  onChangePageSize,
  onNavigateSync,
}: VolunteerAuditWorkspaceProps) {
  const {
    profile,
    openProfile,
    replaceProfile,
    closeProfile,
    discardAndCloseProfile,
    resumeProfile,
    setCloseGuard,
  } = profileVisit;
  const [exportTriggerEl, setExportTriggerEl] = useState<HTMLElement | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  const profileToRestore = useRef<VolunteerProfileVisit | null>(null);
  const isSavingTrackingNote = useIsMutating({ mutationKey: ["volunteer-tracking-note"] }) > 0;

  useLayoutEffect(() => {
    if (profile) {
      profileToRestore.current = profile;
    }
  }, [profile]);

  // Debounce non-empty free-text search so rapid typing does not fire redundant requests
  useEffect(() => {
    const trimmed = draft.searchText.trim();
    if (trimmed.length === 0 || trimmed === debouncedSearch) {
      return;
    }
    const timer = window.setTimeout(() => {
      onCommitDebouncedSearch(trimmed);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [draft.searchText, debouncedSearch, onCommitDebouncedSearch]);

  const scopeFilters = useMemo<VolunteerExportFilters>(
    () => ({
      subdistrictCode: draft.subdistrictCode || null,
      villageNo: draft.villageNo || null,
      healthServiceCode: draft.healthServiceCode || null,
      severity: draft.severity || null,
      ruleCode: draft.ruleCode || null,
      presenceStatus: draft.presenceStatus || null,
      allowanceStatus: draft.allowanceStatus || null,
      hasNote: draft.hasNote,
      q: debouncedSearch || null,
    }),
    [
      draft.subdistrictCode,
      draft.villageNo,
      draft.healthServiceCode,
      draft.severity,
      draft.ruleCode,
      draft.presenceStatus,
      draft.allowanceStatus,
      draft.hasNote,
      debouncedSearch,
    ],
  );

  const scopeKey = JSON.stringify(scopeFilters);
  const queryFilters: VolunteerListFilters = { ...scopeFilters, page, pageSize };
  // The Worker records each citizen ID search, so only the operator may repeat one.
  const canRefetchByItself = parseCompleteCitizenId(debouncedSearch) === null;
  const volunteersQuery = useQuery({
    queryKey: ["volunteers-audit", queryFilters],
    queryFn: async () => ({ result: await apiClient.getVolunteers(queryFilters), scopeKey }),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: canRefetchByItself,
    refetchOnReconnect: canRefetchByItself,
    // Reopening the workspace repeats one only when a sync or a saved note changed the data.
    refetchOnMount: (query) => canRefetchByItself || query.state.isInvalidated,
  });

  function handleInspectVolunteer(volunteer: VolunteerAuditListItem) {
    openProfile({
      osmId: volunteer.osmId,
      fullName: volunteer.fullName,
      page,
      rowIndex: data?.items.indexOf(volunteer) ?? 0,
      scrollTop: document.documentElement.scrollTop,
    });
  }

  const handleCloseExportModal = useCallback(() => {
    setExportModalOpen(false);
  }, []);

  useEffect(() => {
    window.addEventListener("popstate", handleCloseExportModal);
    return () => window.removeEventListener("popstate", handleCloseExportModal);
  }, [handleCloseExportModal]);

  function handleExportClick(triggerElement: HTMLElement | null) {
    setExportTriggerEl(triggerElement);
    setExportModalOpen(true);
  }

  const liveSearchTrimmed = draft.searchText.trim();
  const isSearchPending = liveSearchTrimmed !== debouncedSearch;
  const isExportCountRefreshing =
    volunteersQuery.isFetching || volunteersQuery.isPlaceholderData || isSearchPending;
  const exportFilters = { ...scopeFilters, q: liveSearchTrimmed || null };

  // Keep filter options during a new query, but only show rows from the current scope.
  const data = volunteersQuery.data?.result;
  const isReplacingScope =
    isSearchPending ||
    (volunteersQuery.isPlaceholderData && volunteersQuery.data.scopeKey !== scopeKey);
  const total = data?.pagination.total ?? 0;
  const totalPages = data?.pagination.totalPages ?? 0;
  const districtTotal = data?.pagination.districtTotal ?? 0;
  const lastAvailablePage =
    !volunteersQuery.isPlaceholderData && totalPages > 0 && page > totalPages ? totalPages : null;

  useEffect(() => {
    if (lastAvailablePage !== null) {
      onChangePage(lastAvailablePage);
    }
  }, [lastAvailablePage, onChangePage]);

  const isWaitingForResults =
    isExportCountRefreshing || lastAvailablePage !== null || isSavingTrackingNote;

  useLayoutEffect(() => {
    const closedProfile = profileToRestore.current;
    const results = resultsRef.current;
    if (profile || !closedProfile || !results) {
      return;
    }
    if (document.activeElement !== document.body && document.activeElement !== results) {
      profileToRestore.current = null;
      return;
    }
    if (isWaitingForResults) {
      results.focus({ preventScroll: true });
      return;
    }

    profileToRestore.current = null;
    const buttons = Array.from(
      results.querySelectorAll<HTMLButtonElement>("[data-inspect-trigger]"),
    );
    const original = buttons.find(
      (button) => button.dataset.inspectTrigger === closedProfile.osmId,
    );
    const rowIndex = page < closedProfile.page ? buttons.length - 1 : closedProfile.rowIndex;
    const target = original ?? buttons[Math.min(rowIndex, buttons.length - 1)] ?? results;
    document.documentElement.scrollTop = closedProfile.scrollTop;
    target.focus({ preventScroll: true });
    if (!original) {
      target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [profile, page, isWaitingForResults]);

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          ตรวจสอบรายชื่อ อสม.
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">อำเภอสอง จังหวัดแพร่</p>
      </header>

      <VolunteerFilterBar
        draft={draft}
        villages={data?.filterOptions.villages ?? []}
        healthServices={data?.filterOptions.healthServices ?? []}
        total={total}
        districtTotal={districtTotal}
        isUpdating={isExportCountRefreshing}
        hasCurrentCount={volunteersQuery.isSuccess}
        onPatchDraft={onPatchDraft}
        onChangeSubdistrict={onChangeSubdistrict}
        onChangeSearchText={onChangeSearchText}
        onClearFilters={onClearFilters}
        onExportClick={handleExportClick}
      />

      <div
        ref={resultsRef}
        role="region"
        aria-label="ผลการค้นหารายชื่อ อสม."
        tabIndex={-1}
        className="scroll-mt-[var(--sticky-scroll-offset)] rounded-xl focus-visible:outline-2 focus-visible:outline-ring"
      >
        {/* Main Content States */}
        {volunteersQuery.isPending || isReplacingScope || lastAvailablePage !== null ? (
          <section
            aria-busy="true"
            className="overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-card)]"
          >
            <div
              role="status"
              className="flex items-center gap-2.5 border-b border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
            >
              <RefreshCw
                className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>กำลังโหลดรายชื่อ อสม.…</span>
            </div>
            <div className="divide-y divide-border p-4" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <div
                  key={index}
                  className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] items-center gap-4 py-3 first:pt-0 last:pb-0 lg:grid-cols-[2fr_1.2fr_1.2fr_1.4fr_1fr_1.8fr_1fr_auto]"
                >
                  <div className="space-y-1.5">
                    <div className="h-4 w-3/4 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-muted/70 motion-reduce:animate-none" />
                  </div>
                  <div className="hidden h-5 w-28 animate-pulse rounded bg-muted lg:block motion-reduce:animate-none" />
                  <div className="hidden h-4 w-24 animate-pulse rounded bg-muted lg:block motion-reduce:animate-none" />
                  <div className="hidden h-4 w-32 animate-pulse rounded bg-muted lg:block motion-reduce:animate-none" />
                  <div className="h-6 w-20 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                  <div className="hidden h-5 w-36 animate-pulse rounded bg-muted lg:block motion-reduce:animate-none" />
                  <div className="hidden h-5 w-20 animate-pulse rounded bg-muted lg:block motion-reduce:animate-none" />
                  <div className="h-9 w-24 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          </section>
        ) : volunteersQuery.isError ? (
          <PortalErrorAlert
            variant="card"
            heading="ไม่สามารถโหลดรายชื่อ อสม. ได้"
            headingAs="h2"
            error={volunteersQuery.error}
            retryShowIcon
            onRetry={() => void volunteersQuery.refetch()}
          />
        ) : districtTotal === 0 ? (
          <section className="rounded-xl border border-border bg-card p-6 shadow-[var(--shadow-card)]">
            <div className="max-w-xl space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-info-border bg-info-bg px-2.5 py-0.5 text-xs font-medium text-info-fg">
                <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ยังไม่มีข้อมูลซิงก์ในระบบ
              </span>
              <h2 className="text-base font-semibold text-foreground">ยังไม่มีระเบียน อสม. ในพอร์ทัล</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                เริ่มต้นซิงก์ข้อมูลจากระบบ ThaiPHC เพื่อดึงข้อมูลทั้ง 6 แท็บและแสดงรายชื่อตรวจสอบคุณภาพที่นี่
              </p>
              <button
                type="button"
                onClick={onNavigateSync}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>ไปหน้าซิงก์ข้อมูล ThaiPHC</span>
              </button>
            </div>
          </section>
        ) : !data || data.items.length === 0 ? (
          <section className="rounded-xl border border-border bg-card p-6 text-center shadow-[var(--shadow-card)]">
            <p className="text-sm font-medium text-foreground">
              ไม่พบรายชื่อ อสม. ที่ตรงกับเงื่อนไขตัวกรองปัจจุบัน
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              ลองปรับเปลี่ยนเงื่อนไขการค้นหา หรือล้างตัวกรองเพื่อดูข้อมูลทั้งหมดในอำเภอสอง
            </p>
            <button
              type="button"
              onClick={onClearFilters}
              className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-input bg-card px-4 py-2 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              แสดงรายชื่อทั้งหมดในอำเภอสอง
            </button>
          </section>
        ) : (
          <VolunteerAuditTable
            items={data.items}
            page={data.pagination.page}
            pageSize={data.pagination.pageSize}
            total={total}
            totalPages={totalPages}
            onChangePage={onChangePage}
            onChangePageSize={onChangePageSize}
            onInspectVolunteer={handleInspectVolunteer}
          />
        )}
      </div>

      {profile
        ? (() => {
            const pageItems = data?.items ?? [];
            const currentIndex = pageItems.findIndex((item) => item.osmId === profile.osmId);
            const prevItem = currentIndex > 0 ? pageItems[currentIndex - 1] : null;
            const nextItem =
              currentIndex >= 0 && currentIndex < pageItems.length - 1
                ? pageItems[currentIndex + 1]
                : null;
            return (
              <VolunteerDetailDrawer
                key={profile.osmId}
                osmId={profile.osmId}
                fallbackName={profile.fullName}
                apiClient={apiClient}
                navigation={{
                  currentIndex,
                  totalInPage: pageItems.length,
                  hasPrev: prevItem !== null,
                  hasNext: nextItem !== null,
                  onPrev: () => {
                    if (prevItem) {
                      replaceProfile({
                        osmId: prevItem.osmId,
                        fullName: prevItem.fullName,
                        page,
                        rowIndex: currentIndex - 1,
                        scrollTop: profile.scrollTop,
                      });
                    }
                  },
                  onNext: () => {
                    if (nextItem) {
                      replaceProfile({
                        osmId: nextItem.osmId,
                        fullName: nextItem.fullName,
                        page,
                        rowIndex: currentIndex + 1,
                        scrollTop: profile.scrollTop,
                      });
                    }
                  },
                }}
                onClose={closeProfile}
                onDiscard={discardAndCloseProfile}
                onResume={resumeProfile}
                setCloseGuard={setCloseGuard}
              />
            );
          })()
        : null}

      {exportModalOpen && !profile ? (
        <DualModeExportModal
          apiClient={apiClient}
          filters={exportFilters}
          estimatedCount={volunteersQuery.isSuccess ? total : null}
          isCountRefreshing={isExportCountRefreshing}
          onRetryCount={() => void volunteersQuery.refetch()}
          scopeLabels={describeExportFilterScope(exportFilters, {
            healthServices: data?.filterOptions.healthServices,
          })}
          returnFocusTo={exportTriggerEl}
          onClose={handleCloseExportModal}
        />
      ) : null}
    </div>
  );
}
