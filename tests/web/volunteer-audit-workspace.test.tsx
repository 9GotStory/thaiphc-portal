import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SONG_SUBDISTRICTS,
  UNASSIGNED_HEALTH_SERVICE_CODE,
  UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
  type DashboardSummaryResponse,
  type VolunteerAuditListItem,
  type VolunteerListFilters,
  type VolunteerListResponse,
  type VolunteerPageSize,
} from "../../shared/contracts.ts";
import { App } from "../../src/App.tsx";
import { createMockPortalApi } from "../../src/api/mock-portal-api.ts";
import { PortalApiError, type PortalApiClient } from "../../src/api/portal-api-client.ts";

function renderApp(apiClient: PortalApiClient) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <App apiClient={apiClient} />
    </QueryClientProvider>,
  );
}

const MOCK_VOLUNTEERS: VolunteerAuditListItem[] = [
  {
    osmId: "osm-001",
    osmCode: "0054060001",
    fullName: "นางมาลี ศรีสุข",
    citizenIdMasked: "1-5406-xxxxx-xx-x",
    subdistrictCode: "540601",
    subdistrictNameTh: "บ้านหนุน",
    villageNo: "1",
    villageCode: "540601001",
    villageNameTh: "บ้านหนุนเหนือ",
    healthServiceCode: UNASSIGNED_HEALTH_SERVICE_CODE,
    healthServiceNameTh: UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
    isHealthServiceUnassigned: true,
    presenceStatus: "ACTIVE",
    allowanceStatus: "1",
    severity: "CRITICAL",
    openCriticalCount: 4,
    openWarningCount: 1,
    openDefects: [
      { ruleCode: "CRITICAL_HEALTH_SERVICE_ID", severity: "CRITICAL", labelTh: "สังกัดหน่วยบริการ" },
      { ruleCode: "CRITICAL_PHONE", severity: "CRITICAL", labelTh: "เบอร์โทรศัพท์" },
      { ruleCode: "CRITICAL_POSTAL_CODE", severity: "CRITICAL", labelTh: "รหัสไปรษณีย์" },
      {
        ruleCode: "CRITICAL_BANK_ACCOUNT_NUMBER",
        severity: "CRITICAL",
        labelTh: "เลขบัญชีธนาคาร (รับค่าป่วยการ)",
      },
      { ruleCode: "WARNING_TRAININGS_EMPTY", severity: "WARNING", labelTh: "ประวัติการอบรม" },
    ],
    latestNote: {
      id: 11,
      followUpStatus: "NOTIFIED_FACILITY",
      noteText: "แจ้ง รพ.สต.บ้านหนุนแล้ว",
      authorEmail: "officer.song@moph.go.th",
      updatedAtUtc: "2026-11-26T08:00:00.000Z",
    },
    detailSyncedAtUtc: "2026-11-26T09:00:00.000Z",
  },
  {
    osmId: "osm-002",
    osmCode: "0054060002",
    fullName: "นางสาวปราณี แก้วใส",
    citizenIdMasked: "3-5406-xxxxx-xx-x",
    subdistrictCode: "540602",
    subdistrictNameTh: "บ้านกลาง",
    villageNo: "3",
    villageCode: "540602003",
    villageNameTh: "บ้านกลางใหม่",
    healthServiceCode: "GA0006420",
    healthServiceNameTh: "รพ.สต.บ้านกลาง",
    isHealthServiceUnassigned: false,
    presenceStatus: "ACTIVE",
    allowanceStatus: "2",
    severity: "WARNING",
    openCriticalCount: 0,
    openWarningCount: 1,
    openDefects: [
      { ruleCode: "WARNING_TRAININGS_EMPTY", severity: "WARNING", labelTh: "ประวัติการอบรม" },
    ],
    latestNote: null,
    detailSyncedAtUtc: "2026-11-26T09:00:00.000Z",
  },
  {
    osmId: "osm-003",
    osmCode: "0054060003",
    fullName: "นายสมชาย ใจดี",
    citizenIdMasked: "1-5406-xxxxx-xx-x",
    subdistrictCode: "540601",
    subdistrictNameTh: "บ้านหนุน",
    villageNo: "2",
    villageCode: "540601002",
    villageNameTh: "บ้านหนุนใต้",
    healthServiceCode: "GA0006419",
    healthServiceNameTh: "รพ.สต.บ้านหนุน",
    isHealthServiceUnassigned: false,
    presenceStatus: "MISSING_IN_SOURCE",
    allowanceStatus: "0",
    severity: "CLEAN",
    openCriticalCount: 0,
    openWarningCount: 0,
    openDefects: [],
    latestNote: null,
    detailSyncedAtUtc: "2026-11-20T09:00:00.000Z",
  },
];

