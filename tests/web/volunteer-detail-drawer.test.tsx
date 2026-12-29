import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getQualityDefectReasonLabelTh,
  type TrackingNoteItem,
  type VolunteerAuditListItem,
  type VolunteerListFilters,
  type VolunteerListResponse,
  type VolunteerPiiRevealResponse,
  type VolunteerProfileDetailResponse,
} from "../../shared/contracts.ts";
import { App } from "../../src/App.tsx";
import { createMockPortalApi } from "../../src/api/mock-portal-api.ts";
import { PortalApiError, type PortalApiClient } from "../../src/api/portal-api-client.ts";

function renderApp(apiClient: PortalApiClient, staleTime = 0) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <App apiClient={apiClient} />
    </QueryClientProvider>,
  );
}

const MOCK_LIST_ITEM: VolunteerAuditListItem = {
  osmId: "osm-drawer-01",
  osmCode: "0054060101",
  fullName: "นายสมชาย ใจดี",
  citizenIdMasked: "1-5406-xxxxx-xx-x",
  subdistrictCode: "540601",
  subdistrictNameTh: "บ้านหนุน",
  villageNo: "1",
  villageCode: "540601001",
  villageNameTh: "บ้านหนุนเหนือ",
  healthServiceCode: "GA0006419",
  healthServiceNameTh: "รพ.สต.บ้านหนุน",
  isHealthServiceUnassigned: false,
  presenceStatus: "ACTIVE",
  allowanceStatus: "1",
  severity: "CRITICAL",
  openCriticalCount: 2,
  openWarningCount: 0,
  openDefects: [
    { ruleCode: "CRITICAL_PHONE", severity: "CRITICAL", labelTh: "เบอร์โทรศัพท์" },
    {
      ruleCode: "CRITICAL_BANK_ACCOUNT_NUMBER",
      severity: "CRITICAL",
      labelTh: "เลขบัญชีธนาคาร (รับค่าป่วยการ)",
    },
  ],
  latestNote: null,
  detailSyncedAtUtc: "2026-11-26T09:00:00.000Z",
};

const MOCK_LIST_RESPONSE: VolunteerListResponse = {
  items: [MOCK_LIST_ITEM],
  pagination: {
    page: 1,
    pageSize: 25,
    total: 1,
    totalPages: 1,
    districtTotal: 1,
  },
  appliedFilters: {
    subdistrictCode: null,
    villageNo: null,
    healthServiceCode: null,
    severity: null,
    ruleCode: null,
    presenceStatus: null,
    allowanceStatus: null,
    hasNote: null,
    hasSearchQuery: false,
  },
  filterOptions: {
    villages: [],
    healthServices: [],
  },
};

function makeMockDetail(): VolunteerProfileDetailResponse {
  return {
    osmId: "osm-drawer-01",
    osmCode: "0054060101",
    fullName: "นายสมชาย ใจดี",
    presenceStatus: "ACTIVE",
    retirement: null,
    isBasicRecord: false,
    severity: "CRITICAL",
    openCriticalCount: 2,
    openWarningCount: 0,
    general: {
      citizenIdMasked: "1-5406-xxxxx-xx-x",
      hasCitizenId: true,
      prefixId: "01",
      prefixNameTh: "นาย",
      firstName: "สมชาย",
      lastName: "ใจดี",
      phone: "0000000000",
      email: "somchai@example.test",
      profileImage: null,
      gender: "male",
      osmYear: "2560",
      osmRegisteredDate: "2017-01-15",
      birthDate: "1985-04-12",
      maritalStatus: "married",
      numberOfChildren: 1,
      occupationId: "occ-01",
      occupationNameTh: "เกษตรกรรม",
      educationId: "edu-02",
      educationNameTh: "มัธยมศึกษาตอนปลาย",
      bloodType: "O",
      volunteerStatus: "already_volunteer",
      isSmartphoneOwner: true,
    },
    address: {
      addressNumber: "12/3",
      alley: "ซอย 1",
      street: "ถนนสอง-แพร่",
      villageNo: "01",
      villageName: null,
      villageCode: "540601001",
      villageNameTh: "บ้านหนุนเหนือ",
      subdistrictId: "540601",
      subdistrictNameTh: "บ้านหนุน",
      districtId: "5406",
      districtNameTh: "สอง",
      provinceId: "54",
      provinceNameTh: "แพร่",
      postalCode: "54120",
      healthServiceId: "GA0006419",
      healthServiceCode: "GA0006419",
      healthServiceNameTh: "รพ.สต.บ้านหนุน",
      isHealthServiceUnassigned: false,
    },
    spouse: {
      citizenIdMasked: "1-5406-xxxxx-xx-x",
      hasCitizenId: true,
      prefixId: "02",
      prefixNameTh: "นาง",
      firstName: "มาลี",
      lastName: "ใจดี",
      phone: "0812345678",
      gender: "female",
      birthDate: "1987-06-20",
      occupationId: "occ-02",
      occupationNameTh: "ค้าขาย",
      educationId: "edu-01",
      educationNameTh: "ประถมศึกษา",
      bloodType: "A",
      isSameAddress: true,
      addressNumber: "12/3",
      alley: null,
      street: null,
      villageNo: "01",
      villageName: null,
      villageNameTh: "บ้านหนุนเหนือ",
      provinceId: "54",
      provinceNameTh: "แพร่",
      districtId: "5406",
      districtNameTh: "สอง",
      subdistrictId: "540601",
      subdistrictNameTh: "บ้านหนุน",
      postalCode: "54120",
    },
    children: [
      {
        orderOfChildren: 1,
        citizenIdMasked: "3-5406-xxxxx-xx-x",
        hasCitizenId: true,
        prefixId: "03",
        prefixNameTh: "เด็กชาย",
        firstName: "ต้นกล้า",
        lastName: "ใจดี",
        phone: null,
        gender: "male",
        birthDate: "2010-05-01",
        occupationId: "occ-03",
        occupationNameTh: "นักเรียน/นักศึกษา",
        educationId: "edu-01",
        educationNameTh: "ประถมศึกษา",
        bloodType: "O",
        isSameAddress: true,
        addressNumber: null,
        alley: null,
        street: null,
        villageNo: null,
        villageName: null,
        villageNameTh: null,
        provinceId: "54",
        provinceNameTh: "แพร่",
        districtId: "5406",
        districtNameTh: "สอง",
        subdistrictId: "540601",
        subdistrictNameTh: "บ้านหนุน",
        postalCode: null,
      },
    ],
    officialPositions: [
      {
        id: 1,
        positionId: "pos-01",
        positionNameTh: "ประธาน อสม. หมู่บ้าน",
        customTitle: null,
        recordId: "op-1",
        legacyCode: "L01",
      },
    ],
    specialSkills: [
      {
        id: 1,
        skillId: "sk-01",
        skillNameTh: "อสม. เชี่ยวชาญการดูแลผู้สูงอายุ",
        customSkill: "ดูแลผู้สูงอายุติดเตียง",
      },
    ],
    clubPositions: [
      {
        id: 1,
        clubPositionId: "club-01",
        clubPositionNameTh: "กรรมการชมรม อสม. ตำบล",
        appointedLevel: "subdistrict",
        termStartYear: "2567",
        termEndYear: "2571",
        appointedDate: "2024-03-01",
        imagePath: null,
        certificatePath: null,
      },
    ],
    trainings: [
      {
        id: 1,
        recordId: "trn-1",
        courseId: "crs-01",
        courseNameTh: "หลักสูตร อสม. มาตรฐาน (43 ชั่วโมง)",
        legacyCode: "T01",
        trainedYear: "2568",
        topic: "การคัดกรองโรคไม่ติดต่อเรื้อรัง",
        channel: "onsite",
        elearningCourseKey: null,
      },
    ],
    elearning: {
      meta: { total_completed: 1 },
      courses: [
        {
          courseKey: "el-ncd-2568",
          label: "หลักสูตร NCDs ออนไลน์",
          note: "ผ่านเกณฑ์ 100%",
          selectableUntil: null,
          curriculumId: "cur-01",
          completed: true,
          completedAt: "2026-02-10T09:00:00.000Z",
          completedLessons: 5,
          totalLessons: 5,
        },
      ],
    },
    allowanceAndSystem: {
      allowanceStatus: "1",
      osmShowbbody: "1",
      newRegistrationAllowanceStatus: "eligible",
      bankId: "478fa3bb-942d-4605-9cb6-db82d263ea05",
      bankNameTh: "ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (ธ.ก.ส.)",
      bankAccountNumberMasked: "xxx-x-xx432-1",
      hasBankAccountNumber: true,
      isActive: true,
      approvalStatus: "approved",
      osmStatus: "",
      approvalDate: "2024-01-10T00:00:00.000Z",
      sourceCreatedAt: "2024-01-01T00:00:00.000Z",
      sourceUpdatedAt: "2026-11-26T08:00:00.000Z",
      createdBy: {
        id: "u1",
        name: "จนท.บันทึก",
        positionName: "นักวิชาการสาธารณสุข",
        scopeLabel: null,
        scopeLevel: null,
      },
      updatedBy: {
        id: "u2",
        name: "จนท.แก้ไข",
        positionName: null,
        scopeLabel: "อ.สอง",
        scopeLevel: null,
      },
      approvedBy: {
        id: "u3",
        name: "สสอ.สอง",
        positionName: null,
        scopeLabel: null,
        scopeLevel: "district",
      },
      lastSeenRunId: "sync_20261126_001",
      detailSyncedAtUtc: "2026-11-26T09:00:00.000Z",
      unexpectedFields: [],
    },
    defects: {
      open: [
        {
          ruleCode: "CRITICAL_PHONE",
          severity: "CRITICAL",
          section: "tab1_general",
          fieldName: "phone",
          labelTh: "เบอร์โทรศัพท์",
          defectReason: "MISSING_OR_PLACEHOLDER",
          defectReasonTh: getQualityDefectReasonLabelTh("MISSING_OR_PLACEHOLDER"),
          status: "OPEN",
          firstDetectedAtUtc: "2026-11-20T09:00:00.000Z",
          lastDetectedAtUtc: "2026-11-26T09:00:00.000Z",
          resolvedAtUtc: null,
        },
        {
          ruleCode: "CRITICAL_BANK_ACCOUNT_NUMBER",
          severity: "CRITICAL",
          section: "tab6_allowance",
          fieldName: "bank_account_number",
          labelTh: "เลขบัญชีธนาคาร (รับค่าป่วยการ)",
          defectReason: "INVALID_DUMMY_VALUE",
          defectReasonTh: getQualityDefectReasonLabelTh("INVALID_DUMMY_VALUE"),
          status: "OPEN",
          firstDetectedAtUtc: "2026-11-20T09:00:00.000Z",
          lastDetectedAtUtc: "2026-11-26T09:00:00.000Z",
          resolvedAtUtc: null,
        },
      ],
      resolved: [
        {
          ruleCode: "CRITICAL_POSTAL_CODE",
          severity: "CRITICAL",
          section: "tab1_address",
          fieldName: "postal_code",
          labelTh: "รหัสไปรษณีย์",
          defectReason: "MISSING_OR_PLACEHOLDER",
          defectReasonTh: getQualityDefectReasonLabelTh("MISSING_OR_PLACEHOLDER"),
          status: "RESOLVED",
          firstDetectedAtUtc: "2026-11-20T09:00:00.000Z",
          lastDetectedAtUtc: "2026-11-20T09:00:00.000Z",
          resolvedAtUtc: "2026-11-25T10:30:00.000Z",
        },
      ],
    },
    trackingNotes: [],
  };
}

