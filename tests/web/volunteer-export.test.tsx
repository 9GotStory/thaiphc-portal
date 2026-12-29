import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ExcelJS from "exceljs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SONG_SUBDISTRICTS,
  UNASSIGNED_HEALTH_SERVICE_CODE,
  UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
  type DashboardSummaryResponse,
  type FullAuditExportResponse,
  type SafeHandoffExportResponse,
  type VolunteerExportFilters,
  type VolunteerExportMode,
  type VolunteerListResponse,
} from "../../shared/contracts.ts";
import { App } from "../../src/App.tsx";
import { createMockPortalApi } from "../../src/api/mock-portal-api.ts";
import { PortalApiError, type PortalApiClient } from "../../src/api/portal-api-client.ts";
import {
  buildExportFilename,
  buildFullAuditWorkbookBlob,
  buildSafeHandoffWorkbookBlob,
  FULL_AUDIT_MULTI_SHEET_NAMES,
  FULL_AUDIT_SINGLE_SHEET_NAME,
  SAFE_HANDOFF_SHEET_NAME,
} from "../../src/lib/excel-export.ts";

const RAW_CITIZEN_ID = "0123456789012"; // leading zero citizen ID to prove text preservation
const RAW_SPOUSE_CITIZEN_ID = "0987654321098";
const RAW_CHILD_CITIZEN_ID = "0011223344556";
const RAW_BANK_ACCOUNT = "0098765432";
const RAW_PHONE = "0812345678";
const RAW_POSTAL_CODE = "05412";

async function parseWorkbookFromBlob(blob: Blob): Promise<ExcelJS.Workbook> {
  const arrayBuffer = await blob.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(arrayBuffer);
  return workbook;
}

function getHeaderIndexMap(sheet: ExcelJS.Worksheet): Map<string, number> {
  const map = new Map<string, number>();
  const headerRow = sheet.getRow(1);
  headerRow.eachCell((cell, colNumber) => {
    map.set(String(cell.value ?? "").trim(), colNumber);
  });
  return map;
}

function collectAllWorkbookText(workbook: ExcelJS.Workbook): string {
  const chunks: string[] = [];
  workbook.eachSheet((sheet) => {
    chunks.push(sheet.name);
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        chunks.push(String(cell.value ?? ""));
      });
    });
  });
  return chunks.join("\n");
}

function assertNoFormulasInWorkbook(workbook: ExcelJS.Workbook): void {
  workbook.eachSheet((sheet) => {
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        expect(cell.type).not.toBe(ExcelJS.ValueType.Formula);
      });
    });
  });
}

function assertAlignedTableBorders(workbook: ExcelJS.Workbook): void {
  workbook.eachSheet((sheet) => {
    const headerCount = getHeaderIndexMap(sheet).size;
    expect(headerCount).toBeGreaterThan(0);
    expect(sheet.columnCount).toBe(headerCount);
    expect(sheet.rowCount).toBeGreaterThanOrEqual(1);

    for (let r = 1; r <= sheet.rowCount; r += 1) {
      const row = sheet.getRow(r);
      for (let c = 1; c <= headerCount; c += 1) {
        const cell = row.getCell(c);
        expect(cell.border?.top?.style, `${sheet.name} R${r}C${c} top border`).toBeTruthy();
        expect(cell.border?.bottom?.style, `${sheet.name} R${r}C${c} bottom border`).toBeTruthy();
        expect(cell.border?.left?.style, `${sheet.name} R${r}C${c} left border`).toBeTruthy();
        expect(cell.border?.right?.style, `${sheet.name} R${r}C${c} right border`).toBeTruthy();
        if (r === 1) {
          expect(cell.border?.bottom?.style, `${sheet.name} header bottom border`).toBe("medium");
        }
      }
      // Verify no stray bordered cells exist past the last column
      expect(row.cellCount, `${sheet.name} R${r} cellCount`).toBe(headerCount);
    }
  });
}

const SAMPLE_SAFE_PAYLOAD: SafeHandoffExportResponse = {
  mode: "safe",
  exportedAtUtc: "2026-11-27T08:00:00.000Z",
  total: 2,
  appliedFilters: {
    subdistrictCode: "540601",
    villageNo: null,
    healthServiceCode: null,
    severity: "CRITICAL",
    ruleCode: null,
    presenceStatus: "ACTIVE",
    allowanceStatus: null,
    hasNote: null,
    hasSearchQuery: false,
  },
  items: [
    {
      osmId: "osm-01",
      osmCode: "0054060101",
      fullName: "=CMD|' /C calc'!A0", // formula injection attempt in name
      citizenIdMasked: "1-5406-xxxxx-xx-x",
      subdistrictCode: "540601",
      subdistrictNameTh: "บ้านหนุน",
      villageNo: "01",
      villageCode: "540601001",
      villageNameTh: "+บ้านหนุนเหนือ", // formula injection attempt with '+'
      healthServiceCode: "0006419",
      healthServiceNameTh: "-รพ.สต.บ้านหนุน", // formula injection attempt with '-'
      isHealthServiceUnassigned: false,
      presenceStatus: "ACTIVE",
      severity: "CRITICAL",
      openCriticalCount: 2,
      openWarningCount: 1,
      openDefects: [
        {
          ruleCode: "CRITICAL_PHONE",
          severity: "CRITICAL",
          labelTh: "เบอร์โทรศัพท์",
          defectReason: "INVALID_PHONE_FORMAT",
          defectReasonTh: "รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง",
        },
        {
          ruleCode: "CRITICAL_POSTAL_CODE",
          severity: "CRITICAL",
          labelTh: "รหัสไปรษณีย์",
          defectReason: "MISSING_OR_PLACEHOLDER",
          defectReasonTh: "ไม่ระบุข้อมูลหรือใช้ค่าแทน",
        },
      ],
      missingFieldsSummaryTh:
        "1. [CRITICAL] เบอร์โทรศัพท์ — รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง\n2. [CRITICAL] รหัสไปรษณีย์ — ไม่ระบุข้อมูลหรือใช้ค่าแทน",
      latestNote: {
        id: 101,
        followUpStatus: "NOTIFIED_FACILITY",
        noteText: "@SUM(1+1) แจ้ง รพ.สต. แล้ว", // formula injection attempt with '@'
        authorEmail: "officer.song@moph.go.th",
        updatedAtUtc: "2026-11-26T08:00:00.000Z",
      },
    },
    {
      osmId: "osm-02",
      osmCode: "0054060102",
      fullName: "นางมาลี ศรีสุข",
      citizenIdMasked: "3-5406-xxxxx-xx-x",
      subdistrictCode: "540601",
      subdistrictNameTh: "บ้านหนุน",
      villageNo: "02",
      villageCode: "540601002",
      villageNameTh: "บ้านหนุนใต้",
      healthServiceCode: "GA0006419",
      healthServiceNameTh: "รพ.สต.บ้านหนุน",
      isHealthServiceUnassigned: false,
      presenceStatus: "ACTIVE",
      severity: "CLEAN",
      openCriticalCount: 0,
      openWarningCount: 0,
      openDefects: [],
      missingFieldsSummaryTh: "",
      latestNote: null,
    },
  ],
};