function buildMockVolunteerResponse(
  filters?: VolunteerListFilters,
  allItems: VolunteerAuditListItem[] = MOCK_VOLUNTEERS,
): VolunteerListResponse {
  const page = filters?.page ?? 1;
  const pageSize: VolunteerPageSize = filters?.pageSize ?? 25;

  const filtered = allItems.filter((item) => {
    if (filters?.subdistrictCode && item.subdistrictCode !== filters.subdistrictCode) {
      return false;
    }
    if (filters?.villageNo && item.villageNo !== filters.villageNo) {
      return false;
    }
    if (filters?.healthServiceCode && item.healthServiceCode !== filters.healthServiceCode) {
      return false;
    }
    if (filters?.severity && item.severity !== filters.severity) {
      return false;
    }
    if (
      filters?.ruleCode &&
      !item.openDefects.some((defect) => defect.ruleCode === filters.ruleCode)
    ) {
      return false;
    }
    if (filters?.presenceStatus && item.presenceStatus !== filters.presenceStatus) {
      return false;
    }
    if (filters?.allowanceStatus && item.allowanceStatus !== filters.allowanceStatus) {
      return false;
    }
    if (filters?.hasNote === true && !item.latestNote) {
      return false;
    }
    if (filters?.hasNote === false && item.latestNote) {
      return false;
    }
    if (filters?.q) {
      const needle = filters.q.trim();
      if (
        needle.length > 0 &&
        !item.fullName.includes(needle) &&
        !(item.osmCode ?? "").includes(needle)
      ) {
        return false;
      }
    }
    return true;
  });

  const total = filtered.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
  const offset = (page - 1) * pageSize;

  return {
    items: filtered.slice(offset, offset + pageSize),
    pagination: {
      page,
      pageSize,
      total,
      totalPages,
      districtTotal: allItems.length,
    },
    appliedFilters: {
      subdistrictCode: filters?.subdistrictCode ?? null,
      villageNo: filters?.villageNo ?? null,
      healthServiceCode: filters?.healthServiceCode ?? null,
      severity: filters?.severity ?? null,
      ruleCode: filters?.ruleCode ?? null,
      presenceStatus: filters?.presenceStatus ?? null,
      allowanceStatus: filters?.allowanceStatus ?? null,
      hasNote: filters?.hasNote ?? null,
      hasSearchQuery: Boolean(filters?.q?.trim()),
    },
    filterOptions: {
      villages: [
        {
          subdistrictCode: "540601",
          villageNo: "1",
          villageCode: "540601001",
          villageNameTh: "บ้านหนุนเหนือ",
        },
        {
          subdistrictCode: "540601",
          villageNo: "2",
          villageCode: "540601002",
          villageNameTh: "บ้านหนุนใต้",
        },
        {
          subdistrictCode: "540602",
          villageNo: "3",
          villageCode: "540602003",
          villageNameTh: "บ้านกลางใหม่",
        },
      ],
      healthServices: [
        {
          code: UNASSIGNED_HEALTH_SERVICE_CODE,
          nameTh: UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
          subdistrictCode: null,
          isUnassigned: true,
        },
        {
          code: "GA0006419",
          nameTh: "รพ.สต.บ้านหนุน",
          subdistrictCode: "540601",
          isUnassigned: false,
        },
        {
          code: "GA0006420",
          nameTh: "รพ.สต.บ้านกลาง",
          subdistrictCode: "540602",
          isUnassigned: false,
        },
      ],
    },
  };
}

const POPULATED_DASHBOARD: DashboardSummaryResponse = {
  hasData: true,
  totalDistrictProfiles: 3,
  filters: { subdistrictCode: null, healthServiceCode: null },
  lastSync: {
    runId: "sync_20261126_001",
    syncMode: "INCREMENTAL",
    status: "COMPLETED",
    startedAtUtc: "2026-11-26T09:00:00.000Z",
    finishedAtUtc: "2026-11-26T09:01:00.000Z",
  },
  kpis: {
    activeTotal: 2,
    cleanCount: 0,
    cleanPercent: 0,
    criticalCount: 1,
    criticalPercent: 50,
    warningOnlyCount: 1,
    warningOnlyPercent: 50,
    missingInSourceCount: 1,
  },
  topMissingFields: [
    {
      ruleCode: "CRITICAL_POSTAL_CODE",
      severity: "CRITICAL",
      section: "tab1_address",
      fieldName: "postal_code",
      labelTh: "รหัสไปรษณีย์",
      affectedCount: 1,
      affectedPercent: 50,
    },
  ],
  subdistricts: SONG_SUBDISTRICTS.map((s) => ({
    subdistrictCode: s.code,
    subdistrictNameTh: s.nameTh,
    activeTotal: s.code === "540601" || s.code === "540602" ? 1 : 0,
    cleanCount: 0,
    cleanPercent: 0,
    criticalCount: s.code === "540601" ? 1 : 0,
    warningOnlyCount: s.code === "540602" ? 1 : 0,
    missingInSourceCount: s.code === "540601" ? 1 : 0,
  })),
  healthServices: [
    {
      healthServiceCode: UNASSIGNED_HEALTH_SERVICE_CODE,
      healthServiceNameTh: UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
      primarySubdistrictCode: null,
      primarySubdistrictNameTh: null,
      isUnassigned: true,
      activeTotal: 1,
      cleanCount: 0,
      cleanPercent: 0,
      criticalCount: 1,
      warningOnlyCount: 0,
      missingInSourceCount: 0,
    },
    {
      healthServiceCode: "GA0006420",
      healthServiceNameTh: "รพ.สต.บ้านกลาง",
      primarySubdistrictCode: "540602",
      primarySubdistrictNameTh: "บ้านกลาง",
      isUnassigned: false,
      activeTotal: 1,
      cleanCount: 0,
      cleanPercent: 0,
      criticalCount: 0,
      warningOnlyCount: 1,
      missingInSourceCount: 0,
    },
  ],
  filterOptions: {
    healthServices: [
      {
        code: UNASSIGNED_HEALTH_SERVICE_CODE,
        nameTh: UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
        subdistrictCode: null,
        isUnassigned: true,
      },
      {
        code: "GA0006420",
        nameTh: "รพ.สต.บ้านกลาง",
        subdistrictCode: "540602",
        isUnassigned: false,
      },
    ],
  },
};

