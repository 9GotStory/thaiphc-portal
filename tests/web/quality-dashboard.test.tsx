import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SONG_SUBDISTRICTS,
  UNASSIGNED_HEALTH_SERVICE_CODE,
  UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
  type DashboardSummaryFilters,
  type DashboardSummaryResponse,
  type SyncRunSummary,
} from "../../shared/contracts.ts";
import { App } from "../../src/App.tsx";
import {
  createMockPortalApi,
  EMPTY_MOCK_DASHBOARD_SUMMARY,
} from "../../src/api/mock-portal-api.ts";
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

function buildPopulatedDashboardSummary(
  filters?: DashboardSummaryFilters,
): DashboardSummaryResponse {
  const isBanNunOnly = filters?.subdistrictCode === "540601";

  return {
    hasData: true,
    totalDistrictProfiles: 1574,
    filters: {
      subdistrictCode: filters?.subdistrictCode ?? null,
      healthServiceCode: filters?.healthServiceCode ?? null,
    },
    lastSync: {
      runId: "sync_20261126_001",
      syncMode: "INCREMENTAL",
      status: "COMPLETED",
      startedAtUtc: "2026-11-26T09:00:00.000Z",
      finishedAtUtc: "2026-11-26T09:01:25.000Z",
    },
    kpis: isBanNunOnly
      ? {
          activeTotal: 220,
          cleanCount: 140,
          cleanPercent: 63.6,
          criticalCount: 60,
          criticalPercent: 27.3,
          warningOnlyCount: 20,
          warningOnlyPercent: 9.1,
          missingInSourceCount: 1,
        }
      : {
          activeTotal: 1571,
          cleanCount: 980,
          cleanPercent: 62.4,
          criticalCount: 412,
          criticalPercent: 26.2,
          warningOnlyCount: 179,
          warningOnlyPercent: 11.4,
          missingInSourceCount: 3,
        },
    topMissingFields: isBanNunOnly
      ? [
          {
            ruleCode: "CRITICAL_POSTAL_CODE",
            severity: "CRITICAL",
            section: "tab1_address",
            fieldName: "postal_code",
            labelTh: "รหัสไปรษณีย์",
            affectedCount: 45,
            affectedPercent: 20.5,
          },
        ]
      : [
          {
            ruleCode: "CRITICAL_POSTAL_CODE",
            severity: "CRITICAL",
            section: "tab1_address",
            fieldName: "postal_code",
            labelTh: "รหัสไปรษณีย์",
            affectedCount: 310,
            affectedPercent: 19.7,
          },
          {
            ruleCode: "CRITICAL_PHONE",
            severity: "CRITICAL",
            section: "tab1_general",
            fieldName: "phone",
            labelTh: "เบอร์โทรศัพท์",
            affectedCount: 145,
            affectedPercent: 9.2,
          },
          {
            ruleCode: "WARNING_TRAININGS_EMPTY",
            severity: "WARNING",
            section: "tab5_trainings",
            fieldName: "trainings",
            labelTh: "ประวัติการอบรม",
            affectedCount: 120,
            affectedPercent: 7.6,
          },
        ],
    subdistricts: SONG_SUBDISTRICTS.map((s, idx) => ({
      subdistrictCode: s.code,
      subdistrictNameTh: s.nameTh,
      activeTotal: isBanNunOnly ? (s.code === "540601" ? 220 : 0) : 180 + idx * 5,
      cleanCount: isBanNunOnly ? (s.code === "540601" ? 140 : 0) : 110 + idx * 3,
      cleanPercent: isBanNunOnly ? (s.code === "540601" ? 63.6 : 0) : 61.1,
      criticalCount: isBanNunOnly ? (s.code === "540601" ? 60 : 0) : 50 + idx,
      warningOnlyCount: isBanNunOnly ? (s.code === "540601" ? 20 : 0) : 20,
      missingInSourceCount: s.code === "540601" ? 1 : 0,
    })),
    healthServices: [
      {
        healthServiceCode: UNASSIGNED_HEALTH_SERVICE_CODE,
        healthServiceNameTh: UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
        primarySubdistrictCode: null,
        primarySubdistrictNameTh: null,
        isUnassigned: true,
        activeTotal: 19,
        cleanCount: 0,
        cleanPercent: 0,
        criticalCount: 19,
        warningOnlyCount: 0,
        missingInSourceCount: 0,
      },
      {
        healthServiceCode: "GA0006419",
        healthServiceNameTh: "รพ.สต.บ้านหนุน",
        primarySubdistrictCode: "540601",
        primarySubdistrictNameTh: "บ้านหนุน",
        isUnassigned: false,
        activeTotal: 201,
        cleanCount: 140,
        cleanPercent: 69.7,
        criticalCount: 41,
        warningOnlyCount: 20,
        missingInSourceCount: 1,
      },
      {
        healthServiceCode: "GA0006420",
        healthServiceNameTh: "รพ.สต.บ้านกลาง",
        primarySubdistrictCode: "540602",
        primarySubdistrictNameTh: "บ้านกลาง",
        isUnassigned: false,
        activeTotal: 185,
        cleanCount: 120,
        cleanPercent: 64.9,
        criticalCount: 45,
        warningOnlyCount: 20,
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

describe("Seam 2 — Quality Dashboard UI via PortalApiClient (MockPortalApi)", () => {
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

  it("renders a calm first-run empty state when D1 has 0 synced volunteers and navigates to Manual Sync Console on CTA click", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi({
      dashboardSummary: EMPTY_MOCK_DASHBOARD_SUMMARY,
    });

    renderApp(api);

    expect(
      await screen.findByRole("heading", { name: /ภาพรวมคุณภาพข้อมูล อสม\. — อ\.สอง \(5406\)/ }),
    ).toBeInTheDocument();
    const startSyncCta = await screen.findByRole("button", {
      name: "ไปหน้า Manual Sync เพื่อเริ่มซิงก์",
    });
    expect(startSyncCta).toBeInTheDocument();
    expect(screen.getByText("ยังไม่มีรอบซิงก์ที่จบ")).toBeInTheDocument();

    await user.click(startSyncCta);
    expect(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it.each([null, "RUNNING", "PAUSED", "FAILED", "COMPLETED"] as const)(
    "shows no completed run when the API supplies %s without a qualifying finish time",
    async (status) => {
      const summary = buildPopulatedDashboardSummary();
      renderApp(
        createMockPortalApi({
          dashboardSummary: {
            ...summary,
            lastSync: status && {
              ...summary.lastSync!,
              status,
              finishedAtUtc: status === "FAILED" ? "2026-11-26T09:01:25.000Z" : null,
            },
          },
        }),
      );

      expect(await screen.findByText("ยังไม่มีรอบซิงก์ที่จบ")).toBeInTheDocument();
      expect(screen.queryByText(/26\/11\/2569 16:0[01]/)).not.toBeInTheDocument();
    },
  );

  it("shows loading and a retryable error while the completed run is unknown", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi({ dashboardSummary: buildPopulatedDashboardSummary() });
    let rejectSummary!: (reason: Error) => void;
    vi.spyOn(api, "getDashboardSummary").mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectSummary = reject;
      }),
    );
    renderApp(api);

    expect(await screen.findByText(/กำลังโหลดภาพรวมคุณภาพข้อมูล/)).toBeInTheDocument();
    expect(screen.queryByText("ยังไม่มีรอบซิงก์ที่จบ")).not.toBeInTheDocument();
    rejectSummary(new Error("Dashboard unavailable"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Dashboard unavailable");
    expect(screen.queryByText("ยังไม่มีรอบซิงก์ที่จบ")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "ลองใหม่อีกครั้ง" }));
    expect(await screen.findByRole("button", { name: /รอบซิงก์ที่จบล่าสุด/ })).toBeInTheDocument();
  });

  it.each(["available", "outside recent history", "history unavailable"])(
    "opens the completed Subdistrict Refresh and its failures (%s)",
    async (historyState) => {
      const user = userEvent.setup();
      const summary = buildPopulatedDashboardSummary();
      const lastSync = { ...summary.lastSync!, syncMode: "SUBDISTRICT_REFRESH" as const };
      const completed: SyncRunSummary = {
        ...lastSync,
        targetSubdistrictCode: "540601",
        startedByEmail: "operator@example.test",
        heartbeatAtUtc: "2026-11-26T09:01:25.000Z",
        totalInSource: 2,
        unchangedCount: 0,
        totalQueued: 2,
        processedCount: 2,
        succeededCount: 1,
        failedCount: 1,
        missingInSourceCount: 0,
        retiredCount: 0,
        remainingPending: 0,
        unexpectedFields: [],
        errorSummary: null,
      };
      const newerFailed = {
        ...completed,
        runId: "newer-failed-run",
        status: "FAILED" as const,
        startedAtUtc: "2026-11-26T10:00:00.000Z",
        finishedAtUtc: "2026-11-26T10:01:00.000Z",
      };
      const api = createMockPortalApi({
        dashboardSummary: { ...summary, lastSync },
        syncRuns: [newerFailed, completed],
        syncFailuresByRun: {
          [lastSync.runId]: [
            {
              runId: lastSync.runId,
              osmId: "synthetic-failed-profile",
              volunteerName: null,
              osmCode: null,
              subdistrictCode: null,
              attempts: 1,
              lastErrorCode: "HTTP_502",
              processedAtUtc: null,
            },
          ],
        },
      });
      if (historyState === "history unavailable") {
        vi.spyOn(api, "getSyncRuns").mockRejectedValue(new Error("History unavailable"));
      } else if (historyState !== "available") {
        vi.spyOn(api, "getSyncRuns").mockResolvedValue({ runs: [newerFailed] });
      }
      const getFailures = vi.spyOn(api, "getSyncRunFailures");
      const retryFailed = vi.spyOn(api, "retryFailedSync");
      renderApp(api);

      const completedSync = await screen.findByRole("button", { name: /รอบซิงก์ที่จบล่าสุด/ });
      expect(completedSync).toHaveTextContent("26/11/2569 16:01:25");
      expect(completedSync).toHaveTextContent("SUBDISTRICT_REFRESH");
      expect(screen.getByText(/รอบที่จบอาจมีรายการล้มเหลวหรือซิงก์เฉพาะตำบล/)).toBeInTheDocument();
      await user.click(completedSync);

      expect(window.location.pathname + window.location.search).toBe("/sync");
      if (historyState === "available") {
        const run = await screen.findByRole("button", { name: new RegExp(lastSync.runId) });
        expect(run).toHaveAttribute("aria-expanded", "true");
        expect(
          within(run.closest("li")!).getByText("540601 บ้านหนุน", { selector: "dd" }),
        ).toBeInTheDocument();
      } else {
        expect(await screen.findByText(/รายละเอียดขอบเขตของรอบนี้/)).toBeInTheDocument();
        if (historyState === "history unavailable") {
          expect(screen.getByRole("alert")).toHaveTextContent("History unavailable");
        }
      }
      const failures = await screen.findByRole("region", { name: /รายการที่ดึงข้อมูลล้มเหลว/ });
      expect(await within(failures).findByText("HTTP_502")).toBeInTheDocument();
      expect(getFailures).toHaveBeenCalledExactlyOnceWith(lastSync.runId);

      if (historyState === "available") {
        window.history.back();
        await screen.findByRole("button", { name: /รอบซิงก์ที่จบล่าสุด/ });
        window.history.forward();
        await waitFor(() => expect(window.location.pathname).toBe("/sync"));
        expect(
          await screen.findByRole("button", { name: new RegExp(lastSync.runId) }),
        ).toHaveAttribute("aria-expanded", "true");
        expect(await screen.findByText("HTTP_502")).toBeInTheDocument();
      } else {
        await user.click(
          within(failures).getByRole("button", { name: /ลองใหม่เฉพาะรายการที่ล้มเหลว/ }),
        );
        expect(await within(failures).findByText(/ไม่พบรายการที่ค้างสถานะล้มเหลว/)).toBeInTheDocument();
        expect(retryFailed).toHaveBeenCalledExactlyOnceWith(lastSync.runId);
      }
    },
  );

  it("renders all 5 KPI cards, descending Top Missing Fields bars with direct count/% labels, 8-subdistrict table, pinned Unassigned health-service row, and filter re-querying", async () => {
    const user = userEvent.setup();
    const receivedFilters: Array<DashboardSummaryFilters | undefined> = [];
    const api = createMockPortalApi({
      dashboardSummary: (filters) => {
        receivedFilters.push(filters);
        return buildPopulatedDashboardSummary(filters);
      },
    });

    renderApp(api);

    // 5 KPI cards rendered with exact values
    const kpiRegion = await screen.findByRole("region", { name: /ตัวชี้วัดคุณภาพข้อมูลระดับอำเภอ/ });
    expect(within(kpiRegion).getByText("1,571")).toBeInTheDocument();
    expect(within(kpiRegion).getByText("980")).toBeInTheDocument();
    expect(within(kpiRegion).getByText("62.4%")).toBeInTheDocument();
    expect(within(kpiRegion).getByText("412")).toBeInTheDocument();
    expect(within(kpiRegion).getByText("179")).toBeInTheDocument();
    expect(within(kpiRegion).getByText("3")).toBeInTheDocument();

    // Top Missing Fields horizontal bars with direct count & % labels
    const topFieldsSection = screen.getByRole("region", { name: /ฟิลด์ข้อมูลไม่สมบูรณ์สูงสุด/ });
    expect(within(topFieldsSection).getByText("รหัสไปรษณีย์")).toBeInTheDocument();
    expect(within(topFieldsSection).getByText("310")).toBeInTheDocument();
    expect(within(topFieldsSection).getByText("19.7%")).toBeInTheDocument();
    expect(within(topFieldsSection).getByText("เบอร์โทรศัพท์")).toBeInTheDocument();
    expect(within(topFieldsSection).getByText("ประวัติการอบรม")).toBeInTheDocument();

    // 8-subdistrict completion table contains all 8 Song subdistricts
    const subdistrictTable = screen.getByRole("table", { name: /ตารางความสมบูรณ์รายตำบล/ });
    const subdistrictRows = within(subdistrictTable).getAllByRole("row").slice(1);
    expect(subdistrictRows).toHaveLength(8);
    expect(within(subdistrictTable).getByText(/บ้านหนุน/)).toBeInTheDocument();
    expect(within(subdistrictTable).getByText(/เตาปูน/)).toBeInTheDocument();

    // Health-Service breakdown table pins Unassigned as the very first body row — even after sorting by another column
    const healthServiceTable = screen.getByRole("table", { name: /ตารางความสมบูรณ์รายหน่วยบริการ/ });
    const healthServiceRows = within(healthServiceTable).getAllByRole("row").slice(1);
    expect(healthServiceRows).toHaveLength(3);
    expect(healthServiceRows[0]).toHaveTextContent(UNASSIGNED_HEALTH_SERVICE_LABEL_TH);
    expect(healthServiceRows[0]).toHaveTextContent("19");

    await user.click(within(healthServiceTable).getByRole("button", { name: /อสม\. ทั้งหมด/ }));
    const sortedHealthServiceRows = within(healthServiceTable).getAllByRole("row").slice(1);
    expect(sortedHealthServiceRows[0]).toHaveTextContent(UNASSIGNED_HEALTH_SERVICE_LABEL_TH);

    // Selecting a subdistrict dropdown re-queries getDashboardSummary with subdistrictCode
    const subdistrictSelect = screen.getByLabelText(/กรองตามตำบล/);
    await user.selectOptions(subdistrictSelect, "540601");

    expect(await within(kpiRegion).findByText("220")).toBeInTheDocument();
    expect(receivedFilters.some((f) => f?.subdistrictCode === "540601")).toBe(true);
  });

  it("drills down into the Volunteer Audit tab with matching filter context when clicking a KPI card, Top Missing Field bar, subdistrict row, or health-service row", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi({
      dashboardSummary: buildPopulatedDashboardSummary(),
      volunteers: (filters) => ({
        items: [],
        pagination: { page: 1, pageSize: 25, total: 0, totalPages: 0, districtTotal: 1571 },
        appliedFilters: {
          subdistrictCode: filters?.subdistrictCode ?? null,
          villageNo: filters?.villageNo ?? null,
          healthServiceCode: filters?.healthServiceCode ?? null,
          severity: filters?.severity ?? null,
          ruleCode: filters?.ruleCode ?? null,
          presenceStatus: filters?.presenceStatus ?? null,
          allowanceStatus: filters?.allowanceStatus ?? null,
          hasNote: filters?.hasNote ?? null,
          hasSearchQuery: Boolean(filters?.q),
        },
        filterOptions: {
          villages: [],
          healthServices: [
            {
              code: UNASSIGNED_HEALTH_SERVICE_CODE,
              nameTh: UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
              subdistrictCode: null,
              isUnassigned: true,
            },
          ],
        },
      }),
    });

    renderApp(api);

    // 1. Click CRITICAL KPI card -> navigates to volunteers tab with severity=CRITICAL
    const criticalKpiButton = await screen.findByRole("button", { name: /มีข้อบกพร่องสำคัญ/ });
    await user.click(criticalKpiButton);
    expect(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(await screen.findByLabelText("ระดับปัญหา")).toHaveValue("CRITICAL");

    // 2. Return and click Top Missing Field bar for postal_code -> ruleCode=CRITICAL_POSTAL_CODE
    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    const postalBarButton = await screen.findByRole("button", { name: /รหัสไปรษณีย์/ });
    await user.click(postalBarButton);
    expect(
      await screen.findByRole("button", { name: "นำตัวกรอง เกณฑ์: รหัสไปรษณีย์ ออก" }),
    ).toBeVisible();

    // 3. Return and click subdistrict row 540601 -> subdistrictCode=540601
    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    const subdistrictTable = await screen.findByRole("table", { name: /ตารางความสมบูรณ์รายตำบล/ });
    await user.click(within(subdistrictTable).getByRole("button", { name: /540601.*บ้านหนุน/ }));
    expect(await screen.findByLabelText("ตำบล")).toHaveValue("540601");

    // 4. Return and click Unassigned health-service drill-down button -> healthServiceCode=UNASSIGNED
    await user.click(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ }));
    const unassignedAction = await screen.findByRole("button", {
      name: new RegExp(`ดูรายชื่อ.*${UNASSIGNED_HEALTH_SERVICE_LABEL_TH.replace(/[()]/g, "\\$&")}`),
    });
    await user.click(unassignedAction);
    expect(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(await screen.findByLabelText("หน่วยบริการ")).toHaveValue(UNASSIGNED_HEALTH_SERVICE_CODE);
  });

  it("shows a neutral empty-scope notice instead of a green passed banner when activeTotal is 0 under active filters", async () => {
    const user = userEvent.setup();
    const emptyScopedSummary: DashboardSummaryResponse = {
      ...buildPopulatedDashboardSummary({
        subdistrictCode: "540601",
        healthServiceCode: "GA0006420",
      }),
      kpis: {
        activeTotal: 0,
        cleanCount: 0,
        cleanPercent: 0,
        criticalCount: 0,
        criticalPercent: 0,
        warningOnlyCount: 0,
        warningOnlyPercent: 0,
        missingInSourceCount: 0,
      },
      topMissingFields: [],
    };
    const api = createMockPortalApi({
      dashboardSummary: (filters) =>
        filters?.subdistrictCode === "540601" && filters?.healthServiceCode === "GA0006420"
          ? emptyScopedSummary
          : buildPopulatedDashboardSummary(filters),
    });
    renderApp(api);

    await user.selectOptions(await screen.findByLabelText("กรองตามตำบล"), "540601");
    await user.selectOptions(screen.getByLabelText("กรองตามหน่วยบริการ"), "GA0006420");
    expect(window.location.search).toBe("");

    const topFieldsSection = await screen.findByRole("region", {
      name: /ฟิลด์ข้อมูลไม่สมบูรณ์สูงสุด/,
    });
    expect(
      await within(topFieldsSection).findByText("ไม่พบ อสม. ปกติภายใต้ตัวกรองปัจจุบัน"),
    ).toBeVisible();
    expect(within(topFieldsSection).queryByText(/ผ่านเกณฑ์คุณภาพข้อมูล/)).not.toBeInTheDocument();

    await user.click(within(topFieldsSection).getByRole("button", { name: "ล้างตัวกรอง" }));
    expect(await screen.findByText("1,571")).toBeInTheDocument();
  });

  it("celebrates zero CRITICAL defects with a calm green hero card and drills into WARNING when activeTotal > 0", async () => {
    const user = userEvent.setup();
    const cleanCriticalSummary: DashboardSummaryResponse = {
      ...buildPopulatedDashboardSummary(),
      kpis: {
        activeTotal: 1571,
        cleanCount: 1560,
        cleanPercent: 99.3,
        criticalCount: 0,
        criticalPercent: 0,
        warningOnlyCount: 11,
        warningOnlyPercent: 0.7,
        missingInSourceCount: 0,
      },
      topMissingFields: [],
    };
    const api = createMockPortalApi({
      dashboardSummary: cleanCriticalSummary,
    });
    const getVolunteers = vi.spyOn(api, "getVolunteers");

    renderApp(api);

    expect(await screen.findByText(/ไม่พบข้อบกพร่องสำคัญ/)).toBeInTheDocument();
    expect(screen.getByText("CRITICAL (0 คน)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /ตรวจรายการ Warning \(11\)/ }));
    await waitFor(() =>
      expect(getVolunteers).toHaveBeenCalledWith(expect.objectContaining({ severity: "WARNING" })),
    );
  });

  it("offers an inline Cloudflare Access re-authentication button when a mid-session dashboard request rejects with 401 (including non-JSON HTTP_401)", async () => {
    const api = createMockPortalApi();
    vi.spyOn(api, "getDashboardSummary").mockRejectedValueOnce(
      new PortalApiError(401, "HTTP_401", "Request failed with status 401"),
    );

    renderApp(api);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/เซสชัน Cloudflare Access หมดอายุ/);
    expect(alert).not.toHaveTextContent(/ระบบต้นทาง ThaiPHC/);
    expect(
      screen.getByRole("button", { name: /เข้าสู่ระบบผ่าน Cloudflare Access อีกครั้ง/ }),
    ).toBeInTheDocument();
  });
});