const SAMPLE_FULL_PAYLOAD: FullAuditExportResponse = {
  mode: "full",
  exportedAtUtc: "2026-11-27T08:30:00.000Z",
  total: 1,
  appliedFilters: {
    subdistrictCode: "540601",
    villageNo: null,
    healthServiceCode: null,
    severity: null,
    ruleCode: null,
    presenceStatus: null,
    allowanceStatus: null,
    hasNote: null,
    hasSearchQuery: false,
  },
  items: [
    {
      osmId: "osm-full-01",
      osmCode: "0054060101",
      fullName: "นายสมชาย ใจดี",
      citizenId: RAW_CITIZEN_ID,
      prefixId: "01",
      prefixNameTh: "นาย",
      firstName: "สมชาย",
      lastName: "ใจดี",
      phone: RAW_PHONE,
      email: "somchai@example.test",
      gender: "male",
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
      osmYear: "2560",
      osmRegisteredDate: "2017-01-15",
      addressNumber: "-12/3", // leading '-' formula trigger
      alley: "ซอย 1",
      street: "ถนนสอง-แพร่",
      villageNo: "01",
      villageName: "บ้านหนุนเหนือ",
      villageCode: "540601001",
      villageNameTh: "บ้านหนุนเหนือ",
      subdistrictCode: "540601",
      subdistrictNameTh: "บ้านหนุน",
      districtId: "5406",
      districtNameTh: "สอง",
      provinceId: "54",
      provinceNameTh: "แพร่",
      postalCode: RAW_POSTAL_CODE,
      healthServiceCode: "0006419",
      healthServiceNameTh: "รพ.สต.บ้านหนุน",
      isHealthServiceUnassigned: false,
      allowanceStatus: "1",
      osmShowbbody: "1",
      newRegistrationAllowanceStatus: "eligible",
      bankId: "bank-baac",
      bankNameTh: "ธ.ก.ส.",
      bankAccountNumber: RAW_BANK_ACCOUNT,
      isActive: true,
      approvalStatus: "approved",
      osmStatus: "",
      approvalDate: "2024-01-10T00:00:00.000Z",
      presenceStatus: "RETIRED",
      retirementReasonCode: "sick_or_disabled",
      detailSyncedAtUtc: "2026-11-26T09:00:00.000Z",
      severity: "CRITICAL",
      openCriticalCount: 1,
      openWarningCount: 0,
      missingFieldsSummaryTh: "[CRITICAL] รหัสไปรษณีย์ (รหัสไปรษณีย์ไม่ถูกต้อง)",
      latestNote: {
        id: 201,
        followUpStatus: "FACILITY_FIXING",
        noteText: "=2+2 รพ.สต. กำลังแก้ไข",
        authorEmail: "officer.song@moph.go.th",
        updatedAtUtc: "2026-11-26T10:00:00.000Z",
      },
      spouse: {
        citizenId: RAW_SPOUSE_CITIZEN_ID,
        prefixId: "02",
        prefixNameTh: "นาง",
        firstName: '=HYPERLINK("http://evil","มาลี")',
        lastName: "ใจดี",
        phone: "0891110000",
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
        villageName: "บ้านหนุนเหนือ",
        villageNameTh: "บ้านหนุนเหนือ",
        provinceId: "54",
        provinceNameTh: "แพร่",
        districtId: "5406",
        districtNameTh: "สอง",
        subdistrictId: "540601",
        subdistrictNameTh: "บ้านหนุน",
        postalCode: "05412",
      },
      children: [
        {
          orderOfChildren: 1,
          citizenId: RAW_CHILD_CITIZEN_ID,
          prefixId: "03",
          prefixNameTh: "เด็กชาย",
          firstName: "+ต้นกล้า",
          lastName: "ใจดี",
          phone: "0892220000",
          gender: "male",
          birthDate: "2010-05-01",
          occupationId: "occ-03",
          occupationNameTh: "นักเรียน/นักศึกษา",
          educationId: "edu-01",
          educationNameTh: "ประถมศึกษา",
          bloodType: "O",
          isSameAddress: true,
          addressNumber: "12/3",
          alley: null,
          street: null,
          villageNo: "01",
          villageName: "บ้านหนุนเหนือ",
          villageNameTh: "บ้านหนุนเหนือ",
          provinceId: "54",
          provinceNameTh: "แพร่",
          districtId: "5406",
          districtNameTh: "สอง",
          subdistrictId: "540601",
          subdistrictNameTh: "บ้านหนุน",
          postalCode: "05412",
        },
      ],
      officialPositions: [
        {
          id: 1,
          positionId: "pos-01",
          positionNameTh: "ประธาน อสม. หมู่บ้าน",
          customTitle: null,
          recordId: "op-rec-1",
          legacyCode: "001",
        },
      ],
      specialSkills: [
        {
          id: 2,
          skillId: "sk-01",
          skillNameTh: "ดูแลผู้สูงอายุ",
          customSkill: "-เยี่ยมบ้านผู้ป่วยติดเตียง",
        },
      ],
      clubPositions: [
        {
          id: 3,
          clubPositionId: "club-01",
          clubPositionNameTh: "กรรมการชมรม อสม. ตำบล",
          appointedLevel: "subdistrict",
          termStartYear: "2567",
          termEndYear: "2571",
          appointedDate: "2024-03-01",
          imagePath: "/uploads/club-img.jpg",
          certificatePath: "/uploads/club-cert.pdf",
        },
      ],
      trainings: [
        {
          id: 4,
          recordId: "trn-1",
          courseId: "crs-01",
          courseNameTh: "หลักสูตร อสม. มาตรฐาน (43 ชั่วโมง)",
          legacyCode: "0043",
          trainedYear: "2568",
          topic: "@SUM(A1:A5) คัดกรอง NCDs",
          channel: "onsite",
          elearningCourseKey: null,
        },
      ],
      elearningCourses: [
        {
          courseKey: "el-ncd-2568",
          label: "หลักสูตร NCDs ออนไลน์",
          note: "ผ่านเกณฑ์ 100%",
          selectableUntil: "2026-12-31",
          curriculumId: "cur-01",
          completed: true,
          completedAt: "2026-02-10T09:00:00.000Z",
          completedLessons: 5,
          totalLessons: 5,
        },
      ],
      openDefects: [
        {
          ruleCode: "CRITICAL_POSTAL_CODE",
          severity: "CRITICAL",
          section: "tab1_address",
          fieldName: "postal_code",
          labelTh: "รหัสไปรษณีย์",
          defectReason: "INVALID_POSTAL_CODE",
          defectReasonTh: "รหัสไปรษณีย์ไม่ถูกต้อง (ต้องเป็นตัวเลข 5 หลัก)",
          firstDetectedAtUtc: "2026-11-20T08:00:00.000Z",
          lastDetectedAtUtc: "2026-11-26T09:00:00.000Z",
        },
      ],
    },
  ],
};

