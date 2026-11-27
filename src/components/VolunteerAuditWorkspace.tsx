import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Database, FilterX, OctagonAlert, RefreshCw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  VolunteerAuditListItem,
  VolunteerExportFilters,
  VolunteerListFilters,
  VolunteerPageSize,
} from "../../shared/contracts.ts";
import type { PortalApiClient } from "../api/portal-api-client.ts";
import { DualModeExportModal } from "./export/DualModeExportModal.tsx";
import { describeExportFilterScope } from "./export/export-scope.ts";
import { VolunteerAuditTable } from "./volunteers/VolunteerAuditTable.tsx";
import { VolunteerDetailDrawer } from "./volunteers/VolunteerDetailDrawer.tsx";
import { VolunteerFilterBar } from "./volunteers/VolunteerFilterBar.tsx";
import type { VolunteerFilterDraft } from "./volunteers/volunteer-filter-draft.ts";

const SEARCH_DEBOUNCE_MS = 250;

interface VolunteerAuditWorkspaceProps {
  apiClient: PortalApiClient;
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
  const [exportTriggerEl, setExportTriggerEl] = useState<HTMLElement | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [selectedVolunteer, setSelectedVolunteer] = useState<{
    osmId: string;
    fullName: string;
    triggerElement: HTMLElement | null;
  } | null>(null);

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

  const queryFilters = useMemo<VolunteerListFilters>(
    () => ({
      subdistrictCode: draft.subdistrictCode || null,
      villageNo: draft.villageNo || null,
      healthServiceCode: draft.healthServiceCode || null,
      severity: draft.severity || null,
      ruleCode: draft.ruleCode || null,
      presenceStatus: draft.presenceStatus || null,
      allowanceStatus: draft.allowanceStatus || null,
      hasNote: draft.hasNoteOnly ? true : null,
      q: debouncedSearch || null,
      page,
      pageSize,
    }),
    [
      draft.subdistrictCode,
      draft.villageNo,
      draft.healthServiceCode,
      draft.severity,
      draft.ruleCode,
      draft.presenceStatus,
      draft.allowanceStatus,
      draft.hasNoteOnly,
      debouncedSearch,
      page,
      pageSize,
    ],
  );

  const volunteersQuery = useQuery({
    queryKey: ["volunteers-audit", queryFilters],
    queryFn: () => apiClient.getVolunteers(queryFilters),
    placeholderData: keepPreviousData,
  });

  const hasActiveFilters =
    draft.subdistrictCode !== "" ||
    draft.villageNo !== "" ||
    draft.healthServiceCode !== "" ||
    draft.severity !== "" ||
    draft.ruleCode !== "" ||
    draft.presenceStatus !== "" ||
    draft.allowanceStatus !== "" ||
    draft.hasNoteOnly ||
    draft.searchText.trim().length > 0;

  function handleInspectVolunteer(
    volunteer: VolunteerAuditListItem,
    triggerElement: HTMLElement | null,
  ) {
    setSelectedVolunteer({
      osmId: volunteer.osmId,
      fullName: volunteer.fullName,
      triggerElement,
    });
  }

  const handleCloseDrawer = useCallback(() => {
    setSelectedVolunteer(null);
  }, []);

  const handleCloseExportModal = useCallback(() => {
    setExportModalOpen(false);
  }, []);

  function handleExportClick(triggerElement: HTMLElement | null) {
    setExportTriggerEl(triggerElement);
    setExportModalOpen(true);
  }

  const liveSearchTrimmed = draft.searchText.trim();
  const isExportCountRefreshing =
    volunteersQuery.isFetching || liveSearchTrimmed !== debouncedSearch;

  const exportFilters = useMemo<VolunteerExportFilters>(
    () => ({
      subdistrictCode: queryFilters.subdistrictCode,
      villageNo: queryFilters.villageNo,
      healthServiceCode: queryFilters.healthServiceCode,
      severity: queryFilters.severity,
      ruleCode: queryFilters.ruleCode,
      presenceStatus: queryFilters.presenceStatus,
      allowanceStatus: queryFilters.allowanceStatus,
      hasNote: queryFilters.hasNote,
      q: liveSearchTrimmed || null,
    }),
    [queryFilters, liveSearchTrimmed],
  );

  const data = volunteersQuery.data;
  const total = data?.pagination.total ?? 0;
  const totalPages = data?.pagination.totalPages ?? 0;
  const districtTotal = data?.pagination.districtTotal ?? 0;