describe("Seam 2 — Six-Section Volunteer Profile Detail Drawer, Audited PII Reveal & Tracking Notes", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn(() => {
      throw new Error("Seam 2 tests must never invoke live network fetch()");
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("opens the accessible slide-over Detail Drawer across all 6 ThaiPHC tabs with resolved lookup labels, inline defect highlights, collapsible resolved history, Escape dismissal, and focus restoration", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi({
      volunteers: MOCK_LIST_RESPONSE,
      volunteerDetails: { "osm-drawer-01": makeMockDetail() },
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));

    const inspectButton = await screen.findByRole("button", {
      name: /เปิดโปรไฟล์ นายสมชาย ใจดี/,
    });
    await user.click(inspectButton);

    const dialog = await screen.findByRole("dialog", { name: /นายสมชาย ใจดี/ });
    expect(dialog).toHaveAttribute("aria-modal", "true");

    // Verify all 6 ThaiPHC tab names exist in the tablist
    const tablist = within(dialog).getByRole("tablist");
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs).toHaveLength(6);
    expect(tabs.map((t) => t.textContent)).toEqual([
      expect.stringContaining("ข้อมูลทั่วไปและครอบครัว"),
      expect.stringContaining("ตำแหน่งทางการ"),
      expect.stringContaining("ความชำนาญพิเศษ"),
      expect.stringContaining("ตำแหน่งชมรม"),
      expect.stringContaining("การอบรมและ e-Learning"),
      expect.stringContaining("สิทธิ์ค่าป่วยการและประวัติระบบ"),
    ]);
    tabs[0]!.focus();
    await user.keyboard("{End}");
    expect(tabs[5]).toHaveFocus();
    expect(tabs[5]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowRight}");
    expect(tabs[0]).toHaveFocus();

    // Tab 1: resolved lookups + inline defect highlight on phone field
    const tab1Panel = within(dialog).getByRole("tabpanel");
    expect(tab1Panel).toHaveTextContent("เกษตรกรรม");
    expect(tab1Panel).toHaveTextContent("มัธยมศึกษาตอนปลาย");
    expect(tab1Panel).toHaveTextContent("บ้านหนุนเหนือ");
    expect(tab1Panel).toHaveTextContent("รพ.สต.บ้านหนุน");
    expect(tab1Panel).toHaveTextContent("มาลี");
    expect(tab1Panel).toHaveTextContent("ต้นกล้า");
    // Inline defect highlight on phone field
    const phoneField = within(tab1Panel).getByTestId("profile-field-phone");
    expect(phoneField).toHaveAttribute("data-defect-severity", "CRITICAL");
    expect(phoneField).toHaveTextContent(getQualityDefectReasonLabelTh("MISSING_OR_PLACEHOLDER"));

    // Collapsible resolved defects history starts collapsed and reveals resolved item when expanded
    const resolvedToggle = within(dialog).getByRole("button", {
      name: /รายการที่แก้ไขแล้ว/,
    });
    expect(resolvedToggle).toHaveAttribute("aria-expanded", "false");
    expect(within(dialog).queryByText(/ยืนยันเมื่อ/)).not.toBeInTheDocument();
    await user.click(resolvedToggle);
    expect(resolvedToggle).toHaveAttribute("aria-expanded", "true");
    expect(within(dialog).getByText(/ยืนยันเมื่อ/)).toBeInTheDocument();

    // Switch through Tabs 2–6 and verify resolved labels + Tab 6 inline bank defect highlight
    await user.click(tabs[1]!);
    expect(within(dialog).getByRole("tabpanel")).toHaveTextContent("ประธาน อสม. หมู่บ้าน");

    await user.click(tabs[2]!);
    expect(within(dialog).getByRole("tabpanel")).toHaveTextContent("อสม. เชี่ยวชาญการดูแลผู้สูงอายุ");

    await user.click(tabs[3]!);
    expect(within(dialog).getByRole("tabpanel")).toHaveTextContent("กรรมการชมรม อสม. ตำบล");

    await user.click(tabs[4]!);
    const tab5Panel = within(dialog).getByRole("tabpanel");
    expect(tab5Panel).toHaveTextContent("หลักสูตร อสม. มาตรฐาน (43 ชั่วโมง)");
    expect(tab5Panel).toHaveTextContent("หลักสูตร NCDs ออนไลน์");

    await user.click(tabs[5]!);
    const tab6Panel = within(dialog).getByRole("tabpanel");
    expect(tab6Panel).toHaveTextContent("ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (ธ.ก.ส.)");
    expect(tab6Panel).toHaveTextContent("xxx-x-xx432-1");
    const bankField = within(tab6Panel).getByTestId("profile-field-bank_account_number");
    expect(bankField).toHaveAttribute("data-defect-severity", "CRITICAL");
    expect(bankField).toHaveTextContent(getQualityDefectReasonLabelTh("INVALID_DUMMY_VALUE"));

    // Focus trap exercises real wrap-around at both boundaries (first <-> last focusable inside dialog)
    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    expect(focusables.length).toBeGreaterThan(2);
    const firstFocusable = focusables[0]!;
    const lastFocusable = focusables[focusables.length - 1]!;

    firstFocusable.focus();
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(document.activeElement).toBe(lastFocusable);

    await user.keyboard("{Tab}");
    expect(document.activeElement).toBe(firstFocusable);

    // Escape dismisses the drawer and restores focus to the triggering button
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(inspectButton).toHaveFocus();
  });

  it("jumps from an open Quality Defect to the field in the matching section", async () => {
    const user = userEvent.setup();
    renderApp(
      createMockPortalApi({
        volunteers: MOCK_LIST_RESPONSE,
        volunteerDetails: { "osm-drawer-01": makeMockDetail() },
      }),
    );
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await user.click(await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ }));

    const summary = within(await screen.findByRole("region", { name: "สรุปรายการข้อมูลไม่สมบูรณ์" }));
    const bankDefect = summary.getByRole("button", { name: /เลขบัญชีธนาคาร/ });
    expect(bankDefect).toHaveTextContent(getQualityDefectReasonLabelTh("INVALID_DUMMY_VALUE"));
    bankDefect.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("tab", { name: /สิทธิ์ค่าป่วยการ/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const bankField = within(screen.getByRole("tabpanel")).getByTestId(
      "profile-field-bank_account_number",
    );
    expect(bankField).toHaveFocus();
    expect(bankField).toHaveTextContent("xxx-x-xx432-1");

    await user.click(summary.getByRole("button", { name: /เบอร์โทรศัพท์/ }));
    expect(within(screen.getByRole("tabpanel")).getByTestId("profile-field-phone")).toHaveFocus();
  });

  it("jumps to the section explaining a Quality Rule that spans fields", async () => {
    const user = userEvent.setup();
    const detail = makeMockDetail();
    detail.children = [];
    detail.general.numberOfChildren = 1;
    detail.defects.open.push({
      ...detail.defects.open[0]!,
      ruleCode: "WARNING_CHILDREN_MISMATCH",
      severity: "WARNING",
      section: "tab1_children",
      fieldName: "children",
      labelTh: "ข้อมูลบุตร",
      defectReason: "CHILDREN_LIST_EMPTY",
      defectReasonTh: getQualityDefectReasonLabelTh("CHILDREN_LIST_EMPTY"),
    });
    renderApp(
      createMockPortalApi({
        volunteers: MOCK_LIST_RESPONSE,
        volunteerDetails: { [detail.osmId]: detail },
      }),
    );
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await user.click(await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ }));

    const summary = within(await screen.findByRole("region", { name: "สรุปรายการข้อมูลไม่สมบูรณ์" }));
    await user.click(summary.getByRole("button", { name: /ข้อมูลบุตร/ }));
    const children = within(screen.getByRole("tabpanel")).getByRole("region", { name: /ข้อมูลบุตร/ });
    expect(children).toHaveFocus();
    expect(children).toHaveTextContent(getQualityDefectReasonLabelTh("CHILDREN_LIST_EMPTY"));
    expect(children).toHaveTextContent("ไม่มีรายการข้อมูลบุตรในระบบ ThaiPHC");
  });

  it("renders WARNING-only profiles with amber warning summary banner styling instead of CRITICAL tokens", async () => {
    const user = userEvent.setup();
    const warningDetail: VolunteerProfileDetailResponse = {
      ...makeMockDetail(),
      severity: "WARNING",
      openCriticalCount: 0,
      openWarningCount: 1,
      trainings: [],
      defects: {
        open: [
          {
            ruleCode: "WARNING_TRAININGS_EMPTY",
            severity: "WARNING",
            section: "tab5_trainings",
            fieldName: "trainings",
            labelTh: "ประวัติการอบรม",
            defectReason: "TRAININGS_LIST_EMPTY",
            defectReasonTh: getQualityDefectReasonLabelTh("TRAININGS_LIST_EMPTY"),
            status: "OPEN",
            firstDetectedAtUtc: "2026-11-26T09:00:00.000Z",
            lastDetectedAtUtc: "2026-11-26T09:00:00.000Z",
            resolvedAtUtc: null,
          },
        ],
        resolved: [],
      },
    };

    const api = createMockPortalApi({
      volunteers: MOCK_LIST_RESPONSE,
      volunteerDetails: { "osm-drawer-01": warningDetail },
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await user.click(await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ }));

    const dialog = await screen.findByRole("dialog", { name: /นายสมชาย ใจดี/ });
    const defectSummary = within(dialog).getByRole("region", {
      name: /สรุปรายการข้อมูลไม่สมบูรณ์/,
    });
    expect(defectSummary).toHaveAttribute("data-banner-severity", "WARNING");
    expect(defectSummary).toHaveTextContent("WARNING");
  });

  it("masks citizen IDs and bank account by default, reveals unmasked PII on explicit audited click, and automatically re-masks when the drawer closes", async () => {
    const user = userEvent.setup();
    const RAW_CITIZEN = "1540600000013";
    const RAW_SPOUSE_CITIZEN = "1540600000021";
    const RAW_CHILD_CITIZEN = "3540600000044";
    const RAW_BANK = "0987654321";

    const revealedCalls: string[] = [];
    const revealFixture: VolunteerPiiRevealResponse = {
      osmId: "osm-drawer-01",
      revealedAtUtc: "2026-11-26T10:15:00.000Z",
      citizenId: RAW_CITIZEN,
      bankAccountNumber: RAW_BANK,
      spouseCitizenId: RAW_SPOUSE_CITIZEN,
      childrenCitizenIds: [{ orderOfChildren: 1, citizenId: RAW_CHILD_CITIZEN }],
    };

    const api = createMockPortalApi({
      volunteers: MOCK_LIST_RESPONSE,
      volunteerDetails: { "osm-drawer-01": makeMockDetail() },
      volunteerPiiReveals: (osmId) => {
        revealedCalls.push(osmId);
        return revealFixture;
      },
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));

    const inspectButton = await screen.findByRole("button", {
      name: /เปิดโปรไฟล์ นายสมชาย ใจดี/,
    });
    await user.click(inspectButton);

    const dialog = await screen.findByRole("dialog", { name: /นายสมชาย ใจดี/ });

    // Strictly masked by default across header and Tab 1
    expect(dialog).toHaveTextContent("1-5406-xxxxx-xx-x");
    expect(dialog).not.toHaveTextContent(RAW_CITIZEN);
    expect(dialog).not.toHaveTextContent(RAW_SPOUSE_CITIZEN);
    expect(dialog).not.toHaveTextContent(RAW_CHILD_CITIZEN);
    expect(dialog).not.toHaveTextContent(RAW_BANK);

    // Allowance & Bank readiness summary strip + item counts on Tabs 2-5 (F9)
    expect(
      within(dialog).getByRole("region", { name: "สรุปสิทธิ์ค่าป่วยการและบัญชีธนาคาร" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("tab", { name: /2\. ตำแหน่งทางการ.*\(1\)/ }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("tab", { name: /3\. ความชำนาญพิเศษ.*\(1\)/ }),
    ).toBeInTheDocument();

    // Tab defect badges expose non-color severity semantics to screen readers (F37)
    expect(
      within(dialog).getByRole("tab", { name: /สิทธิ์ค่าป่วยการและประวัติระบบ.*ข้อบกพร่องสำคัญ/ }),
    ).toBeInTheDocument();

    // Click explicit audited PII Reveal button -> opens inline scope confirmation before API call (F3)
    const revealButton = within(dialog).getByRole("button", {
      name: /แสดงข้อมูลเต็ม/,
    });
    await user.click(revealButton);

    expect(revealedCalls).toEqual([]);
    const piiConfirm = within(dialog)
      .getByText(/ยืนยันเปิดดูข้อมูลส่วนบุคคล/)
      .closest("div");
    expect(piiConfirm).toBeVisible();
    expect(piiConfirm).toHaveFocus();

    // Pressing Escape dismisses ONLY the PII confirmation panel without closing the drawer (F2)
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: /นายสมชาย ใจดี/ })).toBeVisible();
    expect(within(dialog).queryByText(/ยืนยันเปิดดูข้อมูลส่วนบุคคล/)).not.toBeInTheDocument();
    expect(revealButton).toHaveFocus();

    // Re-open confirmation and confirm audited PII Reveal
    await user.click(revealButton);
    await user.click(within(dialog).getByRole("button", { name: "ยืนยันแสดงข้อมูลเต็ม" }));

    expect(revealedCalls).toEqual(["osm-drawer-01"]);
    // Unmasked citizen_id appears in both the sticky drawer header and Tab 1.1 citizen_id field
    expect(await within(dialog).findAllByText(RAW_CITIZEN)).toHaveLength(2);
    expect(within(dialog).getByText(RAW_SPOUSE_CITIZEN)).toBeInTheDocument();
    expect(within(dialog).getByText(RAW_CHILD_CITIZEN)).toBeInTheDocument();
    // Non-PII osmCode copy button stays available, while unmasked PII must never expose clipboard copy buttons
    expect(within(dialog).getByRole("button", { name: "คัดลอกรหัส อสม." })).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /คัดลอกเลขบัตรประชาชน/ }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /คัดลอกข้อมูลที่เปิดดู/ }),
    ).not.toBeInTheDocument();

    // Switch to Tab 6 -> bank account is also revealed in the current session without clipboard copy
    await user.click(within(dialog).getByRole("tab", { name: /สิทธิ์ค่าป่วยการและประวัติระบบ/ }));
    expect(within(dialog).getByText(RAW_BANK)).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /คัดลอกข้อมูลที่เปิดดู/ }),
    ).not.toBeInTheDocument();

    // Closing and revisiting via browser Forward starts a new masked drawer session.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    window.history.forward();
    const reopenedDialog = await screen.findByRole("dialog", { name: /นายสมชาย ใจดี/ });
    await waitFor(() => expect(reopenedDialog).toHaveTextContent("1-5406-xxxxx-xx-x"));
    expect(reopenedDialog).not.toHaveTextContent(RAW_CITIZEN);
    expect(reopenedDialog).not.toHaveTextContent(RAW_SPOUSE_CITIZEN);
    expect(reopenedDialog).not.toHaveTextContent(RAW_CHILD_CITIZEN);
    expect(reopenedDialog).not.toHaveTextContent(RAW_BANK);
    expect(revealedCalls).toHaveLength(1);
  });

  it("shows when the next reveal is possible after the limit, and keeps the profile usable and masked", async () => {
    // 14:00 in Thailand, on the same day as the next possible reveal
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-27T07:00:00.000Z") });
    const user = userEvent.setup();
    const api = createMockPortalApi({
      volunteers: MOCK_LIST_RESPONSE,
      volunteerDetails: { "osm-drawer-01": makeMockDetail() },
      volunteerPiiRevealError: new PortalApiError(
        429,
        "ACTION_LIMIT_REACHED",
        "The PII_REVEAL limit for this operator is used up.",
        // 14:29:00.001 in Thailand: at 14:29 an attempt would still be refused.
        { retryAtUtc: "2026-12-27T07:29:00.001Z" },
      ),
    });

    renderApp(api);
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await user.click(await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ }));
    const dialog = await screen.findByRole("dialog", { name: /นายสมชาย ใจดี/ });
    await user.click(within(dialog).getByRole("button", { name: /แสดงข้อมูลเต็ม/ }));
    await user.click(within(dialog).getByRole("button", { name: "ยืนยันแสดงข้อมูลเต็ม" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBe("ใช้ครบจำนวนที่กำหนดแล้ว ลองใหม่ได้เวลา 14:30 น.");
    expect(dialog).toHaveTextContent("1-5406-xxxxx-xx-x");
    await user.click(within(dialog).getByRole("tab", { name: /2\. ตำแหน่งทางการ/ }));
    expect(within(dialog).getByRole("tab", { name: /2\. ตำแหน่งทางการ/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("returns from a Volunteer Profile with browser Back and reopens it with Forward", async () => {
    const user = userEvent.setup();
    renderApp(
      createMockPortalApi({
        volunteers: MOCK_LIST_RESPONSE,
        volunteerDetails: { "osm-drawer-01": makeMockDetail() },
      }),
    );
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    const inspectButton = await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ });
    await user.click(inspectButton);
    expect(await screen.findByRole("dialog")).toBeVisible();
    expect(window.location.pathname).toBe("/volunteers");

    window.history.back();
    await waitFor(() => expect(inspectButton).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.location.pathname).toBe("/volunteers");

    await user.click(screen.getByRole("button", { name: /ส่งออก Excel/ }));
    expect(await screen.findByRole("dialog", { name: /ส่งออก/ })).toBeVisible();
    expect(document.documentElement).toHaveStyle({ overflow: "hidden" });
    window.history.forward();
    expect(await screen.findByRole("dialog", { name: /นายสมชาย ใจดี/ })).toBeVisible();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "ปิดหน้าต่างรายละเอียด อสม." })).toHaveFocus();
    expect(document.documentElement).toHaveStyle({ overflow: "hidden" });

    window.history.back();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.documentElement).not.toHaveStyle({ overflow: "hidden" });
  });

  it("keeps a Tracking Note draft on browser Back until the operator discards it", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi({
      volunteers: MOCK_LIST_RESPONSE,
      volunteerDetails: { "osm-drawer-01": makeMockDetail() },
    });
    const createTrackingNote = vi.spyOn(api, "createTrackingNote");
    renderApp(api);
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    const inspectButton = await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ });
    await user.click(inspectButton);
    const editor = await screen.findByLabelText("รายละเอียดบันทึกติดตาม");
    const status = screen.getByLabelText("สถานะติดตามงาน");
    const draft = "ร่างติดตามข้อมูลสังเคราะห์";
    await user.selectOptions(status, "NOTIFIED_FACILITY");
    await user.type(editor, draft);

    window.history.back();
    const confirmation = within(await screen.findByRole("alertdialog"));
    const keepWriting = confirmation.getByRole("button", { name: "เขียนต่อ" });
    expect(keepWriting).toHaveFocus();
    await user.click(keepWriting);
    await waitFor(() => expect(editor).toHaveFocus());
    expect(editor).toHaveValue(draft);
    expect(status).toHaveValue("NOTIFIED_FACILITY");
    expect(window.location.pathname).toBe("/volunteers");
    expect(window.location.search).toBe("");
    expect(window.location.href).not.toContain(draft);
    expect(JSON.stringify(window.history.state)).not.toContain(draft);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);

    await user.click(screen.getByRole("button", { name: "ปิดหน้าต่างรายละเอียด อสม." }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "ทิ้งการแก้ไข",
      }),
    );
    await waitFor(() => expect(inspectButton).toHaveFocus());
    expect(createTrackingNote).not.toHaveBeenCalled();

    window.history.forward();
    expect(await screen.findByLabelText("รายละเอียดบันทึกติดตาม")).toHaveValue("");
  });

  it("keeps a failed edit in the drawer and leaves the saved Tracking Note intact on discard", async () => {
    const user = userEvent.setup();
    const savedNote: TrackingNoteItem = {
      id: 1,
      osmId: MOCK_LIST_ITEM.osmId,
      followUpStatus: "NOTIFIED_FACILITY",
      noteText: "บันทึกเดิมที่บันทึกแล้ว",
      authorEmail: "qa@example.test",
      originalAuthorEmail: "qa@example.test",
      createdAtUtc: "2026-11-26T09:00:00.000Z",
      updatedAtUtc: "2026-11-26T09:00:00.000Z",
    };
    let rejectSave!: (error: Error) => void;
    const save = new Promise<never>((_resolve, reject) => {
      rejectSave = reject;
    });
    const updateTrackingNote = vi.fn(() => save);
    renderApp({
      ...createMockPortalApi({
        volunteers: MOCK_LIST_RESPONSE,
        volunteerDetails: {
          [MOCK_LIST_ITEM.osmId]: { ...makeMockDetail(), trackingNotes: [savedNote] },
        },
      }),
      updateTrackingNote,
    });
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    const inspect = await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ });
    await user.click(inspect);
    await user.click(await screen.findByRole("button", { name: /แก้ไขบันทึกติดตาม/ }));
    const editor = screen.getByLabelText("แก้ไขรายละเอียดบันทึกติดตาม");
    await user.clear(editor);
    await user.type(editor, "ร่างแก้ไขบันทึก");
    await user.click(screen.getByRole("button", { name: "บันทึกการแก้ไข" }));
    await user.keyboard("{Escape}");
    const confirmation = within(await screen.findByRole("alertdialog"));
    const discard = confirmation.getByRole("button", { name: "ทิ้งการแก้ไข" });
    expect(discard).toBeDisabled();
    await user.click(confirmation.getByRole("button", { name: "เขียนต่อ" }));
    rejectSave(new Error("บันทึกไม่ได้ กรุณาลองอีกครั้ง"));
    expect(await screen.findByRole("alert")).toHaveTextContent("บันทึกไม่ได้ กรุณาลองอีกครั้ง");
    expect(editor).toHaveValue("ร่างแก้ไขบันทึก");

    await user.keyboard("{Escape}");
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "ทิ้งการแก้ไข",
      }),
    );
    await waitFor(() => expect(inspect).toHaveFocus());
    await user.click(inspect);
    expect(await screen.findByText(savedNote.noteText)).toBeVisible();
    expect(updateTrackingNote).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      label: "names the writer, the last editor and the Thai edit date of an edited note",
      originalAuthorEmail: "writer@example.test",
      // 00:30 on 27 December in Thailand
      updatedAtUtc: "2026-12-26T17:30:00.000Z",
      expected: "เขียนโดย writer@example.test · แก้ไขล่าสุดโดย editor@example.test · 27 ธ.ค. 2569",
    },
    {
      label: "names only the last editor when the writer is not known",
      originalAuthorEmail: null,
      updatedAtUtc: "2026-12-26T17:30:00.000Z",
      expected: "แก้ไขล่าสุดโดย editor@example.test · 27 ธ.ค. 2569",
    },
    {
      label: "leaves the line of a note that was never edited as it was",
      originalAuthorEmail: "editor@example.test",
      updatedAtUtc: "2026-12-25T03:00:00.000Z",
      expected: "editor@example.testอัปเดต 25/12/2569 10:00",
    },
  ])("$label", async ({ originalAuthorEmail, updatedAtUtc, expected }) => {
    const user = userEvent.setup();
    const note: TrackingNoteItem = {
      id: 1,
      osmId: MOCK_LIST_ITEM.osmId,
      followUpStatus: "NOTIFIED_FACILITY",
      noteText: "ขอเบอร์โทรใหม่แล้ว",
      authorEmail: "editor@example.test",
      originalAuthorEmail,
      createdAtUtc: "2026-12-25T03:00:00.000Z",
      updatedAtUtc,
    };
    renderApp(
      createMockPortalApi({
        volunteers: MOCK_LIST_RESPONSE,
        volunteerDetails: {
          [MOCK_LIST_ITEM.osmId]: { ...makeMockDetail(), trackingNotes: [note] },
        },
      }),
    );
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await user.click(await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ }));

    const line = (await screen.findByText(note.noteText)).nextElementSibling;
    expect(line?.textContent).toBe(expected);
  });

  it("protects a draft when browser Back skips the volunteer list entry", async () => {
    const user = userEvent.setup();
    renderApp(
      createMockPortalApi({
        volunteers: MOCK_LIST_RESPONSE,
        volunteerDetails: { "osm-drawer-01": makeMockDetail() },
      }),
    );
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await user.click(await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ }));
    const editor = await screen.findByLabelText("รายละเอียดบันทึกติดตาม");
    await user.type(editor, "ร่างที่ยังเขียนต่อได้");

    window.history.go(-2);
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: "เขียนต่อ" }));
    await waitFor(() => expect(editor).toHaveFocus());
    expect(window.location.pathname).toBe("/volunteers");
    expect(editor).toHaveValue("ร่างที่ยังเขียนต่อได้");

    window.history.go(-2);
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "ทิ้งการแก้ไข",
      }),
    );
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /แดชบอร์ด/ })).toHaveAttribute("aria-current", "page"),
    );
    expect(window.location.pathname).toBe("/");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("preserves another draft when a saved Tracking Note is followed by a failed detail refresh", async () => {
    const user = userEvent.setup();
    const savedNote: TrackingNoteItem = {
      id: 7,
      osmId: MOCK_LIST_ITEM.osmId,
      followUpStatus: "NOTIFIED_FACILITY",
      noteText: "บันทึกสำหรับแก้ไข",
      authorEmail: "qa@example.test",
      originalAuthorEmail: "qa@example.test",
      createdAtUtc: "2026-11-26T09:00:00.000Z",
      updatedAtUtc: "2026-11-26T09:00:00.000Z",
    };
    const api = createMockPortalApi({
      volunteers: MOCK_LIST_RESPONSE,
      volunteerDetails: {
        [MOCK_LIST_ITEM.osmId]: { ...makeMockDetail(), trackingNotes: [savedNote] },
      },
    });
    const getVolunteerDetail = api.getVolunteerDetail;
    vi.spyOn(api, "getVolunteerDetail")
      .mockImplementationOnce(getVolunteerDetail)
      .mockRejectedValueOnce(new Error("โหลดข้อมูลล่าสุดไม่สำเร็จ"));
    renderApp(api);
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await user.click(await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ }));
    const draft = await screen.findByLabelText("รายละเอียดบันทึกติดตาม");
    expect(screen.getByLabelText("สถานะติดตามงาน")).toHaveValue("NOTIFIED_FACILITY");
    await user.type(draft, "ร่างบันทึกใหม่ที่ยังเขียนอยู่");
    await user.click(screen.getByRole("button", { name: /แก้ไขบันทึกติดตาม/ }));
    await user.selectOptions(screen.getByLabelText("แก้ไขสถานะติดตามงาน"), "AWAITING_SYNC_VERIFY");
    await user.click(screen.getByRole("button", { name: "บันทึกการแก้ไข" }));

    expect(await screen.findByText("โหลดข้อมูลล่าสุดไม่สำเร็จ")).toBeVisible();
    expect(screen.getByText("บันทึกการแก้ไขสำเร็จ")).toBeVisible();
    expect(screen.getByLabelText("รายละเอียดบันทึกติดตาม")).toHaveValue("ร่างบันทึกใหม่ที่ยังเขียนอยู่");
  });

  it("asks for the profile again on every opening, and shows an error instead of an earlier copy when it is withheld", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi({
      volunteers: MOCK_LIST_RESPONSE,
      volunteerDetails: { "osm-drawer-01": makeMockDetail() },
    });
    const getVolunteerDetail = api.getVolunteerDetail;
    vi.spyOn(api, "getVolunteerDetail")
      .mockImplementationOnce(getVolunteerDetail)
      .mockRejectedValueOnce(new PortalApiError(500, "HTTP_500", "Request failed with status 500"));
    // The shipped portal treats data as fresh for a minute, which must not skip a Profile View.
    renderApp(api, 60_000);
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    const openButton = await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ });
    await user.click(openButton);
    expect(await screen.findByText("somchai@example.test")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "ปิดหน้าต่างรายละเอียด อสม." }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(openButton);

    expect(await screen.findByText("ไม่สามารถโหลดระเบียน อสม. ได้")).toBeVisible();
    expect(screen.queryByText("somchai@example.test")).not.toBeInTheDocument();
  });

  it.each([
    { page: 1, caseName: "the original row disappears" },
    { page: 2, caseName: "the last page disappears" },
  ])("restores focus after a list refresh when $caseName", async ({ page }) => {
    const user = userEvent.setup();
    const remainingVolunteers = Array.from({ length: 25 }, (_, index) => ({
      ...MOCK_LIST_ITEM,
      osmId: `synthetic-${index}`,
      fullName: `อสม. ทดสอบ ${index + 1}`,
    }));
    let resolveRefresh!: (value: VolunteerListResponse) => void;
    const refresh = new Promise<VolunteerListResponse>((resolve) => {
      resolveRefresh = resolve;
    });
    let didSave = false;
    const getVolunteers = vi.fn(async (filters?: VolunteerListFilters) => {
      const resultPage = filters?.page ?? 1;
      if (didSave && resultPage === page && filters?.hasNote === false) {
        return refresh;
      }
      const items =
        resultPage === page
          ? [MOCK_LIST_ITEM, ...remainingVolunteers].slice(0, page === 1 ? 25 : 1)
          : remainingVolunteers;
      const total = didSave ? 25 : 26;
      return {
        ...MOCK_LIST_RESPONSE,
        items,
        pagination: {
          ...MOCK_LIST_RESPONSE.pagination,
          page: resultPage,
          total,
          totalPages: Math.ceil(total / 25),
          districtTotal: 26,
        },
      };
    });
    const api = createMockPortalApi({
      volunteerDetails: { "osm-drawer-01": makeMockDetail() },
      onCreateTrackingNote: () => {
        didSave = true;
      },
    });
    renderApp({ ...api, getVolunteers });
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await user.click(await screen.findByText("ตัวกรองเพิ่มเติม"));
    await user.selectOptions(screen.getByLabelText("การมีบันทึกติดตาม"), "false");
    if (page === 2) {
      await user.click(await screen.findByRole("button", { name: "หน้าถัดไป" }));
      await screen.findByText("หน้า 2 / 2");
    }
    await user.click(await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(await dialog.findByLabelText("รายละเอียดบันทึกติดตาม"), "ติดตามข้อมูล");
    await user.click(dialog.getByRole("button", { name: /บันทึกโน้ต/ }));
    expect(await dialog.findByText("บันทึกติดตามสำเร็จ")).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "ปิดหน้าต่างรายละเอียด อสม." }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    resolveRefresh({
      ...MOCK_LIST_RESPONSE,
      items: page === 1 ? remainingVolunteers : [],
      pagination: { ...MOCK_LIST_RESPONSE.pagination, page, total: 25, districtTotal: 26 },
    });
    const expectedRow = page === 1 ? 1 : 25;
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: `เปิดโปรไฟล์ อสม. ทดสอบ ${expectedRow}` }),
      ).toHaveFocus(),
    );
    expect(screen.getByText("หน้า 1 / 1")).toBeVisible();
    expect(screen.getByLabelText("การมีบันทึกติดตาม")).toHaveValue("false");
  });

  it("creates and updates internal Tracking Notes inside the drawer with internal-only notice and immediately reflects saved notes in the Volunteer Audit table & hasNote filter", async () => {
    const user = userEvent.setup();
    let latestSavedNote: TrackingNoteItem | null = null;

    const api = createMockPortalApi({
      volunteers: (filters?: VolunteerListFilters) => {
        const item: VolunteerAuditListItem = {
          ...MOCK_LIST_ITEM,
          latestNote: latestSavedNote
            ? {
                id: latestSavedNote.id,
                followUpStatus: latestSavedNote.followUpStatus,
                noteText: latestSavedNote.noteText,
                authorEmail: latestSavedNote.authorEmail,
                updatedAtUtc: latestSavedNote.updatedAtUtc,
              }
            : null,
        };
        const matchesHasNote = filters?.hasNote === true ? item.latestNote !== null : true;
        const items = matchesHasNote ? [item] : [];
        return {
          ...MOCK_LIST_RESPONSE,
          items,
          pagination: {
            ...MOCK_LIST_RESPONSE.pagination,
            total: items.length,
            totalPages: items.length > 0 ? 1 : 0,
          },
          appliedFilters: {
            ...MOCK_LIST_RESPONSE.appliedFilters,
            hasNote: filters?.hasNote ?? null,
          },
        };
      },
      volunteerDetails: { "osm-drawer-01": makeMockDetail() },
      onCreateTrackingNote: (_osmId, note) => {
        latestSavedNote = note;
      },
      onUpdateTrackingNote: (_osmId, note) => {
        latestSavedNote = note;
      },
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");
    await user.click(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));

    // Open drawer for osm-drawer-01
    await user.click(await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ }));
    const dialog = await screen.findByRole("dialog", { name: /นายสมชาย ใจดี/ });
    await user.click(within(dialog).getByRole("button", { name: "ไปยังบันทึกติดตามงาน" }));
    expect(within(dialog).getByRole("heading", { name: "บันทึกติดตามงาน (0)" })).toHaveFocus();

    // Internal-only ThaiPHC isolation notice must be clearly visible
    expect(dialog).toHaveTextContent("บันทึกภายใน สสอ. — ไม่ส่งกลับไปยัง ThaiPHC");

    // Create a new Tracking Note
    await user.selectOptions(within(dialog).getByLabelText("สถานะติดตามงาน"), "NOTIFIED_FACILITY");
    await user.type(
      within(dialog).getByLabelText("รายละเอียดบันทึกติดตาม"),
      "แจ้ง รพ.สต.บ้านหนุน แก้ไขเบอร์โทรแล้ว",
    );
    await user.click(within(dialog).getByRole("button", { name: /บันทึกโน้ต/ }));

    expect(await within(dialog).findByText("แจ้ง รพ.สต.บ้านหนุน แก้ไขเบอร์โทรแล้ว")).toBeInTheDocument();
    expect(within(dialog).getByText("บันทึกติดตามสำเร็จ")).toHaveRole("status");
    expect(within(dialog).getByText("officer.song@moph.go.th")).toBeInTheDocument();

    // Edit the existing Tracking Note inline
    await user.click(within(dialog).getByRole("button", { name: /แก้ไขบันทึกติดตาม/ }));
    const editStatusSelect = within(dialog).getByLabelText("แก้ไขสถานะติดตามงาน");
    const editTextarea = within(dialog).getByLabelText("แก้ไขรายละเอียดบันทึกติดตาม");
    await user.selectOptions(editStatusSelect, "AWAITING_SYNC_VERIFY");
    await user.clear(editTextarea);
    await user.type(editTextarea, "รพ.สต. แก้ไขใน ThaiPHC แล้ว รอซิงก์ยืนยัน");
    await user.click(within(dialog).getByRole("button", { name: /บันทึกการแก้ไข/ }));

    expect(
      await within(dialog).findByText("รพ.สต. แก้ไขใน ThaiPHC แล้ว รอซิงก์ยืนยัน"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("บันทึกการแก้ไขสำเร็จ")).toHaveRole("status");
    expect(dialog).toHaveTextContent(
      "เขียนโดย officer.song@moph.go.th · แก้ไขล่าสุดโดย officer.song@moph.go.th",
    );

    // Close drawer -> table row & hasNote filter immediately show the saved note
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByText("ตัวกรองเพิ่มเติม"));
    await user.selectOptions(screen.getByLabelText("การมีบันทึกติดตาม"), "true");
    const table = await screen.findByRole("table", { name: /ตารางตรวจสอบรายชื่อ อสม\./ });
    expect(table).toHaveTextContent("รอซิงก์ยืนยัน");
    expect(table).toHaveTextContent("รพ.สต. แก้ไขใน ThaiPHC แล้ว รอซิงก์ยืนยัน");
  });

  describe("warning about a citizen ID or bank account in a Tracking Note", () => {
    const WARNING = /โน้ตนี้อาจมีเลขบัตรประชาชนหรือเลขบัญชีธนาคาร/;
    const NOTE_WITH_ID = "บัตร 1-5406-00001-23-4 แจ้งแล้ว";
    const SAVED_NOTE: TrackingNoteItem = {
      id: 1,
      osmId: MOCK_LIST_ITEM.osmId,
      followUpStatus: "NOTIFIED_FACILITY",
      noteText: "บันทึกเดิม",
      authorEmail: "qa@example.test",
      originalAuthorEmail: "qa@example.test",
      createdAtUtc: "2026-11-26T09:00:00.000Z",
      updatedAtUtc: "2026-11-26T09:00:00.000Z",
    };

    async function openProfile() {
      const user = userEvent.setup();
      const api = createMockPortalApi({
        volunteers: MOCK_LIST_RESPONSE,
        volunteerDetails: {
          [MOCK_LIST_ITEM.osmId]: { ...makeMockDetail(), trackingNotes: [SAVED_NOTE] },
        },
      });
      const createTrackingNote = vi.spyOn(api, "createTrackingNote");
      const updateTrackingNote = vi.spyOn(api, "updateTrackingNote");
      renderApp(api);
      await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
      await user.click(await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ }));
      await screen.findByLabelText("รายละเอียดบันทึกติดตาม");
      return { user, createTrackingNote, updateTrackingNote };
    }

    it.each([
      { action: "creating", editorLabel: "รายละเอียดบันทึกติดตาม", saveLabel: "บันทึกโน้ต" },
      { action: "editing", editorLabel: "แก้ไขรายละเอียดบันทึกติดตาม", saveLabel: "บันทึกการแก้ไข" },
    ])(
      "goes back to the kept text, or saves it anyway, by keyboard when $action",
      async ({ action, editorLabel, saveLabel }) => {
        const { user, createTrackingNote, updateTrackingNote } = await openProfile();
        const save = action === "creating" ? createTrackingNote : updateTrackingNote;
        if (action === "editing") {
          await user.click(screen.getByRole("button", { name: /แก้ไขบันทึกติดตาม/ }));
        }
        const editor = screen.getByLabelText(editorLabel);
        await user.clear(editor);
        await user.type(editor, NOTE_WITH_ID);
        expect(screen.queryByText(WARNING)).not.toBeInTheDocument();

        screen.getByRole("button", { name: saveLabel }).focus();
        await user.keyboard("{Enter}");
        const goBack = screen.getByRole("button", { name: "กลับไปแก้" });
        expect(goBack).toHaveFocus();
        expect(goBack).toHaveAccessibleDescription(WARNING);
        await user.keyboard("{Enter}");
        expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
        expect(editor).toHaveFocus();
        expect(editor).toHaveValue(NOTE_WITH_ID);
        expect(save).not.toHaveBeenCalled();

        screen.getByRole("button", { name: saveLabel }).focus();
        await user.keyboard("{Enter}{Tab}");
        expect(screen.getByRole("button", { name: "บันทึกต่อ" })).toHaveFocus();
        await user.keyboard("{Enter}");
        expect(await screen.findByText(NOTE_WITH_ID, { selector: "p" })).toBeVisible();
        expect(save).toHaveBeenCalledTimes(1);
        expect(save.mock.lastCall?.at(-1)).toMatchObject({ noteText: NOTE_WITH_ID });
        expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
      },
    );

    it("keeps the text when saving anyway fails", async () => {
      const { user, createTrackingNote } = await openProfile();
      createTrackingNote.mockRejectedValueOnce(new Error("บันทึกไม่ได้ กรุณาลองอีกครั้ง"));
      const editor = screen.getByLabelText("รายละเอียดบันทึกติดตาม");
      await user.type(editor, NOTE_WITH_ID);
      await user.click(screen.getByRole("button", { name: "บันทึกโน้ต" }));
      await user.click(screen.getByRole("button", { name: "บันทึกต่อ" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("บันทึกไม่ได้ กรุณาลองอีกครั้ง");
      expect(editor).toHaveValue(NOTE_WITH_ID);
    });

    it("closes on Escape without closing the profile, wherever the focus is", async () => {
      const { user } = await openProfile();
      const editor = screen.getByLabelText("รายละเอียดบันทึกติดตาม");
      await user.type(editor, NOTE_WITH_ID);
      await user.click(screen.getByRole("button", { name: "บันทึกโน้ต" }));
      screen.getByRole("button", { name: "ปิดหน้าต่างรายละเอียด อสม." }).focus();
      await user.keyboard("{Escape}");

      expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(editor).toHaveFocus();
      expect(editor).toHaveValue(NOTE_WITH_ID);
    });

    it("goes away when the text changes, and checks the new text", async () => {
      const { user, createTrackingNote } = await openProfile();
      const editor = screen.getByLabelText("รายละเอียดบันทึกติดตาม");
      await user.type(editor, NOTE_WITH_ID);
      await user.click(screen.getByRole("button", { name: "บันทึกโน้ต" }));
      await user.clear(editor);
      expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
      await user.type(editor, "โทร 081-234-5678");
      await user.click(screen.getByRole("button", { name: "บันทึกโน้ต" }));

      expect(await screen.findByText("โทร 081-234-5678")).toBeVisible();
      expect(createTrackingNote).toHaveBeenCalledTimes(1);
    });

    // The mock profile shows its account as xxx-x-xx432-1.
    it.each([
      "โอนเข้า 0987654321",
      "โอนเข้า ๐๙๘-๗-๖๕๔๓๒-๑",
      "โอนเข้า 098.7.65432.1",
      "โอนเข้า 09876/54321",
      "โอนเข้า 654321",
    ])("recognizes the stored bank account by its last four digits in %s", async (noteText) => {
      const { user, createTrackingNote } = await openProfile();
      await user.type(screen.getByLabelText("รายละเอียดบันทึกติดตาม"), noteText);
      await user.click(screen.getByRole("button", { name: "บันทึกโน้ต" }));

      expect(screen.getByText(WARNING)).toBeVisible();
      expect(createTrackingNote).not.toHaveBeenCalled();
    });
  });

  describe("a retired volunteer (พ้นสภาพ)", () => {
    const retiredListItem: VolunteerAuditListItem = {
      ...MOCK_LIST_ITEM,
      presenceStatus: "RETIRED",
      severity: "NOT_CHECKED",
      openCriticalCount: 0,
      openWarningCount: 0,
      openDefects: [],
    };

    async function openRetiredProfile(
      overrides: Partial<PortalApiClient> = {},
      { isBasicRecord = false } = {},
    ) {
      const user = userEvent.setup();
      const api = createMockPortalApi({
        volunteers: { ...MOCK_LIST_RESPONSE, items: [retiredListItem] },
        volunteerDetails: {
          "osm-drawer-01": {
            ...makeMockDetail(),
            severity: "NOT_CHECKED",
            openCriticalCount: 0,
            openWarningCount: 0,
            defects: { open: [], resolved: [] },
            isBasicRecord,
            ...(isBasicRecord && {
              allowanceAndSystem: {
                ...makeMockDetail().allowanceAndSystem,
                allowanceStatus: null,
                osmShowbbody: null,
              },
            }),
            presenceStatus: "RETIRED",
            retirement: {
              sourceUpdatedAt: "2026-12-21T09:47:29.000Z",
              reason: null,
            },
          },
        },
      });
      renderApp({ ...api, ...overrides });
      await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
      const row = (await screen.findByText("นายสมชาย ใจดี")).closest("tr")!;
      expect(row).toHaveTextContent("RETIRED · พ้นสภาพ");
      expect(row).toHaveTextContent("ไม่ตรวจคุณภาพ");
      await user.click(within(row).getByRole("button", { name: /เปิดโปรไฟล์/ }));
      const dialog = await screen.findByRole("dialog", { name: /นายสมชาย ใจดี/ });
      const section = await within(dialog).findByRole("region", { name: "สาเหตุที่พ้นสภาพ" });
      return { user, dialog, section };
    }

    it("says that a Basic Record is not incomplete, and claims nothing about its allowance", async () => {
      const { user, dialog } = await openRetiredProfile({}, { isBasicRecord: true });

      expect(dialog).toHaveTextContent(/เก็บเฉพาะข้อมูลพื้นฐาน.*ช่องที่ว่างไม่ใช่ข้อมูลที่ขาด/);
      expect(
        within(dialog).queryByRole("region", { name: "สรุปสิทธิ์ค่าป่วยการและบัญชีธนาคาร" }),
      ).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole("tab", { name: /สิทธิ์ค่าป่วยการ/ }));
      const allowance = within(dialog).getByText("สถานะสิทธิ์ค่าป่วยการ").parentElement;
      expect(allowance).toHaveTextContent("—");
      expect(allowance).not.toHaveTextContent("ไม่รับ");
    });

    it("explains the status, and asks for no reason", async () => {
      const { dialog, section } = await openRetiredProfile();

      expect(dialog).toHaveTextContent("RETIRED — พ้นสภาพ อสม. ตามข้อมูล ThaiPHC");
      expect(dialog).toHaveTextContent("NOT_CHECKED· ไม่ตรวจคุณภาพ");
      expect(dialog).not.toHaveTextContent("CLEAN");
      expect(dialog).toHaveTextContent("แก้ไขล่าสุดใน ThaiPHC 21/12/2569 16:47");
      expect(dialog).not.toHaveTextContent("MISSING_IN_SOURCE");
      expect(dialog).not.toHaveTextContent("ข้อมูลพื้นฐาน");
      expect(section).toHaveTextContent("ThaiPHC ไม่ได้ระบุ");
      expect(within(section).queryByRole("radio")).not.toBeInTheDocument();
      expect(within(dialog).getAllByRole("tab")).toHaveLength(6);
    });

    it("saves an optional reason, and lets the operator change it", async () => {
      const { user, section } = await openRetiredProfile();

      await user.click(within(section).getByRole("button", { name: "เพิ่มสาเหตุ (ไม่บังคับ)" }));
      const radios = within(section).getAllByRole("radio");
      expect(radios).toHaveLength(7);
      expect(radios[0]).toHaveFocus();

      await user.click(within(section).getByRole("button", { name: "บันทึกสาเหตุ" }));
      expect(within(section).getByRole("alert")).toHaveTextContent("เลือกสาเหตุก่อนบันทึก");
      expect(within(section).getByRole("radiogroup", { name: "เลือกสาเหตุที่พ้นสภาพ" })).toBeInvalid();
      expect(radios[0]).toHaveFocus();

      await user.click(within(section).getByRole("radio", { name: "ลาออก" }));
      expect(within(section).queryByRole("alert")).not.toBeInTheDocument();
      await user.click(within(section).getByRole("button", { name: "บันทึกสาเหตุ" }));

      const change = await within(section).findByRole("button", { name: "แก้ไขสาเหตุ" });
      expect(change).toHaveFocus();
      expect(section).toHaveTextContent("ลาออก");
      expect(section).toHaveTextContent("บันทึกโดย officer.song@moph.go.th");
      expect(within(section).getByRole("status")).toHaveTextContent("บันทึกสาเหตุแล้ว");

      await user.click(change);
      expect(within(section).getByRole("radio", { name: "ลาออก" })).toBeChecked();
      expect(within(section).getByRole("radio", { name: "ลาออก" })).toHaveFocus();
    });

    it("closes the form on Escape, and the profile on the next Escape", async () => {
      const { user, dialog, section } = await openRetiredProfile();
      await user.click(within(section).getByRole("button", { name: /เพิ่มสาเหตุ/ }));

      await user.keyboard("{Escape}");
      expect(dialog).toBeInTheDocument();
      expect(within(section).queryByRole("radio")).not.toBeInTheDocument();
      expect(within(section).getByRole("button", { name: /เพิ่มสาเหตุ/ })).toHaveFocus();

      await user.keyboard("{Escape}");
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
    });

    it("keeps the choice when saving fails", async () => {
      const { user, section } = await openRetiredProfile({
        recordRetirementReason: () =>
          Promise.reject(new PortalApiError(409, "VOLUNTEER_NOT_RETIRED", "not retired")),
      });
      await user.click(within(section).getByRole("button", { name: /เพิ่มสาเหตุ/ }));
      await user.click(within(section).getByRole("radio", { name: "ตาย" }));
      await user.click(within(section).getByRole("button", { name: "บันทึกสาเหตุ" }));

      expect(await within(section).findByRole("alert")).toHaveTextContent(
        "อสม. คนนี้ไม่ได้อยู่ในสถานะพ้นสภาพแล้ว",
      );
      expect(within(section).getByRole("radio", { name: "ตาย" })).toBeChecked();
    });
  });

  it("supports Previous/Next sequential stepping in the drawer and associates Tracking Note validation errors via aria-invalid and aria-describedby", async () => {
    const user = userEvent.setup();
    const secondItem: VolunteerAuditListItem = {
      ...MOCK_LIST_ITEM,
      osmId: "osm-drawer-02",
      osmCode: "0054060102",
      fullName: "นางสาวปราณี แก้วใส",
    };
    const secondDetail: VolunteerProfileDetailResponse = {
      ...makeMockDetail(),
      osmId: "osm-drawer-02",
      osmCode: "0054060102",
      fullName: "นางสาวปราณี แก้วใส",
    };
    const api = createMockPortalApi({
      volunteers: {
        ...MOCK_LIST_RESPONSE,
        items: [MOCK_LIST_ITEM, secondItem],
        pagination: { ...MOCK_LIST_RESPONSE.pagination, total: 2, districtTotal: 2 },
      },
      volunteerDetails: {
        "osm-drawer-01": makeMockDetail(),
        "osm-drawer-02": secondDetail,
      },
    });

    renderApp(api);
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await user.click(await screen.findByRole("button", { name: /เปิดโปรไฟล์ นายสมชาย ใจดี/ }));

    const firstDialog = await screen.findByRole("dialog", { name: /นายสมชาย ใจดี/ });
    expect(within(firstDialog).getByText("1/2")).toBeInTheDocument();

    // Submit empty Tracking Note -> textarea exposes aria-invalid and aria-describedby pointing to alert
    const textarea = within(firstDialog).getByLabelText("รายละเอียดบันทึกติดตาม");
    await user.click(within(firstDialog).getByRole("button", { name: /บันทึกโน้ต/ }));
    const errorAlert = await within(firstDialog).findByRole("alert");
    expect(textarea).toHaveAttribute("aria-invalid", "true");
    expect(textarea).toHaveAttribute("aria-describedby", errorAlert.id);

    // Step to Next volunteer cleanly
    await user.click(within(firstDialog).getByRole("button", { name: /อสม\. คนถัดไป/ }));
    const secondDialog = await screen.findByRole("dialog", { name: /นางสาวปราณี แก้วใส/ });
    expect(within(secondDialog).getByText("2/2")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/volunteers");
    expect(window.location.search).toBe("");

    // Step back to Previous volunteer
    await user.click(within(secondDialog).getByRole("button", { name: /อสม\. คนก่อนหน้า/ }));
    expect(await screen.findByRole("dialog", { name: /นายสมชาย ใจดี/ })).toBeInTheDocument();
  });
});