describe("Seam 2 — Real Client-Side .xlsx Workbook Generation & OOXML Verification", () => {
  it("generates a real Safe Handoff Export .xlsx buffer with masked citizen_id, leading-zero text formatting, formula-injection neutralization, Thai defect summary, latest Tracking Note, and zero PII/bank/family leakage", async () => {
    const blob = await buildSafeHandoffWorkbookBlob(SAMPLE_SAFE_PAYLOAD);
    expect(blob.size).toBeGreaterThan(0);

    const wb = await parseWorkbookFromBlob(blob);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([SAFE_HANDOFF_SHEET_NAME]);
    assertNoFormulasInWorkbook(wb);
    assertAlignedTableBorders(wb);

    // Zero raw PII, bank, spouse, or children headers/values anywhere in Safe Handoff Export
    const allText = collectAllWorkbookText(wb);
    expect(allText).not.toContain(RAW_CITIZEN_ID);
    expect(allText).not.toContain(RAW_BANK_ACCOUNT);
    expect(allText).not.toContain("เลขบัญชีธนาคาร");
    expect(allText).not.toContain("คู่สมรส");
    expect(allText).not.toContain("บุตร");

    const sheet = wb.getWorksheet(SAFE_HANDOFF_SHEET_NAME)!;
    const headers = getHeaderIndexMap(sheet);
    const row1 = sheet.getRow(2);

    // Plain-text (@) leading-zero preservation on identifier columns
    const osmCodeCell = row1.getCell(headers.get("รหัส อสม.")!);
    expect(osmCodeCell.value).toBe("0054060101");
    expect(osmCodeCell.type).toBe(ExcelJS.ValueType.String);
    expect(osmCodeCell.numFmt).toBe("@");

    const villageNoCell = row1.getCell(headers.get("หมู่ที่")!);
    expect(villageNoCell.value).toBe("01");
    expect(villageNoCell.type).toBe(ExcelJS.ValueType.String);
    expect(villageNoCell.numFmt).toBe("@");

    const villageCodeCell = row1.getCell(headers.get("รหัสหมู่บ้าน")!);
    expect(villageCodeCell.value).toBe("540601001");
    expect(villageCodeCell.numFmt).toBe("@");

    const maskedCitizenCell = row1.getCell(headers.get("เลขบัตรประชาชน (ปกปิด)")!);
    expect(maskedCitizenCell.value).toBe("1-5406-xxxxx-xx-x");
    expect(maskedCitizenCell.numFmt).toBe("@");

    // Formula-injection neutralization on '=', '+', '-', '@'
    expect(row1.getCell(headers.get("ชื่อ-นามสกุล")!).value).toBe("'=CMD|' /C calc'!A0");
    expect(row1.getCell(headers.get("ชื่อหมู่บ้าน")!).value).toBe("'+บ้านหนุนเหนือ");
    expect(row1.getCell(headers.get("หน่วยบริการ")!).value).toBe("'-รพ.สต.บ้านหนุน");
    expect(row1.getCell(headers.get("บันทึกติดตามล่าสุด (สสอ.)")!).value).toBe(
      "'@SUM(1+1) แจ้ง รพ.สต. แล้ว",
    );

    // Defect counts, multi-line Thai missing-fields summary (wrapped + top-aligned + expanded row height), and latest note status
    expect(row1.getCell(headers.get("จำนวน Critical")!).value).toBe(2);
    expect(row1.getCell(headers.get("จำนวน Warning")!).value).toBe(1);
    const missingCell = row1.getCell(headers.get("รายการฟิลด์ที่ขาด/ไม่ถูกต้อง")!);
    expect(String(missingCell.value)).toBe(
      "1. [CRITICAL] เบอร์โทรศัพท์ — รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง\n2. [CRITICAL] รหัสไปรษณีย์ — ไม่ระบุข้อมูลหรือใช้ค่าแทน",
    );
    expect(missingCell.alignment?.wrapText).toBe(true);
    expect(missingCell.alignment?.vertical).toBe("top");
    expect(row1.height).toBeGreaterThanOrEqual(40);
    expect(row1.getCell(headers.get("สถานะติดตามล่าสุด")!).value).toBe("แจ้ง รพ.สต. แล้ว");
  });

  it("generates real Full Audit Export .xlsx buffers in both filtered unmasked audit_sheet (1 sheet) and complete 6-section multi_sheet (8 sheets) layouts with leading-zero plain-text identifiers and formula neutralization across every sheet", async () => {
    // 1. Single unmasked audit_sheet layout
    const singleBlob = await buildFullAuditWorkbookBlob(SAMPLE_FULL_PAYLOAD, "audit_sheet");
    const singleWb = await parseWorkbookFromBlob(singleBlob);
    expect(singleWb.worksheets.map((ws) => ws.name)).toEqual([FULL_AUDIT_SINGLE_SHEET_NAME]);
    assertNoFormulasInWorkbook(singleWb);
    assertAlignedTableBorders(singleWb);

    const auditSheet = singleWb.getWorksheet(FULL_AUDIT_SINGLE_SHEET_NAME)!;
    const auditHeaders = getHeaderIndexMap(auditSheet);
    const auditRow = auditSheet.getRow(2);

    // Leading zeros preserved strictly as text (@) on all 7 required identifier columns
    for (const [colName, expectedValue] of [
      ["เลขบัตรประชาชน", RAW_CITIZEN_ID],
      ["เบอร์โทรศัพท์", RAW_PHONE],
      ["รหัสไปรษณีย์", RAW_POSTAL_CODE],
      ["เลขบัญชีธนาคาร", RAW_BANK_ACCOUNT],
      ["รหัส อสม.", "0054060101"],
      ["หมู่ที่", "01"],
      ["รหัสหมู่บ้าน", "540601001"],
    ] as const) {
      const cell = auditRow.getCell(auditHeaders.get(colName)!);
      expect(cell.value).toBe(expectedValue);
      expect(cell.type).toBe(ExcelJS.ValueType.String);
      expect(cell.numFmt).toBe("@");
    }
    expect(auditRow.getCell(auditHeaders.get("บ้านเลขที่")!).value).toBe("'-12/3");
    expect(auditRow.getCell(auditHeaders.get("บันทึกติดตามล่าสุด (สสอ.)")!).value).toBe(
      "'=2+2 รพ.สต. กำลังแก้ไข",
    );

    expect(auditRow.getCell(auditHeaders.get("สถานะต้นทาง")!).value).toBe("RETIRED");
    expect(auditRow.getCell(auditHeaders.get("สาเหตุที่พ้นสภาพ")!).value).toBe("ป่วย / พิการ");

    // A Basic Record holds no allowance status, which is not the same as "ไม่รับ"
    expect(auditRow.getCell(auditHeaders.get("สิทธิ์ค่าป่วยการ")!).value).toBeTruthy();
    const basicWb = await parseWorkbookFromBlob(
      await buildFullAuditWorkbookBlob(
        {
          ...SAMPLE_FULL_PAYLOAD,
          items: [
            { ...SAMPLE_FULL_PAYLOAD.items[0]!, severity: "NOT_CHECKED", allowanceStatus: null },
          ],
        },
        "audit_sheet",
      ),
    );
    const basicRow = basicWb.worksheets[0]!.getRow(2);
    expect(basicRow.getCell(auditHeaders.get("สิทธิ์ค่าป่วยการ")!).value ?? "").toBe("");

    // 2. Complete 6-section multi_sheet layout (8 sheets)
    const multiBlob = await buildFullAuditWorkbookBlob(SAMPLE_FULL_PAYLOAD, "multi_sheet");
    const multiWb = await parseWorkbookFromBlob(multiBlob);
    expect(multiWb.worksheets.map((ws) => ws.name)).toEqual([...FULL_AUDIT_MULTI_SHEET_NAMES]);
    assertNoFormulasInWorkbook(multiWb);
    assertAlignedTableBorders(multiWb);

    // Sheet 1: Core Profile (includes full Tab 6 allowance/system metadata)
    const coreSheet = multiWb.getWorksheet(FULL_AUDIT_MULTI_SHEET_NAMES[0])!;
    const coreHeaders = getHeaderIndexMap(coreSheet);
    expect(coreSheet.getRow(2).getCell(coreHeaders.get("เลขบัตรประชาชน")!).value).toBe(
      RAW_CITIZEN_ID,
    );
    expect(coreSheet.getRow(2).getCell(coreHeaders.get("เลขบัญชีธนาคาร")!).numFmt).toBe("@");
    expect(coreSheet.getRow(2).getCell(coreHeaders.get("ธนาคาร")!).value).toBe("ธ.ก.ส.");
    expect(coreSheet.getRow(2).getCell(coreHeaders.get("สถานะค่าป่วยการขึ้นทะเบียนใหม่")!).value).toBe(
      "eligible",
    );
    expect(coreSheet.getRow(2).getCell(coreHeaders.get("วันที่อนุมัติ")!).value).toBe(
      "2024-01-10T00:00:00.000Z",
    );

    // Sheet 2: Spouse (unmasked leading-zero citizen_id + neutralized formula in first_name)
    const spouseSheet = multiWb.getWorksheet(FULL_AUDIT_MULTI_SHEET_NAMES[1])!;
    const spouseHeaders = getHeaderIndexMap(spouseSheet);
    const spouseCitizenCell = spouseSheet
      .getRow(2)
      .getCell(spouseHeaders.get("เลขบัตรประชาชนคู่สมรส")!);
    expect(spouseCitizenCell.value).toBe(RAW_SPOUSE_CITIZEN_ID);
    expect(spouseCitizenCell.numFmt).toBe("@");
    expect(spouseSheet.getRow(2).getCell(spouseHeaders.get("ชื่อคู่สมรส")!).value).toBe(
      '\'=HYPERLINK("http://evil","มาลี")',
    );

    // Sheet 3: Children (unmasked leading-zero citizen_id + neutralized '+')
    const childSheet = multiWb.getWorksheet(FULL_AUDIT_MULTI_SHEET_NAMES[2])!;
    const childHeaders = getHeaderIndexMap(childSheet);
    const childCitizenCell = childSheet.getRow(2).getCell(childHeaders.get("เลขบัตรประชาชนบุตร")!);
    expect(childCitizenCell.value).toBe(RAW_CHILD_CITIZEN_ID);
    expect(childCitizenCell.numFmt).toBe("@");
    expect(childSheet.getRow(2).getCell(childHeaders.get("ชื่อบุตร")!).value).toBe("'+ต้นกล้า");

    // Sheet 4: Official Positions
    const posSheet = multiWb.getWorksheet(FULL_AUDIT_MULTI_SHEET_NAMES[3])!;
    expect(collectAllWorkbookText(multiWb)).toContain("ประธาน อสม. หมู่บ้าน");
    expect(posSheet.rowCount).toBe(2);

    // Sheet 5: Special Skills (neutralized '-')
    const skillSheet = multiWb.getWorksheet(FULL_AUDIT_MULTI_SHEET_NAMES[4])!;
    const skillHeaders = getHeaderIndexMap(skillSheet);
    expect(skillSheet.getRow(2).getCell(skillHeaders.get("ความชำนาญเพิ่มเติม")!).value).toBe(
      "'-เยี่ยมบ้านผู้ป่วยติดเตียง",
    );

    // Sheet 6: Club Positions (includes image_path & certificate_path)
    const clubSheet = multiWb.getWorksheet(FULL_AUDIT_MULTI_SHEET_NAMES[5])!;
    const clubHeaders = getHeaderIndexMap(clubSheet);
    expect(clubSheet.rowCount).toBe(2);
    expect(clubSheet.getRow(2).getCell(clubHeaders.get("ไฟล์รูปภาพ")!).value).toBe(
      "/uploads/club-img.jpg",
    );
    expect(clubSheet.getRow(2).getCell(clubHeaders.get("ไฟล์เกียรติบัตร")!).value).toBe(
      "/uploads/club-cert.pdf",
    );

    // Sheet 7: Trainings & e-Learning (1 training row + 1 e-learning row = 3 total rows with header)
    const trainingSheet = multiWb.getWorksheet(FULL_AUDIT_MULTI_SHEET_NAMES[6])!;
    const trainingHeaders = getHeaderIndexMap(trainingSheet);
    expect(trainingSheet.rowCount).toBe(3);
    expect(trainingSheet.getRow(2).getCell(trainingHeaders.get("ประเภท")!).value).toBe("TRAINING");
    expect(trainingSheet.getRow(2).getCell(trainingHeaders.get("Record ID")!).value).toBe("trn-1");
    expect(trainingSheet.getRow(2).getCell(trainingHeaders.get("หัวข้อ/หมายเหตุ")!).value).toBe(
      "'@SUM(A1:A5) คัดกรอง NCDs",
    );
    expect(trainingSheet.getRow(3).getCell(trainingHeaders.get("ประเภท")!).value).toBe("ELEARNING");
    expect(trainingSheet.getRow(3).getCell(trainingHeaders.get("หลักสูตร")!).value).toBe(
      "หลักสูตร NCDs ออนไลน์",
    );
    expect(trainingSheet.getRow(3).getCell(trainingHeaders.get("เลือกได้ถึงวันที่")!).value).toBe(
      "2026-12-31",
    );

    // Sheet 8: Open Defects
    const defectSheet = multiWb.getWorksheet(FULL_AUDIT_MULTI_SHEET_NAMES[7])!;
    const defectHeaders = getHeaderIndexMap(defectSheet);
    expect(defectSheet.rowCount).toBe(2);
    expect(defectSheet.getRow(2).getCell(defectHeaders.get("รหัสเกณฑ์")!).value).toBe(
      "CRITICAL_POSTAL_CODE",
    );
  });
});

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