  return (
    <div className="space-y-4">
      {/* Workspace Title Strip */}
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            ตรวจสอบรายชื่อ อสม. (Volunteer Audit Workspace)
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            กรองและค้นหาระเบียน อสม. อ.สอง (5406) แบบแบ่งหน้าฝั่งเซิร์ฟเวอร์ —
            ปิดบังเลขประจำตัวประชาชนโดยค่าเริ่มต้น
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/25 bg-primary-soft px-2.5 py-1 text-xs font-medium text-primary-hover">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>PII Masked by Default</span>
        </span>
      </header>

      {/* Sticky Filter & Action Bar */}
      <VolunteerFilterBar
        draft={draft}
        villages={data?.filterOptions.villages ?? []}
        healthServices={data?.filterOptions.healthServices ?? []}
        total={total}
        districtTotal={districtTotal}
        hasActiveFilters={hasActiveFilters}
        isFetching={volunteersQuery.isFetching}
        onPatchDraft={onPatchDraft}
        onChangeSubdistrict={onChangeSubdistrict}
        onChangeSearchText={onChangeSearchText}
        onClearFilters={onClearFilters}
        onExportClick={handleExportClick}
      />

      {/* Main Content States */}
      {volunteersQuery.isPending ? (
        <section className="rounded-xl border border-border bg-card p-6 shadow-[var(--shadow-card)]">
          <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <RefreshCw
              className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none"
              aria-hidden="true"
            />
            <span>กำลังโหลดรายชื่อ อสม. จากฐานข้อมูล D1...</span>
          </div>
        </section>
      ) : volunteersQuery.isError ? (
        <section className="rounded-xl border border-critical-border bg-critical-bg p-6 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-2.5 text-critical-fg">
              <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold">ไม่สามารถโหลดรายชื่อ อสม. ได้</h2>
                <p className="mt-1 text-sm">{volunteersQuery.error.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void volunteersQuery.refetch()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-critical-border bg-card px-3.5 py-2 text-sm font-medium text-critical-fg transition-colors duration-150 hover:bg-critical-bg motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>ลองใหม่อีกครั้ง</span>
            </button>
          </div>
        </section>
      ) : districtTotal === 0 ? (
        <section className="rounded-xl border border-border bg-card p-6 shadow-[var(--shadow-card)]">
          <div className="max-w-xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-info-border bg-info-bg px-2.5 py-0.5 font-mono text-xs font-medium text-info-fg">
              <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              NO SYNCED VOLUNTEERS
            </span>
            <h2 className="text-base font-semibold text-foreground">
              ยังไม่มีระเบียน อสม. ในฐานข้อมูล D1
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              เริ่มต้นซิงก์ข้อมูลจากระบบ ThaiPHC เพื่อดึงข้อมูลทั้ง 6 แท็บและแสดงรายชื่อตรวจสอบคุณภาพที่นี่
            </p>
            <button
              type="button"
              onClick={onNavigateSync}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>ไปหน้าซิงก์ข้อมูล ThaiPHC</span>
            </button>
          </div>
        </section>
      ) : !volunteersQuery.data || volunteersQuery.data.items.length === 0 ? (
        <section className="rounded-xl border border-border bg-card p-6 text-center shadow-[var(--shadow-card)]">
          <p className="text-sm font-medium text-foreground">
            ไม่พบรายชื่อ อสม. ที่ตรงกับเงื่อนไขตัวกรองปัจจุบัน
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            ลองปรับเปลี่ยนเงื่อนไขการค้นหา หรือล้างตัวกรองเพื่อดูข้อมูลทั้งหมดในอำเภอสอง
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={onClearFilters}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-input bg-card px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <FilterX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>ล้างตัวกรองทั้งหมด</span>
            </button>
          ) : null}
        </section>
      ) : (
        <VolunteerAuditTable
          items={volunteersQuery.data.items}
          page={volunteersQuery.data.pagination.page}
          pageSize={volunteersQuery.data.pagination.pageSize}
          total={total}
          totalPages={totalPages}
          onChangePage={onChangePage}
          onChangePageSize={onChangePageSize}
          onInspectVolunteer={handleInspectVolunteer}
        />
      )}

      {selectedVolunteer ? (
        <VolunteerDetailDrawer
          key={selectedVolunteer.osmId}
          osmId={selectedVolunteer.osmId}
          fallbackName={selectedVolunteer.fullName}
          apiClient={apiClient}
          returnFocusTo={selectedVolunteer.triggerElement}
          onClose={handleCloseDrawer}
        />
      ) : null}

      {exportModalOpen ? (
        <DualModeExportModal
          apiClient={apiClient}
          filters={exportFilters}
          estimatedCount={total}
          isCountRefreshing={isExportCountRefreshing}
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