describe("Seam 2 — Volunteer Audit Workspace, Multi-Filter Search & Dashboard Drill-Down", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn(() => {
      throw new Error("Seam 2 tests must never invoke live network fetch()");
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("renders the 8-column Volunteer Audit table with strict masked citizen IDs, wrapped missing-field chips (+N overflow), unassigned badge, MISSING_IN_SOURCE pill, and Tracking Note preview", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi({
      dashboardSummary: POPULATED_DASHBOARD,
      volunteers: (filters) => buildMockVolunteerResponse(filters),
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");

    await user.click(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));

    const table = await screen.findByRole("table", { name: /ตารางตรวจสอบรายชื่อ อสม\./ });
    const headers = within(table).getAllByRole("columnheader");
    expect(headers).toHaveLength(8);
    expect(headers.map((h) => h.textContent?.trim())).toEqual([
      "ชื่อ-นามสกุล / รหัส อสม.",
      "เลขบัตรประชาชน",
      "พื้นที่",
      "หน่วยบริการ",
      "ระดับปัญหา",
      "รายการข้อมูลไม่สมบูรณ์",
      "บันทึกติดตาม",
      "จัดการ",
    ]);

    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(3);

    // Row 1: CRITICAL, unassigned health service, masked citizen ID, 5 defects -> 3 chips + "+2 อื่นๆ", Tracking Note pill
    expect(rows[0]).toHaveTextContent("นางมาลี ศรีสุข");
    expect(rows[0]).toHaveTextContent("0054060001");
    expect(rows[0]).toHaveTextContent("1-5406-xxxxx-xx-x");
    expect(rows[0]).toHaveTextContent("ต.บ้านหนุน หมู่ 1");
    expect(rows[0]).toHaveTextContent("ยังไม่ระบุ");
    expect(rows[0]).toHaveTextContent("CRITICAL");
    expect(rows[0]).toHaveTextContent("สังกัดหน่วยบริการ");
    expect(rows[0]).toHaveTextContent("เบอร์โทรศัพท์");
    expect(rows[0]).toHaveTextContent("รหัสไปรษณีย์");
    expect(rows[0]).toHaveTextContent("+2 อื่นๆ");
    expect(rows[0]).toHaveTextContent("แจ้ง รพ.สต. แล้ว");
    expect(within(rows[0]!).getByRole("button", { name: /เปิดโปรไฟล์/ })).toBeInTheDocument();

    // Row 3: MISSING_IN_SOURCE pill in col 1, CLEAN status, muted "—" for missing note
    expect(rows[2]).toHaveTextContent("นายสมชาย ใจดี");
    expect(rows[2]).toHaveTextContent("ไม่พบในต้นทาง");
    expect(rows[2]).toHaveTextContent("CLEAN");

    // Result summary count
    expect(screen.getByText(/พบ 3 จาก 3 รายการ/)).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("supports subdistrict-scoped villages, debounced search and additional filters", async () => {
    const user = userEvent.setup();
    const receivedFilters: Array<VolunteerListFilters | undefined> = [];
    const api = createMockPortalApi({
      dashboardSummary: POPULATED_DASHBOARD,
      volunteers: (filters) => {
        receivedFilters.push(filters);
        return buildMockVolunteerResponse(filters);
      },
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await screen.findByRole("table", { name: /ตารางตรวจสอบรายชื่อ อสม\./ });

    await user.click(screen.getByText("ตัวกรองเพิ่มเติม"));
    const villageSelect = screen.getByLabelText("หมู่ที่");
    expect(villageSelect).toBeDisabled();

    // Select subdistrict 540601 -> unlocks village select with only 540601 villages (หมู่ 1 & หมู่ 2)
    await user.selectOptions(screen.getByLabelText("ตำบล"), "540601");
    expect(villageSelect).toBeEnabled();
    const villageOptions = within(villageSelect).getAllByRole("option");
    expect(villageOptions.map((o) => o.textContent)).toEqual([
      "ทุกหมู่",
      "หมู่ 1 บ้านหนุนเหนือ",
      "หมู่ 2 บ้านหนุนใต้",
    ]);

    await user.selectOptions(villageSelect, "1");
    await user.selectOptions(screen.getByLabelText("การมีบันทึกติดตาม"), "true");
    await user.selectOptions(screen.getByLabelText("สิทธิ์ค่าป่วยการ"), "1");

    expect(await screen.findByText(/พบ 1 จาก 3 รายการ/)).toBeInTheDocument();
    expect(receivedFilters.at(-1)).toMatchObject({
      subdistrictCode: "540601",
      villageNo: "1",
      hasNote: true,
      allowanceStatus: "1",
      page: 1,
    });

    await user.selectOptions(screen.getByLabelText("ตำบล"), "540602");
    expect(villageSelect).toHaveValue("");
    expect(
      within(villageSelect)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["ทุกหมู่", "หมู่ 3 บ้านกลางใหม่"]);
    expect(receivedFilters.at(-1)).toMatchObject({
      subdistrictCode: "540602",
      villageNo: null,
      page: 1,
    });

    // Clear all filters restores full 3 rows & disables village select again
    await user.click(screen.getByRole("button", { name: /ล้างตัวกรอง/ }));
    expect(await screen.findByText(/พบ 3 จาก 3 รายการ/)).toBeInTheDocument();
    expect(villageSelect).toBeDisabled();

    // Debounced text search: rapid typing of 5 characters triggers a single debounced query
    const callsBeforeSearch = receivedFilters.length;
    const searchInput = screen.getByPlaceholderText(/ชื่อ-สกุล \/ เลขบัตร \/ รหัส อสม\./);
    await user.type(searchInput, "ปราณี");

    await waitFor(() => {
      expect(screen.getByText(/พบ 1 จาก 3 รายการ/)).toBeInTheDocument();
    });
    expect(receivedFilters.at(-1)?.q).toBe("ปราณี");
    expect(receivedFilters.length - callsBeforeSearch).toBeLessThanOrEqual(2);

    await user.click(screen.getByRole("button", { name: /ล้างคำค้นหา/ }));
    await user.selectOptions(screen.getByLabelText("สถานะในต้นทาง"), "MISSING_IN_SOURCE");
    expect(await screen.findByText(/พบ 1 จาก 3 รายการ/)).toBeInTheDocument();
    expect(receivedFilters.at(-1)?.presenceStatus).toBe("MISSING_IN_SOURCE");
  });

  it("says that a citizen ID needs all 13 digits", async () => {
    const user = userEvent.setup();
    renderApp(createMockPortalApi({ volunteers: buildMockVolunteerResponse }));
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));

    const searchInput = await screen.findByLabelText("ค้นหา อสม.");
    expect(searchInput).toHaveAccessibleDescription("เลขบัตรประชาชนต้องพิมพ์ครบ 13 หลัก");
    expect(screen.getByText("เลขบัตรประชาชนต้องพิมพ์ครบ 13 หลัก")).not.toHaveClass("sr-only");
  });

  it("does not repeat a citizen ID search by itself when the operator returns to the tab or the workspace", async () => {
    const user = userEvent.setup();
    const getVolunteers = vi.fn(async (filters?: VolunteerListFilters) =>
      buildMockVolunteerResponse(filters),
    );
    renderApp({ ...createMockPortalApi(), getVolunteers });
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    const searchInput = await screen.findByLabelText("ค้นหา อสม.");
    const returnToTab = () =>
      act(async () => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });

    try {
      await user.type(searchInput, "ปราณี");
      await screen.findByText(/พบ 1 จาก 3 รายการ/);
      getVolunteers.mockClear();
      await returnToTab();
      // Other searches still refresh, so this test does exercise the return to the tab.
      await waitFor(() => expect(getVolunteers).toHaveBeenCalledOnce());

      await user.clear(searchInput);
      await user.type(searchInput, "3-5406-00000-04-4");
      await screen.findByText(/พบ 0 จาก 3 รายการ/);
      getVolunteers.mockClear();
      await returnToTab();
      expect(getVolunteers).not.toHaveBeenCalled();

      // Reopening the workspace shows the same result without searching again.
      await user.click(screen.getByRole("link", { name: /แดชบอร์ด/ }));
      await waitFor(() => expect(searchInput).not.toBeInTheDocument());
      await user.click(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
      expect(await screen.findByText(/พบ 0 จาก 3 รายการ/)).toBeVisible();
      expect(getVolunteers).not.toHaveBeenCalled();
    } finally {
      focusManager.setFocused(undefined);
    }
  });

  it("explains in Thai that the search text is too long", async () => {
    const user = userEvent.setup();
    const getVolunteers = vi.fn(async (filters?: VolunteerListFilters) => {
      if ((filters?.q?.length ?? 0) > 100) {
        throw new PortalApiError(400, "SEARCH_TEXT_TOO_LONG", "Search text must be at most 100.");
      }
      return buildMockVolunteerResponse(filters);
    });
    renderApp({ ...createMockPortalApi(), getVolunteers });
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));

    await user.click(await screen.findByLabelText("ค้นหา อสม."));
    await user.paste("ก".repeat(101));

    expect(await screen.findByText(/คำค้นหายาวเกิน 100 ตัวอักษร/)).toBeVisible();
  });

  it("handles keyboard-operable pagination boundaries and 25 / 50 / 100 page size changes", async () => {
    const user = userEvent.setup();
    const manyVolunteers: VolunteerAuditListItem[] = Array.from({ length: 30 }, (_, idx) => {
      const seq = String(idx + 1).padStart(3, "0");
      return {
        ...MOCK_VOLUNTEERS[0]!,
        osmId: `osm-page-${seq}`,
        osmCode: `005406${seq}`,
        fullName: `นางทดสอบ ลำดับ ${seq}`,
      };
    });

    const api = createMockPortalApi({
      dashboardSummary: POPULATED_DASHBOARD,
      volunteers: (filters) => buildMockVolunteerResponse(filters, manyVolunteers),
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));

    const table = await screen.findByRole("table", { name: /ตารางตรวจสอบรายชื่อ อสม\./ });
    expect(within(table).getAllByRole("row").slice(1)).toHaveLength(25);
    expect(screen.getByText(/หน้า 1 \/ 2/)).toBeInTheDocument();

    const prevButton = screen.getByRole("button", { name: /หน้าก่อนหน้า/ });
    const nextButton = screen.getByRole("button", { name: /หน้าถัดไป/ });
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    // Navigate to page 2 -> remaining 5 rows, next disabled, prev enabled
    await user.click(nextButton);
    expect(await screen.findByText(/หน้า 2 \/ 2/)).toBeInTheDocument();
    expect(within(table).getAllByRole("row").slice(1)).toHaveLength(5);
    expect(prevButton).toBeEnabled();
    expect(nextButton).toBeDisabled();

    // Change pageSize to 50 -> resets to page 1 / 1 with all 30 rows
    await user.selectOptions(screen.getByLabelText("แสดงหน้าละ"), "50");
    expect(await screen.findByText(/หน้า 1 \/ 1/)).toBeInTheDocument();
    expect(within(table).getAllByRole("row").slice(1)).toHaveLength(30);
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeDisabled();
  });

  it("resets server pagination on filter removal or search and retains the search scope in portal navigation", async () => {
    const user = userEvent.setup();
    const manyVolunteers = Array.from({ length: 30 }, (_, index) => ({
      ...MOCK_VOLUNTEERS[0]!,
      osmId: `osm-reset-${index}`,
      fullName: `อสม.ทดสอบ ${index}`,
    }));
    const api = createMockPortalApi({
      dashboardSummary: POPULATED_DASHBOARD,
      volunteers: (filters) => buildMockVolunteerResponse(filters, manyVolunteers),
    });
    const getVolunteers = api.getVolunteers;
    const listRequests = vi.spyOn(api, "getVolunteers");

    renderApp(api);
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await user.selectOptions(screen.getByLabelText("ตำบล"), "540601");
    await screen.findByText(/หน้า 1 \/ 2/);
    await user.click(screen.getByRole("button", { name: "หน้าถัดไป" }));
    await screen.findByText(/หน้า 2 \/ 2/);

    await user.click(screen.getByRole("button", { name: "นำตัวกรอง ตำบล: 540601 บ้านหนุน ออก" }));
    await screen.findByText(/หน้า 1 \/ 2/);
    expect(listRequests).toHaveBeenLastCalledWith(
      expect.objectContaining({ subdistrictCode: null, page: 1 }),
    );
    await user.click(screen.getByRole("button", { name: "หน้าถัดไป" }));
    await screen.findByText(/หน้า 2 \/ 2/);

    let releaseScopedList!: () => void;
    const scopedListReady = new Promise<void>((resolve) => {
      releaseScopedList = resolve;
    });
    listRequests.mockImplementation(async (filters) => {
      if (filters?.healthServiceCode === "UNASSIGNED" && filters.q === null) {
        await scopedListReady;
      }
      return getVolunteers(filters);
    });

    await user.selectOptions(screen.getByLabelText("หน่วยบริการ"), "UNASSIGNED");
    expect(screen.getByText("กำลังอัปเดตรายชื่อ…")).toBeVisible();
    expect(screen.queryByRole("button", { name: "หน้าถัดไป" })).not.toBeInTheDocument();
    expect(screen.queryByText("อสม.ทดสอบ 29")).not.toBeInTheDocument();
    releaseScopedList();
    await screen.findByText(/หน้า 1 \/ 2/);
    expect(listRequests).toHaveBeenLastCalledWith(
      expect.objectContaining({ healthServiceCode: "UNASSIGNED", page: 1 }),
    );
    await user.click(screen.getByRole("button", { name: "หน้าถัดไป" }));
    await screen.findByText(/หน้า 2 \/ 2/);

    await user.type(screen.getByRole("textbox", { name: "ค้นหา อสม." }), "ทดสอบ 29");
    await screen.findByText(/พบ 1 จาก 30 รายการ/);
    expect(listRequests).toHaveBeenLastCalledWith(
      expect.objectContaining({ healthServiceCode: "UNASSIGNED", q: "ทดสอบ 29", page: 1 }),
    );
    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    await user.click(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    expect(screen.getByRole("textbox", { name: "ค้นหา อสม." })).toHaveValue("ทดสอบ 29");
    expect(screen.getByLabelText("หน่วยบริการ")).toHaveValue("UNASSIGNED");
    expect(await screen.findByText(/พบ 1 จาก 30 รายการ/)).toBeInTheDocument();
    // Per spec.md L42: URL carries only the primary path; filters, pagination, and search stay in memory
    expect(window.location.pathname).toBe("/volunteers");
    expect(window.location.search).toBe("");
  });

  it("shows Dashboard filters outside the additional controls and removes them independently", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi({
      dashboardSummary: POPULATED_DASHBOARD,
      volunteers: (filters) => buildMockVolunteerResponse(filters),
    });
    const listRequests = vi.spyOn(api, "getVolunteers");

    renderApp(api);
    await user.click(await screen.findByRole("button", { name: /รหัสไปรษณีย์/ }));
    const rule = await screen.findByRole("button", { name: "นำตัวกรอง เกณฑ์: รหัสไปรษณีย์ ออก" });
    const active = screen.getByRole("button", { name: "นำตัวกรอง สถานะ: พบในต้นทาง ออก" });
    expect(screen.getByLabelText("เกณฑ์ตรวจคุณภาพ (Quality Rule)")).not.toBeVisible();
    expect(listRequests).toHaveBeenLastCalledWith(
      expect.objectContaining({
        ruleCode: "CRITICAL_POSTAL_CODE",
        presenceStatus: "ACTIVE",
        page: 1,
      }),
    );

    await user.click(rule);
    expect(rule).not.toBeInTheDocument();
    expect(active).toBeInTheDocument();
    expect(await screen.findByText(/พบ 2 จาก 3 รายการ/)).toBeInTheDocument();
    expect(listRequests).toHaveBeenLastCalledWith(
      expect.objectContaining({ ruleCode: null, presenceStatus: "ACTIVE", page: 1 }),
    );
    await user.click(active);
    expect(await screen.findByText(/พบ 3 จาก 3 รายการ/)).toBeInTheDocument();
    expect(listRequests).toHaveBeenLastCalledWith(
      expect.objectContaining({ ruleCode: null, presenceStatus: null, page: 1 }),
    );
  });

  it("does not offer a Dashboard drill-down that the list would refuse", async () => {
    const malformed = { healthServiceCode: "รอตรวจสอบ", healthServiceNameTh: "รอตรวจสอบ" };
    renderApp(
      createMockPortalApi({
        dashboardSummary: {
          ...POPULATED_DASHBOARD,
          healthServices: [
            ...POPULATED_DASHBOARD.healthServices,
            { ...POPULATED_DASHBOARD.healthServices[1]!, ...malformed },
          ],
        },
      }),
    );

    expect(await screen.findByText("รหัสหน่วยบริการไม่ถูกต้อง")).toBeVisible();
    expect(screen.queryByRole("button", { name: "ดูรายชื่อ รอตรวจสอบ" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ดูรายชื่อ รพ.สต.บ้านกลาง" })).toBeEnabled();
  });

  it("waits for the confirmed Dashboard scope and opens the matching first page from Critical", async () => {
    const user = userEvent.setup();
    let resolveScopedSummary!: (summary: DashboardSummaryResponse) => void;
    const scopedSummary = new Promise<DashboardSummaryResponse>((resolve) => {
      resolveScopedSummary = resolve;
    });
    const api = createMockPortalApi({
      dashboardSummary: (filters) => ({
        ...POPULATED_DASHBOARD,
        filters: {
          subdistrictCode: filters?.subdistrictCode ?? null,
          healthServiceCode: filters?.healthServiceCode ?? null,
        },
      }),
      volunteers: (filters) => buildMockVolunteerResponse(filters),
    });
    const getSummary = api.getDashboardSummary;
    vi.spyOn(api, "getDashboardSummary").mockImplementation((filters) =>
      filters?.healthServiceCode ? scopedSummary : getSummary(filters),
    );
    const listRequests = vi.spyOn(api, "getVolunteers");

    renderApp(api);
    await screen.findByRole("button", { name: /มีข้อบกพร่องสำคัญ/ });
    await user.selectOptions(screen.getByLabelText("กรองตามตำบล"), "540601");
    await user.selectOptions(screen.getByLabelText("กรองตามหน่วยบริการ"), "UNASSIGNED");
    const updating = await screen.findByRole("button", { name: /มีข้อบกพร่องสำคัญ/ });
    expect(updating).toBeDisabled();
    expect(screen.getByRole("button", { name: /มีข้อสังเกตข้ามแท็บ/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /MISSING_IN_SOURCE/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /รหัสไปรษณีย์/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^540601.*บ้านหนุน/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /ดูรายชื่อ.*ยังไม่ระบุหน่วยบริการ/ })).toBeDisabled();
    expect(listRequests).not.toHaveBeenCalled();

    resolveScopedSummary({
      ...POPULATED_DASHBOARD,
      filters: { subdistrictCode: "540601", healthServiceCode: "UNASSIGNED" },
    });
    const critical = await screen.findByRole("button", {
      name: /มีข้อบกพร่องสำคัญ.*1 คน.*บ้านหนุน.*ยังไม่ระบุหน่วยบริการ/,
    });
    expect(critical).toBeEnabled();
    expect(screen.getByRole("button", { name: /540602.*บ้านกลาง/ })).toBeDisabled();
    await user.click(critical);

    expect(await screen.findByText("นางมาลี ศรีสุข")).toBeInTheDocument();
    expect(screen.queryByText("นายสมชาย ใจดี")).not.toBeInTheDocument();
    expect(listRequests).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 1,
        subdistrictCode: "540601",
        healthServiceCode: "UNASSIGNED",
        severity: "CRITICAL",
        presenceStatus: "ACTIVE",
      }),
    );
    expect(window.location.pathname).toBe("/volunteers");
    expect(window.location.search).toBe("");

    const scopedDrilldowns = [
      { name: /มีข้อสังเกตข้ามแท็บ/, severity: "WARNING", presenceStatus: "ACTIVE" },
      { name: /MISSING_IN_SOURCE/, severity: null, presenceStatus: "MISSING_IN_SOURCE" },
      { name: /รหัสไปรษณีย์/, ruleCode: "CRITICAL_POSTAL_CODE", presenceStatus: "ACTIVE" },
      { name: /^540601.*บ้านหนุน/, severity: null, presenceStatus: "ACTIVE" },
      { name: /ดูรายชื่อ.*ยังไม่ระบุหน่วยบริการ/, severity: null, presenceStatus: "ACTIVE" },
    ];
    for (const { name, ...expected } of scopedDrilldowns) {
      await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
      await user.click(await screen.findByRole("button", { name }));
      await waitFor(() =>
        expect(listRequests).toHaveBeenLastCalledWith(
          expect.objectContaining({
            page: 1,
            subdistrictCode: "540601",
            healthServiceCode: "UNASSIGNED",
            ...expected,
          }),
        ),
      );
    }
  });

  it("transfers exact filters from Dashboard KPI cards, Top Missing Field bars, subdistrict rows, and health-service rows directly into the Volunteer Audit Workspace", async () => {
    const user = userEvent.setup();
    const receivedFilters: Array<VolunteerListFilters | undefined> = [];
    const api = createMockPortalApi({
      dashboardSummary: POPULATED_DASHBOARD,
      volunteers: (filters) => {
        receivedFilters.push(filters);
        return buildMockVolunteerResponse(filters);
      },
    });

    renderApp(api);

    // 1. Click CRITICAL KPI card -> severity=CRITICAL + presenceStatus=ACTIVE pre-applied (matching Dashboard ACTIVE scope)
    await user.click(await screen.findByRole("button", { name: /มีข้อบกพร่องสำคัญ/ }));
    expect(await screen.findByLabelText("ระดับปัญหา")).toHaveValue("CRITICAL");
    expect(receivedFilters.at(-1)).toMatchObject({
      severity: "CRITICAL",
      presenceStatus: "ACTIVE",
      page: 1,
    });
    expect(screen.getByText(/พบ 1 จาก 3 รายการ/)).toBeInTheDocument();

    // 2. Return to Dashboard & click Top Missing Field bar -> ruleCode=CRITICAL_POSTAL_CODE + presenceStatus=ACTIVE pre-applied
    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    await user.click(await screen.findByRole("button", { name: /รหัสไปรษณีย์/ }));
    expect(await screen.findByLabelText("เกณฑ์ตรวจคุณภาพ (Quality Rule)")).toHaveValue(
      "CRITICAL_POSTAL_CODE",
    );
    expect(receivedFilters.at(-1)).toMatchObject({
      ruleCode: "CRITICAL_POSTAL_CODE",
      severity: null,
      presenceStatus: "ACTIVE",
      page: 1,
    });

    // 3. Return to Dashboard & click subdistrict 540601 row -> subdistrict=540601 + presenceStatus=ACTIVE pre-applied & village unlocked
    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    const subdistrictTable = await screen.findByRole("table", { name: /ตารางความสมบูรณ์รายตำบล/ });
    await user.click(within(subdistrictTable).getByRole("button", { name: /540601.*บ้านหนุน/ }));
    expect(await screen.findByLabelText("ตำบล")).toHaveValue("540601");
    expect(screen.getByLabelText("หมู่ที่")).toBeEnabled();
    expect(receivedFilters.at(-1)).toMatchObject({
      subdistrictCode: "540601",
      presenceStatus: "ACTIVE",
      page: 1,
    });

    // 4. Return to Dashboard & click Unassigned health-service row -> healthService=UNASSIGNED + presenceStatus=ACTIVE pre-applied
    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    const unassignedBtn = await screen.findByRole("button", {
      name: new RegExp(`ดูรายชื่อ.*${UNASSIGNED_HEALTH_SERVICE_LABEL_TH.replace(/[()]/g, "\\$&")}`),
    });
    await user.click(unassignedBtn);
    expect(await screen.findByLabelText("หน่วยบริการ")).toHaveValue(UNASSIGNED_HEALTH_SERVICE_CODE);
    expect(receivedFilters.at(-1)).toMatchObject({
      healthServiceCode: UNASSIGNED_HEALTH_SERVICE_CODE,
      presenceStatus: "ACTIVE",
      page: 1,
    });

    // 5. Return to Dashboard & click MISSING_IN_SOURCE KPI card -> the status filter is visible
    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    await user.click(await screen.findByRole("button", { name: /MISSING_IN_SOURCE/ }));
    expect(
      await screen.findByRole("button", { name: "นำตัวกรอง สถานะ: ไม่พบในต้นทาง ออก" }),
    ).toBeVisible();
    expect(receivedFilters.at(-1)).toMatchObject({
      presenceStatus: "MISSING_IN_SOURCE",
      page: 1,
    });

    // The same filter finds the retired volunteers, whom the list leaves out by default
    const presenceSelect = screen.getByLabelText("สถานะในต้นทาง");
    expect(within(presenceSelect).getByRole("option", { name: /ทั้งหมด/ })).toHaveTextContent(
      "ทั้งหมด (ไม่รวมพ้นสภาพ)",
    );
    await user.selectOptions(presenceSelect, "พ้นสภาพ");
    expect(await screen.findByRole("button", { name: "นำตัวกรอง สถานะ: พ้นสภาพ ออก" })).toBeVisible();
    expect(receivedFilters.at(-1)).toMatchObject({ presenceStatus: "RETIRED", page: 1 });

    // 6. Return to Dashboard & click ACTIVE, CLEAN (0 ACTIVE rows — excludes MISSING_IN_SOURCE), and WARNING KPI cards
    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    await user.click(await screen.findByRole("button", { name: /อสม\. ในรายชื่อปกติทั้งหมด/ }));
    expect(
      await screen.findByRole("button", { name: "นำตัวกรอง สถานะ: พบในต้นทาง ออก" }),
    ).toBeVisible();
    expect(receivedFilters.at(-1)).toMatchObject({ presenceStatus: "ACTIVE", page: 1 });

    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    await user.click(await screen.findByRole("button", { name: /ข้อมูลสมบูรณ์ 100%/ }));
    expect(await screen.findByLabelText("ระดับปัญหา")).toHaveValue("CLEAN");
    expect(receivedFilters.at(-1)).toMatchObject({
      severity: "CLEAN",
      presenceStatus: "ACTIVE",
      page: 1,
    });
    expect(await screen.findByText(/พบ 0 จาก 3 รายการ/)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    await user.click(await screen.findByRole("button", { name: /มีข้อสังเกตข้ามแท็บ/ }));
    expect(await screen.findByLabelText("ระดับปัญหา")).toHaveValue("WARNING");
    expect(receivedFilters.at(-1)).toMatchObject({
      severity: "WARNING",
      presenceStatus: "ACTIVE",
      page: 1,
    });

    // 7. Clearing filters and navigating away & back via Top Nav must NOT resurrect the old drill-down
    await user.click(screen.getByRole("button", { name: /ล้างตัวกรอง/ }));
    expect(await screen.findByText(/พบ 3 จาก 3 รายการ/)).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    await user.click(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    expect(await screen.findByLabelText("ระดับปัญหา")).toHaveValue("");
    expect(screen.getByText(/พบ 3 จาก 3 รายการ/)).toBeInTheDocument();
  });
});