const DASHBOARD_FOR_EXPORT: DashboardSummaryResponse = {
  hasData: true,
  totalDistrictProfiles: 2,
  filters: { subdistrictCode: null, healthServiceCode: null },
  lastSync: {
    runId: "sync_20261127_001",
    syncMode: "INCREMENTAL",
    status: "COMPLETED",
    startedAtUtc: "2026-11-27T07:00:00.000Z",
    finishedAtUtc: "2026-11-27T07:01:00.000Z",
  },
  kpis: {
    activeTotal: 2,
    cleanCount: 1,
    cleanPercent: 50,
    criticalCount: 1,
    criticalPercent: 50,
    warningOnlyCount: 0,
    warningOnlyPercent: 0,
    missingInSourceCount: 0,
  },
  topMissingFields: [],
  subdistricts: SONG_SUBDISTRICTS.map((s) => ({
    subdistrictCode: s.code,
    subdistrictNameTh: s.nameTh,
    activeTotal: s.code === "540601" ? 2 : 0,
    cleanCount: s.code === "540601" ? 1 : 0,
    cleanPercent: s.code === "540601" ? 50 : 0,
    criticalCount: s.code === "540601" ? 1 : 0,
    warningOnlyCount: 0,
    missingInSourceCount: 0,
  })),
  healthServices: [
    {
      healthServiceCode: "GA0006419",
      healthServiceNameTh: "รพ.สต.บ้านหนุน",
      primarySubdistrictCode: "540601",
      primarySubdistrictNameTh: "บ้านหนุน",
      isUnassigned: false,
      activeTotal: 2,
      cleanCount: 1,
      cleanPercent: 50,
      criticalCount: 1,
      warningOnlyCount: 0,
      missingInSourceCount: 0,
    },
  ],
  filterOptions: {
    healthServices: [
      {
        code: "GA0006419",
        nameTh: "รพ.สต.บ้านหนุน",
        subdistrictCode: "540601",
        isUnassigned: false,
      },
      {
        code: UNASSIGNED_HEALTH_SERVICE_CODE,
        nameTh: UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
        subdistrictCode: null,
        isUnassigned: true,
      },
    ],
  },
};

const LIST_FOR_EXPORT: VolunteerListResponse = {
  items: [
    {
      osmId: "osm-01",
      osmCode: "0054060101",
      fullName: "นายสมชาย ใจดี",
      citizenIdMasked: "1-5406-xxxxx-xx-x",
      subdistrictCode: "540601",
      subdistrictNameTh: "บ้านหนุน",
      villageNo: "01",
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
        { ruleCode: "CRITICAL_POSTAL_CODE", severity: "CRITICAL", labelTh: "รหัสไปรษณีย์" },
      ],
      latestNote: null,
      detailSyncedAtUtc: "2026-11-26T09:00:00.000Z",
    },
  ],
  pagination: {
    page: 1,
    pageSize: 25,
    total: 1,
    totalPages: 1,
    districtTotal: 2,
  },
  appliedFilters: {
    subdistrictCode: "540601",
    villageNo: null,
    healthServiceCode: null,
    severity: "CRITICAL",
    ruleCode: null,
    presenceStatus: "ACTIVE",
    allowanceStatus: null,
    hasNote: null,
    hasSearchQuery: false,
  },
  filterOptions: {
    villages: [
      {
        subdistrictCode: "540601",
        villageNo: "1",
        villageCode: "540601001",
        villageNameTh: "บ้านหนุนเหนือ",
      },
    ],
    healthServices: DASHBOARD_FOR_EXPORT.filterOptions.healthServices,
  },
};

describe("Seam 2 — Export file names", () => {
  it.each([
    [
      "the morning, when UTC is still on the day before",
      "2026-12-28T23:30:00.000Z",
      "20261229-0630",
    ],
    ["midnight in Thailand", "2026-12-31T17:00:00.000Z", "20270101-0000"],
    ["the afternoon", "2026-11-27T08:00:00.000Z", "20261127-1500"],
  ])("uses the date and time in Thailand for %s", (_when, exportedAtUtc, stamp) => {
    expect(
      buildExportFilename("safe", "audit_sheet", LIST_FOR_EXPORT.appliedFilters, exportedAtUtc),
    ).toBe(`thaiphc-safe-handoff-540601-${stamp}.xlsx`);
    expect(
      buildExportFilename("full", "audit_sheet", LIST_FOR_EXPORT.appliedFilters, exportedAtUtc),
    ).toBe(`thaiphc-full-audit-540601-${stamp}.xlsx`);
    expect(
      buildExportFilename("full", "multi_sheet", LIST_FOR_EXPORT.appliedFilters, exportedAtUtc),
    ).toBe(`thaiphc-full-6section-540601-${stamp}.xlsx`);
  });
});

describe("Seam 2 — Dual-Mode Export Modal UI (Volunteer Audit Workspace & Quality Dashboard)", () => {
  const originalFetch = globalThis.fetch;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    globalThis.fetch = vi.fn(() => {
      throw new Error("Seam 2 tests must never invoke live network fetch()");
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it("waits for the current search and exports every matching page with the Safe Handoff workbook fields", async () => {
    const user = userEvent.setup();
    const items = Array.from({ length: 26 }, (_, index) => ({
      ...SAMPLE_SAFE_PAYLOAD.items[0]!,
      osmId: `synthetic-${index + 1}`,
      osmCode: `005406${String(index + 1).padStart(4, "0")}`,
    }));
    let finishSearch!: () => void;
    const searchGate = new Promise<void>((resolve) => {
      finishSearch = resolve;
    });
    const searchStarted = vi.fn();
    const api = createMockPortalApi({ dashboardSummary: DASHBOARD_FOR_EXPORT });
    vi.spyOn(api, "getVolunteers").mockImplementation(async (filters) => {
      if (filters?.q !== "005406" || filters.subdistrictCode !== "540601") {
        return LIST_FOR_EXPORT;
      }
      searchStarted();
      await searchGate;
      const page = filters.page ?? 1;
      return {
        ...LIST_FOR_EXPORT,
        items: items.slice((page - 1) * 25, page * 25).map((item) => ({
          ...LIST_FOR_EXPORT.items[0]!,
          osmId: item.osmId,
          osmCode: item.osmCode,
        })),
        pagination: { page, pageSize: 25, total: 26, totalPages: 2, districtTotal: 27 },
        appliedFilters: { ...LIST_FOR_EXPORT.appliedFilters, hasSearchQuery: true },
      };
    });
    const exportRequest = vi
      .spyOn(api, "exportVolunteers")
      .mockImplementation(async (mode, filters) => ({
        ...SAMPLE_SAFE_PAYLOAD,
        items:
          mode === "safe" && filters?.q === "005406" && filters.subdistrictCode === "540601"
            ? items
            : [],
        total: 26,
        appliedFilters: { ...SAMPLE_SAFE_PAYLOAD.appliedFilters, hasSearchQuery: true },
      }));
    const capturedBlobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob) => {
      if (blob instanceof Blob) capturedBlobs.push(blob);
      return "blob:synthetic-filtered-export";
    });
    URL.revokeObjectURL = vi.fn();

    renderApp(api);
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await screen.findByRole("table", { name: /ตารางตรวจสอบรายชื่อ อสม\./ });
    await user.selectOptions(screen.getByLabelText("ตำบล"), "540601");
    await user.type(screen.getByRole("textbox", { name: "ค้นหา อสม." }), "005406");
    await user.click(screen.getByRole("button", { name: /^ส่งออก Excel/ }));

    const dialog = screen.getByRole("dialog", { name: /ส่งออกไฟล์ Excel/ });
    const confirm = within(dialog).getByRole("button", { name: /ดาวน์โหลด Safe Handoff/ });
    expect(dialog).toHaveTextContent('คำค้นหา: "005406"');
    expect(dialog).toHaveTextContent("กำลังอัปเดตจำนวน");
    expect(confirm).toBeDisabled();
    await waitFor(() => expect(searchStarted).toHaveBeenCalled());
    expect(confirm).toBeDisabled();
    expect(exportRequest).not.toHaveBeenCalled();

    finishSearch();
    expect(await within(dialog).findByText(/26 คน/)).toBeVisible();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "หน้าถัดไป" }));
    await screen.findAllByText("0054060026");
    await user.click(screen.getByRole("button", { name: /^ส่งออก Excel/ }));
    const pageTwoDialog = screen.getByRole("dialog", { name: /ส่งออกไฟล์ Excel/ });
    expect(await within(pageTwoDialog).findByText(/26 คน/)).toBeVisible();
    await user.click(within(pageTwoDialog).getByRole("button", { name: /ดาวน์โหลด Safe Handoff/ }));

    await waitFor(() => expect(capturedBlobs).toHaveLength(1));
    const workbook = await parseWorkbookFromBlob(capturedBlobs[0]!);
    expect(exportRequest).toHaveBeenCalledExactlyOnceWith("safe", {
      subdistrictCode: "540601",
      villageNo: null,
      healthServiceCode: null,
      severity: null,
      ruleCode: null,
      presenceStatus: null,
      allowanceStatus: null,
      hasNote: null,
      q: "005406",
    });
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([SAFE_HANDOFF_SHEET_NAME]);
    const sheet = workbook.worksheets[0]!;
    const headers = getHeaderIndexMap(sheet);
    expect([...headers.keys()].join(" ")).not.toMatch(/ธนาคาร|บัญชี|คู่สมรส|บุตร/);
    expect(sheet.rowCount).toBe(27);
    expect(sheet.getRow(2).getCell(headers.get("รหัส อสม.")!).value).toBe("0054060001");
    const lastCode = sheet.getRow(27).getCell(headers.get("รหัส อสม.")!);
    expect(lastCode.value).toBe("0054060026");
    expect(lastCode.numFmt).toBe("@");
    expect(collectAllWorkbookText(workbook)).toContain("1-5406-xxxxx-xx-x");
    expect(collectAllWorkbookText(workbook)).not.toContain(RAW_CITIZEN_ID);
    expect(sheet.getRow(2).getCell(headers.get("ชื่อ-นามสกุล")!).value).toMatch(/^'=/);
    assertNoFormulasInWorkbook(workbook);
    expect(await within(pageTwoDialog).findByText(/ดาวน์โหลดไฟล์สำเร็จ \(26 รายการ\)/)).toBeVisible();
  });

  it("lets the operator retry a failed count before downloading from the volunteer list", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi({ dashboardSummary: DASHBOARD_FOR_EXPORT });
    vi.spyOn(api, "getVolunteers")
      .mockRejectedValueOnce(new Error("Count unavailable"))
      .mockResolvedValue(LIST_FOR_EXPORT);
    const exportRequest = vi.spyOn(api, "exportVolunteers");

    renderApp(api);
    await user.click(await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await screen.findByText("Count unavailable");
    await user.click(screen.getByRole("button", { name: /^ส่งออก Excel/ }));
    const dialog = screen.getByRole("dialog", { name: /ส่งออกไฟล์ Excel/ });
    const confirm = within(dialog).getByRole("button", { name: /ดาวน์โหลด Safe Handoff/ });
    expect(confirm).toBeDisabled();
    expect(dialog).toHaveTextContent("ไม่สามารถโหลดจำนวน อสม. ได้");

    await user.click(within(dialog).getByRole("button", { name: "ลองโหลดจำนวนอีกครั้ง" }));
    expect(await within(dialog).findByText("1 คน")).toBeVisible();
    expect(confirm).toBeEnabled();
    expect(exportRequest).not.toHaveBeenCalled();
  });

  it("opens from Volunteer Audit Workspace with active filter scope, defaults to Safe Handoff Export, contrasts Full Audit Export with crimson Audit Log callout, generates real .xlsx Blobs, and restores focus on Escape", async () => {
    const user = userEvent.setup();
    const capturedBlobs: Blob[] = [];
    URL.createObjectURL = vi.fn((obj: Blob | MediaSource) => {
      if (obj instanceof Blob) {
        capturedBlobs.push(obj);
      }
      return "blob:mock-xlsx-url";
    });
    URL.revokeObjectURL = vi.fn();

    const exportCalls: Array<{ mode: VolunteerExportMode; filters?: VolunteerExportFilters }> = [];
    const api = createMockPortalApi({
      dashboardSummary: DASHBOARD_FOR_EXPORT,
      volunteers: LIST_FOR_EXPORT,
      exportVolunteers: (mode, filters) => {
        exportCalls.push({ mode, filters });
        return mode === "safe" ? SAMPLE_SAFE_PAYLOAD : SAMPLE_FULL_PAYLOAD;
      },
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");

    // Navigate to Volunteer Audit Workspace & apply subdistrict + severity filters
    await user.click(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ }));
    await screen.findByRole("table", { name: /ตารางตรวจสอบรายชื่อ อสม\./ });
    await user.selectOptions(screen.getByLabelText("ตำบล"), "540601");
    await user.selectOptions(screen.getByLabelText("ระดับปัญหา"), "CRITICAL");

    // Open Dual-Mode Export Modal
    const exportTrigger = screen.getByRole("button", { name: /ส่งออก Excel \(1 รายการ\)/ });
    await user.click(exportTrigger);

    const dialog = await screen.findByRole("dialog", { name: /ส่งออกไฟล์ Excel/ });
    // Shows active filter scope & row count
    expect(dialog).toHaveTextContent("1 คน");
    expect(dialog).toHaveTextContent("540601 บ้านหนุน");
    expect(dialog).toHaveTextContent("CRITICAL");

    // Defaults to Safe Handoff Export with explicit privacy boundary notice
    const safeRadio = within(dialog).getByRole("radio", { name: /Safe Handoff Export/ });
    const fullRadio = within(dialog).getByRole("radio", { name: /Full Audit Export/ });
    expect(safeRadio).toBeChecked();
    expect(fullRadio).not.toBeChecked();
    expect(dialog).toHaveTextContent("ไม่รวมเลขบัตรเต็ม เลขบัญชีธนาคาร คู่สมรส และบุตร");

    // Trigger Safe Handoff Export download -> generates real .xlsx Blob
    await user.click(within(dialog).getByRole("button", { name: /ดาวน์โหลด Safe Handoff/ }));

    await waitFor(() => {
      expect(exportCalls).toHaveLength(1);
    });
    expect(exportCalls[0]).toMatchObject({
      mode: "safe",
      filters: {
        subdistrictCode: "540601",
        severity: "CRITICAL",
      },
    });
    await waitFor(() => {
      expect(capturedBlobs).toHaveLength(1);
    });
    const safeWb = await parseWorkbookFromBlob(capturedBlobs[0]!);
    expect(safeWb.worksheets.map((ws) => ws.name)).toEqual([SAFE_HANDOFF_SHEET_NAME]);
    expect(collectAllWorkbookText(safeWb)).not.toContain(RAW_CITIZEN_ID);

    // Switch to Full Audit Export -> reveals crimson Audit Log sensitivity notice + layout choices + required PDPA checkbox
    await user.click(fullRadio);
    expect(fullRadio).toBeChecked();
    expect(dialog).toHaveTextContent("Audit Log");
    expect(dialog).toHaveTextContent("EXPORT_FULL");
    expect(within(dialog).getByRole("radio", { name: /ครบทั้ง 6 ส่วน/ })).toBeChecked();
    const fullConfirmButton = within(dialog).getByRole("button", {
      name: /ยืนยันดาวน์โหลด Full Audit/,
    });
    expect(fullConfirmButton).toBeDisabled();
    expect(exportCalls).toHaveLength(1);
    expect(capturedBlobs).toHaveLength(1);

    // Check internal-use PDPA acknowledgement -> enables Full Audit Export
    const pdpaCheckbox = within(dialog).getByRole("checkbox", {
      name: /ยืนยันว่าไฟล์ฉบับเต็มนี้ใช้ตรวจสอบภายใน สสอ\./,
    });
    await user.click(pdpaCheckbox);
    expect(fullConfirmButton).toBeEnabled();

    // Trigger Full Audit Export (multi_sheet) -> generates real 8-sheet .xlsx Blob
    await user.click(fullConfirmButton);
    await waitFor(() => {
      expect(exportCalls).toHaveLength(2);
    });
    expect(exportCalls[1]).toEqual({ mode: "full", filters: exportCalls[0]?.filters });
    await waitFor(() => {
      expect(capturedBlobs).toHaveLength(2);
    });
    const fullWb = await parseWorkbookFromBlob(capturedBlobs[1]!);
    expect(fullWb.worksheets.map((ws) => ws.name)).toEqual([...FULL_AUDIT_MULTI_SHEET_NAMES]);
    expect(collectAllWorkbookText(fullWb)).toContain(RAW_CHILD_CITIZEN_ID);
    expect(collectAllWorkbookText(fullWb)).toContain(RAW_BANK_ACCOUNT);
    assertNoFormulasInWorkbook(fullWb);

    await user.click(within(dialog).getByRole("radio", { name: /ตารางตรวจสอบฉบับเต็ม/ }));
    expect(within(dialog).queryByText(/ดาวน์โหลดไฟล์สำเร็จ/)).not.toBeInTheDocument();
    expect(exportCalls).toHaveLength(2);

    // Escape closes modal and restores focus to trigger button
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /ส่งออกไฟล์ Excel/ })).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(exportTrigger);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("waits for the Dashboard scope, then shows preparation, errors and the actual downloaded count", async () => {
    const user = userEvent.setup();
    const capturedBlobs: Blob[] = [];
    URL.createObjectURL = vi.fn((obj: Blob | MediaSource) => {
      if (obj instanceof Blob) {
        capturedBlobs.push(obj);
      }
      return "blob:mock-dashboard-xlsx-url";
    });
    URL.revokeObjectURL = vi.fn();

    let resolveScopedSummary!: (summary: DashboardSummaryResponse) => void;
    const scopedSummary = new Promise<DashboardSummaryResponse>((resolve) => {
      resolveScopedSummary = resolve;
    });
    let rejectDownload!: (error: Error) => void;
    const firstDownload = new Promise<SafeHandoffExportResponse>((_, reject) => {
      rejectDownload = reject;
    });
    const api = createMockPortalApi({ dashboardSummary: DASHBOARD_FOR_EXPORT });
    const scope = { subdistrictCode: "540601", healthServiceCode: "GA0006419" };
    vi.spyOn(api, "getDashboardSummary").mockImplementation(async (filters) =>
      filters?.healthServiceCode
        ? scopedSummary
        : { ...DASHBOARD_FOR_EXPORT, filters: { ...DASHBOARD_FOR_EXPORT.filters, ...filters } },
    );
    const scopedRows = [
      ...SAMPLE_SAFE_PAYLOAD.items,
      {
        ...SAMPLE_SAFE_PAYLOAD.items[0]!,
        osmId: "synthetic-missing",
        osmCode: "0054060110",
        presenceStatus: "MISSING_IN_SOURCE" as const,
      },
    ].map((item) => ({
      ...item,
      healthServiceCode: scope.healthServiceCode,
      healthServiceNameTh: "รพ.สต.บ้านหนุน",
    }));
    const exportRequest = vi
      .spyOn(api, "exportVolunteers")
      .mockReturnValueOnce(firstDownload)
      .mockResolvedValueOnce({
        ...SAMPLE_SAFE_PAYLOAD,
        total: 3,
        items: scopedRows,
        appliedFilters: {
          ...SAMPLE_SAFE_PAYLOAD.appliedFilters,
          ...scope,
          severity: null,
          presenceStatus: null,
        },
      });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");

    await user.selectOptions(await screen.findByLabelText(/กรองตามตำบล/), "540601");
    await user.selectOptions(screen.getByLabelText(/กรองตามหน่วยบริการ/), "GA0006419");

    // Click primary export CTA on Dashboard -> opens Dual-Mode Export Modal directly
    const dashboardExportCta = screen.getByRole("button", {
      name: /ส่งออก Excel \(รพ\.สต\. \/ สสอ\.\)/,
    });
    await user.click(dashboardExportCta);

    const dialog = await screen.findByRole("dialog", { name: /ส่งออกไฟล์ Excel/ });
    const confirm = within(dialog).getByRole("button", { name: /ดาวน์โหลด Safe Handoff/ });
    expect(within(dialog).getByRole("radio", { name: /Safe Handoff Export/ })).toBeChecked();
    expect(dialog).toHaveTextContent("ผู้รับ รพ.สต.");
    expect(dialog).toHaveTextContent("540601 บ้านหนุน");
    expect(dialog).toHaveTextContent("GA0006419 รพ.สต.บ้านหนุน");
    expect(dialog).toHaveTextContent("กำลังอัปเดตจำนวน");
    expect(confirm).toBeDisabled();

    resolveScopedSummary({
      ...DASHBOARD_FOR_EXPORT,
      filters: scope,
      kpis: { ...DASHBOARD_FOR_EXPORT.kpis, missingInSourceCount: 1 },
    });
    expect(await within(dialog).findByText("3 คน")).toBeVisible();

    await user.click(confirm);
    expect(dialog).toHaveTextContent("กำลังดึงข้อมูลตามตัวกรอง");
    expect(confirm).toBeDisabled();
    expect(within(dialog).getByRole("radio", { name: /Full Audit Export/ })).toBeDisabled();
    expect(exportRequest).toHaveBeenCalledExactlyOnceWith("safe", scope);
    rejectDownload(new Error("Export unavailable"));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Export unavailable");
    expect(capturedBlobs).toHaveLength(0);
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(confirm).toHaveFocus();

    await user.click(confirm);
    expect(await within(dialog).findByText("ดาวน์โหลดไฟล์สำเร็จ (3 รายการ)")).toBeVisible();
    expect(capturedBlobs).toHaveLength(1);
    const workbook = await parseWorkbookFromBlob(capturedBlobs[0]!);
    expect(workbook.worksheets[0]!.rowCount).toBe(4);
    expect(collectAllWorkbookText(workbook)).toContain("0054060110");
    await user.click(within(dialog).getByRole("button", { name: "ปิด" }));
    expect(dashboardExportCta).toHaveFocus();
  });

  it("keeps the Dashboard export open after a count error and returns focus after retry", async () => {
    const user = userEvent.setup();
    const scopedFilters = { subdistrictCode: "540601", healthServiceCode: null };
    let rejectCount!: (error: Error) => void;
    const failingScope = new Promise<DashboardSummaryResponse>((_, reject) => {
      rejectCount = reject;
    });
    const api = createMockPortalApi();
    vi.spyOn(api, "getDashboardSummary")
      .mockResolvedValueOnce(DASHBOARD_FOR_EXPORT)
      .mockReturnValueOnce(failingScope)
      .mockResolvedValueOnce({ ...DASHBOARD_FOR_EXPORT, filters: scopedFilters });

    renderApp(api);
    await user.selectOptions(await screen.findByLabelText(/กรองตามตำบล/), "540601");
    await user.click(screen.getByRole("button", { name: /^ส่งออก Excel/ }));
    const dialog = screen.getByRole("dialog", { name: /ส่งออกไฟล์ Excel/ });
    rejectCount(new Error("Dashboard count unavailable"));
    const retry = await within(dialog).findByRole("button", { name: "ลองโหลดจำนวนอีกครั้ง" });
    await user.click(retry);
    expect(await within(dialog).findByText("2 คน")).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: /^ส่งออก Excel/ })).toHaveFocus();
  });

  it("confirms the filtered Full Audit worksheet from the Dashboard with the recipient, scope and Audit Log in context", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi();
    const filters = { subdistrictCode: "540601", healthServiceCode: "GA0006419" };
    vi.spyOn(api, "getDashboardSummary").mockResolvedValue({
      ...DASHBOARD_FOR_EXPORT,
      filters,
      kpis: { ...DASHBOARD_FOR_EXPORT.kpis, activeTotal: 1 },
    });
    let rejectExport!: (error: Error) => void;
    const pendingExport = new Promise<FullAuditExportResponse>((_, reject) => {
      rejectExport = reject;
    });
    const exportRequest = vi
      .spyOn(api, "exportVolunteers")
      .mockReturnValueOnce(pendingExport)
      .mockResolvedValueOnce({
        ...SAMPLE_FULL_PAYLOAD,
        appliedFilters: { ...SAMPLE_FULL_PAYLOAD.appliedFilters, ...filters },
      });
    const capturedBlobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob) => {
      if (blob instanceof Blob) capturedBlobs.push(blob);
      return "blob:synthetic-full-audit";
    });
    URL.revokeObjectURL = vi.fn();

    renderApp(api);
    await user.selectOptions(await screen.findByLabelText(/กรองตามตำบล/), filters.subdistrictCode);
    await user.selectOptions(screen.getByLabelText(/กรองตามหน่วยบริการ/), filters.healthServiceCode);
    const trigger = screen.getByRole("button", { name: /^ส่งออก Excel/ });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: /ส่งออกไฟล์ Excel/ });
    expect(within(dialog).getByRole("radio", { name: /Safe Handoff Export/ })).toBeChecked();
    expect(within(dialog).queryByRole("button", { name: /ยืนยันดาวน์โหลด Full Audit/ })).toBeNull();

    const fullMode = within(dialog).getByRole("radio", { name: /Full Audit Export/ });
    await user.click(fullMode);
    expect(fullMode).toHaveFocus();
    await user.click(within(dialog).getByRole("radio", { name: /ตารางตรวจสอบฉบับเต็ม/ }));
    const confirm = within(dialog).getByRole("button", { name: /ยืนยันดาวน์โหลด Full Audit/ });
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAccessibleDescription(
      /ผู้รับ District Operator \(สสอ\.\).*ข้อมูลส่วนบุคคลอ่อนไหว.*EXPORT_FULL.*1 คน.*540601 บ้านหนุน.*GA0006419 รพ\.สต\.บ้านหนุน/,
    );
    expect(exportRequest).not.toHaveBeenCalled();
    expect(capturedBlobs).toHaveLength(0);

    await user.click(
      within(dialog).getByRole("checkbox", {
        name: /ยืนยันว่าไฟล์ฉบับเต็มนี้ใช้ตรวจสอบภายใน สสอ\./,
      }),
    );
    expect(confirm).toBeEnabled();

    await user.click(confirm);
    expect(exportRequest).toHaveBeenCalledExactlyOnceWith("full", filters);
    expect(dialog).toHaveFocus();
    expect(within(dialog).getByText(/กำลังดึงข้อมูลตามตัวกรอง/)).toBeVisible();
    expect(confirm).toBeDisabled();
    rejectExport(new Error("Export unavailable"));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Export unavailable");
    expect(capturedBlobs).toHaveLength(0);
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(confirm).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(await within(dialog).findByText("ดาวน์โหลดไฟล์สำเร็จ (1 รายการ)")).toBeVisible();
    expect(exportRequest).toHaveBeenCalledTimes(2);
    expect(capturedBlobs).toHaveLength(1);
    const workbook = await parseWorkbookFromBlob(capturedBlobs[0]!);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([FULL_AUDIT_SINGLE_SHEET_NAME]);
    expect(collectAllWorkbookText(workbook)).toContain(RAW_CITIZEN_ID);
    expect(collectAllWorkbookText(workbook)).toContain(RAW_BANK_ACCOUNT);
    expect(collectAllWorkbookText(workbook)).not.toContain(RAW_CHILD_CITIZEN_ID);
    assertNoFormulasInWorkbook(workbook);

    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    expect(screen.getByRole("radio", { name: /Safe Handoff Export/ })).toBeChecked();
  });

  it("shows when the next Full Audit Export is possible after the limit, and still offers Safe Handoff Export", async () => {
    // 15:00 in Thailand, the day before the next possible export
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-27T08:00:00.000Z") });
    const user = userEvent.setup();
    const api = createMockPortalApi();
    vi.spyOn(api, "getDashboardSummary").mockResolvedValue(DASHBOARD_FOR_EXPORT);
    const exportRequest = vi
      .spyOn(api, "exportVolunteers")
      .mockRejectedValueOnce(
        new PortalApiError(
          429,
          "ACTION_LIMIT_REACHED",
          "The EXPORT_FULL limit for this operator is used up.",
          // Midnight in Thailand, which already belongs to the next day
          { retryAtUtc: "2026-12-27T17:00:00.000Z" },
        ),
      )
      .mockResolvedValueOnce(SAMPLE_SAFE_PAYLOAD);
    URL.createObjectURL = vi.fn(() => "blob:synthetic-safe");
    URL.revokeObjectURL = vi.fn();

    renderApp(api);
    const trigger = await screen.findByRole("button", { name: /^ส่งออก Excel/ });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: /ส่งออกไฟล์ Excel/ });
    await user.click(within(dialog).getByRole("radio", { name: /Full Audit Export/ }));
    await user.click(within(dialog).getByRole("checkbox", { name: /ยืนยันว่าไฟล์ฉบับเต็มนี้/ }));
    await user.click(within(dialog).getByRole("button", { name: /ยืนยันดาวน์โหลด Full Audit/ }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBe("ใช้ครบจำนวนที่กำหนดแล้ว ลองใหม่ได้พรุ่งนี้เวลา 00:00 น.");
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    // One attempt sends one request: the workbook choice never reaches the Worker.
    expect(exportRequest).toHaveBeenCalledTimes(1);

    await user.click(within(dialog).getByRole("radio", { name: /Safe Handoff Export/ }));
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /ดาวน์โหลด Safe Handoff/ }));
    expect(await within(dialog).findByText(/ดาวน์โหลดไฟล์สำเร็จ/)).toBeVisible();
  });
});
