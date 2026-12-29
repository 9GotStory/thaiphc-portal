import writeXlsxFile, {
  type Cell,
  type CellObject,
  type Row,
  type Sheet,
  type SheetData,
} from "write-excel-file/universal";
import {
  ALLOWANCE_STATUS_OPTIONS,
  getTrackingFollowUpLabel,
  RETIREMENT_REASON_LABELS_TH,
  type FullAuditExportFamilyMember,
  type FullAuditExportLayout,
  type FullAuditExportResponse,
  type FullAuditExportRow,
  type SafeHandoffExportResponse,
  type VolunteerExportAppliedFilters,
  type VolunteerExportMode,
} from "../../shared/contracts.ts";
import { formatBangkokFileStamp, formatBangkokTimestamp } from "./formatters.ts";

export const SAFE_HANDOFF_SHEET_NAME = "รายชื่อแก้ไขข้อมูล_รพสต";
export const FULL_AUDIT_SINGLE_SHEET_NAME = "ตรวจสอบฉบับเต็ม_สสอ";

export const FULL_AUDIT_MULTI_SHEET_NAMES = [
  "1_ข้อมูลหลัก_อสม",
  "2_คู่สมรส",
  "3_บุตร",
  "4_ตำแหน่งทางการ",
  "5_ความชำนาญพิเศษ",
  "6_ตำแหน่งชมรม",
  "7_การอบรม_eLearning",
  "8_ข้อบกพร่องเปิดอยู่",
] as const;

const FORMULA_INJECTION_RE = /^[\t\r\n ]*[=+\-@]/;
const MISSING_FIELDS_COLUMN_WIDTH = 68;
const RETIREMENT_REASON_COLUMN_WIDTH = 36;
const TRACKING_NOTE_COLUMN_WIDTH_SAFE = 38;
const TRACKING_NOTE_COLUMN_WIDTH_FULL = 36;
const WRAPPED_LINE_HEIGHT_PT = 19;
const WRAPPED_ROW_PADDING_PT = 6;
const MIN_WRAPPED_ROW_HEIGHT_PT = 22;

const ALLOWANCE_LABEL_MAP = new Map<string, string>(
  ALLOWANCE_STATUS_OPTIONS.map((opt) => [opt.code, opt.labelTh]),
);

const TABLE_GRID_BORDER_COLOR = "#CBD5E1";
const TABLE_OUTER_BORDER_COLOR = "#94A3B8";
const HEADER_BOTTOM_BORDER_COLOR = "#64748B";

/** The look of a cell, without its content, so that it can be combined with a value of any type. */
type CellStyle = Omit<CellObject, "value" | "type">;

const CELL_BORDER_STYLE: CellStyle = {
  borderStyle: "thin",
  borderColor: TABLE_GRID_BORDER_COLOR,
};

const HEADER_STYLE: CellStyle = {
  fontWeight: "bold",
  backgroundColor: "#F1F5F9",
  textColor: "#0F172A",
  alignVertical: "center",
  borderStyle: "thin",
  borderColor: TABLE_GRID_BORDER_COLOR,
  topBorderColor: TABLE_OUTER_BORDER_COLOR,
  bottomBorderStyle: "medium",
  bottomBorderColor: HEADER_BOTTOM_BORDER_COLOR,
};

/**
 * Neutralizes spreadsheet formula-injection prefixes ('=', '+', '-', '@', including
 * leading tabs/newlines/spaces before them) on untrusted text cells by prefixing "'".
 */
export function neutralizeSpreadsheetFormula(value: string | null | undefined): string {
  if (value === null || value === undefined || value.length === 0) {
    return "";
  }
  if (FORMULA_INJECTION_RE.test(value)) {
    return `'${value}`;
  }
  return value;
}

function estimateWrappedRowHeight(
  text: string,
  columnWidthChars: number | undefined,
): number | undefined {
  if (!text || !columnWidthChars) {
    return undefined;
  }
  // Account for Thai glyph width & padding inside the column before calculating soft-wrap lines
  const effectiveCharsPerLine = Math.max(20, Math.floor(columnWidthChars * 0.85));
  const lines = text.split(/\r?\n/);
  let visualLines = 0;
  for (const line of lines) {
    visualLines += Math.max(1, Math.ceil(line.length / effectiveCharsPerLine));
  }
  if (visualLines <= 1) {
    return undefined;
  }
  return Math.max(
    MIN_WRAPPED_ROW_HEIGHT_PT,
    visualLines * WRAPPED_LINE_HEIGHT_PT + WRAPPED_ROW_PADDING_PT,
  );
}

function headerRow(labels: readonly string[]): Row {
  return labels.map((label) => ({
    ...HEADER_STYLE,
    value: label,
    type: String,
  }));
}

function textCell(
  value: string | null | undefined,
  options?: { wrap?: boolean; columnWidth?: number },
): CellObject {
  const safeValue = neutralizeSpreadsheetFormula(value);
  const height = options?.wrap
    ? estimateWrappedRowHeight(safeValue, options.columnWidth)
    : undefined;
  return {
    ...CELL_BORDER_STYLE,
    value: safeValue,
    type: String,
    alignVertical: "top",
    ...(options?.wrap ? { wrap: true } : {}),
    ...(height !== undefined ? { height } : {}),
  };
}

/**
 * Formats identifier values strictly as plain text (OOXML string + '@' number format)
 * so leading zeros on citizen_id, phone, postal_code, bank_account_number, osm_code,
 * village_no, and village_code never truncate in Microsoft Excel or Google Sheets.
 */
function idTextCell(value: string | null | undefined): CellObject {
  return {
    ...CELL_BORDER_STYLE,
    value: neutralizeSpreadsheetFormula(value),
    type: String,
    format: "@",
    alignVertical: "top",
  };
}

function numberCell(value: number | null | undefined): CellObject {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return textCell("");
  }
  return {
    ...CELL_BORDER_STYLE,
    value,
    type: Number,
    alignVertical: "top",
  };
}

function booleanTextCell(value: boolean | null | undefined): CellObject {
  if (value === null || value === undefined) {
    return textCell("");
  }
  return textCell(value ? "ใช่" : "ไม่ใช่");
}

function formatAllowanceLabel(code: string | null): string {
  return code === null ? "" : (ALLOWANCE_LABEL_MAP.get(code) ?? code);
}

function toStyledCellObject(cell: Cell): CellObject {
  if (cell !== null && cell !== undefined && typeof cell === "object" && !(cell instanceof Date)) {
    return { ...CELL_BORDER_STYLE, ...cell };
  }
  if (typeof cell === "number" && Number.isFinite(cell)) {
    return numberCell(cell);
  }
  return textCell(cell === null || cell === undefined ? "" : String(cell));
}

function applyTableFrameBorders(rows: SheetData, columnCount: number): SheetData {
  const lastRowIndex = rows.length - 1;
  const lastColIndex = columnCount - 1;

  return rows.map((row, rowIndex) => {
    const isHeaderRow = rowIndex === 0;
    const isLastRow = rowIndex === lastRowIndex;

    return Array.from({ length: columnCount }, (_, colIndex) => {
      const base = toStyledCellObject(row[colIndex]);
      const isFirstCol = colIndex === 0;
      const isLastCol = colIndex === lastColIndex;

      return {
        ...base,
        ...(isFirstCol
          ? { leftBorderStyle: "thin" as const, leftBorderColor: TABLE_OUTER_BORDER_COLOR }
          : {}),
        ...(isLastCol
          ? { rightBorderStyle: "thin" as const, rightBorderColor: TABLE_OUTER_BORDER_COLOR }
          : {}),
        ...(isLastRow && !isHeaderRow
          ? { bottomBorderStyle: "thin" as const, bottomBorderColor: TABLE_OUTER_BORDER_COLOR }
          : {}),
      };
    });
  });
}

function makeSheet(
  name: string,
  headers: readonly string[],
  widths: readonly number[],
  bodyRows: SheetData,
): Sheet<never> {
  if (widths.length !== headers.length) {
    throw new Error(
      `Excel sheet "${name}" column width mismatch: expected ${headers.length}, got ${widths.length}`,
    );
  }
  for (let i = 0; i < bodyRows.length; i += 1) {
    if (bodyRows[i]!.length !== headers.length) {
      throw new Error(
        `Excel sheet "${name}" row ${i + 2} column count mismatch: expected ${headers.length}, got ${bodyRows[i]!.length}`,
      );
    }
  }

  return {
    sheet: name,
    stickyRowsCount: 1,
    columns: widths.map((width) => ({ width })),
    data: applyTableFrameBorders([headerRow(headers), ...bodyRows], headers.length),
  };
}

function buildCoreProfileHeaders(includeFullPiiAndBank: boolean): readonly string[] {
  if (!includeFullPiiAndBank) {
    return [
      "ลำดับ",
      "รหัส อสม.",
      "ชื่อ-นามสกุล",
      "เลขบัตรประชาชน (ปกปิด)",
      "รหัสตำบล",
      "ตำบล",
      "หมู่ที่",
      "รหัสหมู่บ้าน",
      "ชื่อหมู่บ้าน",
      "รหัสหน่วยบริการ",
      "หน่วยบริการ",
      "สถานะต้นทาง",
      "ระดับปัญหา",
      "จำนวน Critical",
      "จำนวน Warning",
      "รายการฟิลด์ที่ขาด/ไม่ถูกต้อง",
      "สถานะติดตามล่าสุด",
      "บันทึกติดตามล่าสุด (สสอ.)",
    ];
  }

  return [
    "ลำดับ",
    "OSM ID",
    "รหัส อสม.",
    "เลขบัตรประชาชน",
    "คำนำหน้า",
    "ชื่อ",
    "นามสกุล",
    "ชื่อ-นามสกุล",
    "เบอร์โทรศัพท์",
    "อีเมล",
    "เพศ",
    "วันเดือนปีเกิด",
    "สถานภาพสมรส",
    "จำนวนบุตร",
    "อาชีพ",
    "ระดับการศึกษา",
    "หมู่เลือด",
    "สถานะการเป็น อสม.",
    "ใช้สมาร์ทโฟน",
    "ปีที่ขึ้นทะเบียน อสม.",
    "วันที่ขึ้นทะเบียน อสม.",
    "บ้านเลขที่",
    "ซอย",
    "ถนน",
    "หมู่ที่",
    "รหัสหมู่บ้าน",
    "ชื่อหมู่บ้าน",
    "รหัสตำบล",
    "ตำบล",
    "รหัสอำเภอ",
    "อำเภอ",
    "รหัสจังหวัด",
    "จังหวัด",
    "รหัสไปรษณีย์",
    "รหัสหน่วยบริการ",
    "หน่วยบริการ",
    "สิทธิ์ค่าป่วยการ",
    "สถานะค่าป่วยการขึ้นทะเบียนใหม่",
    "ธนาคาร",
    "เลขบัญชีธนาคาร",
    "สถานะใช้งาน (is_active)",
    "สถานะอนุมัติ",
    "วันที่อนุมัติ",
    "สถานะระบบ อสม. (osm_status)",
    "สถานะต้นทาง",
    "สาเหตุที่พ้นสภาพ",
    "ระดับปัญหา",
    "จำนวน Critical",
    "จำนวน Warning",
    "รายการฟิลด์ที่ขาด/ไม่ถูกต้อง",
    "สถานะติดตามล่าสุด",
    "บันทึกติดตามล่าสุด (สสอ.)",
    "ซิงก์ล่าสุด (UTC)",
  ];
}

const CORE_FULL_WIDTHS: readonly number[] = [
  8,
  18,
  16,
  18,
  12,
  18,
  18,
  24,
  15,
  22,
  10,
  14,
  14,
  11,
  20,
  20,
  10,
  20,
  12,
  12,
  14,
  14,
  14,
  18,
  10,
  14,
  22,
  12,
  16,
  10,
  14,
  10,
  14,
  14,
  14,
  26,
  16,
  22,
  26,
  18,
  14,
  14,
  18,
  18,
  18,
  RETIREMENT_REASON_COLUMN_WIDTH,
  12,
  12,
  12,
  MISSING_FIELDS_COLUMN_WIDTH,
  20,
  TRACKING_NOTE_COLUMN_WIDTH_FULL,
  22,
];

function buildFamilyMemberHeaders(roleLabelTh: string): readonly string[] {
  return [
    `เลขบัตรประชาชน${roleLabelTh}`,
    "คำนำหน้า",
    `ชื่อ${roleLabelTh}`,
    `นามสกุล${roleLabelTh}`,
    "เบอร์โทรศัพท์",
    "เพศ",
    "วันเดือนปีเกิด",
    "อาชีพ",
    "ระดับการศึกษา",
    "หมู่เลือด",
    "ที่อยู่เดียวกับ อสม.",
    "บ้านเลขที่",
    "ซอย",
    "ถนน",
    "หมู่ที่",
    "ชื่อหมู่บ้าน",
    "รหัสตำบล",
    "ตำบล",
    "รหัสอำเภอ",
    "อำเภอ",
    "รหัสจังหวัด",
    "จังหวัด",
    "รหัสไปรษณีย์",
  ];
}

const FAMILY_MEMBER_WIDTHS: readonly number[] = [
  18, 12, 18, 18, 15, 10, 14, 20, 20, 10, 16, 14, 14, 18, 10, 20, 12, 16, 10, 14, 10, 14, 14,
];

function buildFamilyMemberCells(member: FullAuditExportFamilyMember): Row {
  return [
    idTextCell(member.citizenId),
    textCell(member.prefixNameTh ?? member.prefixId),
    textCell(member.firstName),
    textCell(member.lastName),
    idTextCell(member.phone),
    textCell(member.gender),
    idTextCell(member.birthDate),
    textCell(member.occupationNameTh ?? member.occupationId),
    textCell(member.educationNameTh ?? member.educationId),
    textCell(member.bloodType),
    booleanTextCell(member.isSameAddress),
    textCell(member.addressNumber),
    textCell(member.alley),
    textCell(member.street),
    idTextCell(member.villageNo),
    textCell(member.villageNameTh ?? member.villageName),
    idTextCell(member.subdistrictId),
    textCell(member.subdistrictNameTh),
    idTextCell(member.districtId),
    textCell(member.districtNameTh),
    idTextCell(member.provinceId),
    textCell(member.provinceNameTh),
    idTextCell(member.postalCode),
  ];
}

function buildFullCoreRows(items: readonly FullAuditExportRow[]): SheetData {
  return items.map((row, index) => [
    numberCell(index + 1),
    idTextCell(row.osmId),
    idTextCell(row.osmCode),
    idTextCell(row.citizenId),
    textCell(row.prefixNameTh ?? row.prefixId),
    textCell(row.firstName),
    textCell(row.lastName),
    textCell(row.fullName),
    idTextCell(row.phone),
    textCell(row.email),
    textCell(row.gender),
    idTextCell(row.birthDate),
    textCell(row.maritalStatus),
    numberCell(row.numberOfChildren),
    textCell(row.occupationNameTh ?? row.occupationId),
    textCell(row.educationNameTh ?? row.educationId),
    textCell(row.bloodType),
    textCell(row.volunteerStatus),
    booleanTextCell(row.isSmartphoneOwner),
    idTextCell(row.osmYear),
    idTextCell(row.osmRegisteredDate),
    textCell(row.addressNumber),
    textCell(row.alley),
    textCell(row.street),
    idTextCell(row.villageNo),
    idTextCell(row.villageCode),
    textCell(row.villageNameTh ?? row.villageName),
    idTextCell(row.subdistrictCode),
    textCell(row.subdistrictNameTh),
    idTextCell(row.districtId),
    textCell(row.districtNameTh),
    idTextCell(row.provinceId),
    textCell(row.provinceNameTh),
    idTextCell(row.postalCode),
    idTextCell(row.healthServiceCode),
    textCell(row.healthServiceNameTh),
    textCell(formatAllowanceLabel(row.allowanceStatus)),
    textCell(row.newRegistrationAllowanceStatus),
    textCell(row.bankNameTh ?? row.bankId),
    idTextCell(row.bankAccountNumber),
    booleanTextCell(row.isActive),
    textCell(row.approvalStatus),
    textCell(row.approvalDate),
    textCell(row.osmStatus),
    textCell(row.presenceStatus),
    textCell(
      row.retirementReasonCode ? RETIREMENT_REASON_LABELS_TH[row.retirementReasonCode] : "",
      { wrap: true, columnWidth: RETIREMENT_REASON_COLUMN_WIDTH },
    ),
    textCell(row.severity),
    numberCell(row.openCriticalCount),
    numberCell(row.openWarningCount),
    textCell(row.missingFieldsSummaryTh, { wrap: true, columnWidth: MISSING_FIELDS_COLUMN_WIDTH }),
    textCell(row.latestNote ? getTrackingFollowUpLabel(row.latestNote.followUpStatus) : ""),
    textCell(row.latestNote?.noteText, {
      wrap: true,
      columnWidth: TRACKING_NOTE_COLUMN_WIDTH_FULL,
    }),
    textCell(row.detailSyncedAtUtc),
  ]);
}

export async function buildSafeHandoffWorkbookBlob(
  payload: SafeHandoffExportResponse,
): Promise<Blob> {
  const headers = buildCoreProfileHeaders(false);
  const widths = [
    8,
    16,
    26,
    20,
    12,
    16,
    10,
    14,
    22,
    14,
    28,
    18,
    12,
    14,
    14,
    MISSING_FIELDS_COLUMN_WIDTH,
    20,
    TRACKING_NOTE_COLUMN_WIDTH_SAFE,
  ];

  const rows: SheetData = payload.items.map((row, index) => [
    numberCell(index + 1),
    idTextCell(row.osmCode),
    textCell(row.fullName),
    idTextCell(row.citizenIdMasked),
    idTextCell(row.subdistrictCode),
    textCell(row.subdistrictNameTh),
    idTextCell(row.villageNo),
    idTextCell(row.villageCode),
    textCell(row.villageNameTh),
    idTextCell(row.healthServiceCode),
    textCell(row.healthServiceNameTh),
    textCell(row.presenceStatus),
    textCell(row.severity),
    numberCell(row.openCriticalCount),
    numberCell(row.openWarningCount),
    textCell(row.missingFieldsSummaryTh, { wrap: true, columnWidth: MISSING_FIELDS_COLUMN_WIDTH }),
    textCell(row.latestNote ? getTrackingFollowUpLabel(row.latestNote.followUpStatus) : ""),
    textCell(row.latestNote?.noteText, {
      wrap: true,
      columnWidth: TRACKING_NOTE_COLUMN_WIDTH_SAFE,
    }),
  ]);

  const sheet = makeSheet(SAFE_HANDOFF_SHEET_NAME, headers, widths, rows);
  return writeXlsxFile([sheet], {
    fontFamily: "Sarabun",
    fontSize: 11,
  }).toBlob();
}

export async function buildFullAuditWorkbookBlob(
  payload: FullAuditExportResponse,
  layout: FullAuditExportLayout,
): Promise<Blob> {
  const coreHeaders = buildCoreProfileHeaders(true);
  const coreRows = buildFullCoreRows(payload.items);

  if (layout === "audit_sheet") {
    const sheet = makeSheet(FULL_AUDIT_SINGLE_SHEET_NAME, coreHeaders, CORE_FULL_WIDTHS, coreRows);
    return writeXlsxFile([sheet], {
      fontFamily: "Sarabun",
      fontSize: 11,
    }).toBlob();
  }

  // 8-sheet full 6-section workbook
  const spouseRows: SheetData = [];
  const childRows: SheetData = [];
  const officialPositionRows: SheetData = [];
  const specialSkillRows: SheetData = [];
  const clubPositionRows: SheetData = [];
  const trainingRows: SheetData = [];
  const openDefectRows: SheetData = [];

  for (const row of payload.items) {
    if (row.spouse) {
      spouseRows.push([
        idTextCell(row.osmId),
        idTextCell(row.osmCode),
        textCell(row.fullName),
        ...buildFamilyMemberCells(row.spouse),
      ]);
    }

    for (const c of row.children) {
      childRows.push([
        idTextCell(row.osmId),
        idTextCell(row.osmCode),
        textCell(row.fullName),
        numberCell(c.orderOfChildren),
        ...buildFamilyMemberCells(c),
      ]);
    }

    for (const pos of row.officialPositions) {
      officialPositionRows.push([
        idTextCell(row.osmId),
        idTextCell(row.osmCode),
        textCell(row.fullName),
        idTextCell(pos.positionId),
        textCell(pos.positionNameTh),
        textCell(pos.customTitle),
        idTextCell(pos.recordId),
        idTextCell(pos.legacyCode),
      ]);
    }

    for (const skill of row.specialSkills) {
      specialSkillRows.push([
        idTextCell(row.osmId),
        idTextCell(row.osmCode),
        textCell(row.fullName),
        idTextCell(skill.skillId),
        textCell(skill.skillNameTh),
        textCell(skill.customSkill),
      ]);
    }

    for (const club of row.clubPositions) {
      clubPositionRows.push([
        idTextCell(row.osmId),
        idTextCell(row.osmCode),
        textCell(row.fullName),
        idTextCell(club.clubPositionId),
        textCell(club.clubPositionNameTh),
        textCell(club.appointedLevel),
        idTextCell(club.termStartYear),
        idTextCell(club.termEndYear),
        idTextCell(club.appointedDate),
        textCell(club.imagePath),
        textCell(club.certificatePath),
      ]);
    }

    for (const trn of row.trainings) {
      trainingRows.push([
        idTextCell(row.osmId),
        idTextCell(row.osmCode),
        textCell(row.fullName),
        textCell("TRAINING"),
        idTextCell(trn.recordId),
        idTextCell(trn.courseId ?? trn.elearningCourseKey),
        textCell(trn.courseNameTh),
        idTextCell(trn.trainedYear),
        textCell(trn.topic, { wrap: true }),
        textCell(trn.channel),
        textCell(""),
        textCell(""),
        textCell(""),
        textCell(""),
        idTextCell(trn.legacyCode),
      ]);
    }

    for (const course of row.elearningCourses) {
      trainingRows.push([
        idTextCell(row.osmId),
        idTextCell(row.osmCode),
        textCell(row.fullName),
        textCell("ELEARNING"),
        textCell(""),
        idTextCell(course.courseKey),
        textCell(course.label),
        textCell(course.completedAt ? formatBangkokTimestamp(course.completedAt) : ""),
        textCell(course.note, { wrap: true }),
        textCell("e-learning"),
        booleanTextCell(course.completed),
        numberCell(course.completedLessons),
        numberCell(course.totalLessons),
        textCell(course.selectableUntil),
        idTextCell(course.curriculumId),
      ]);
    }

    for (const defect of row.openDefects) {
      openDefectRows.push([
        idTextCell(row.osmId),
        idTextCell(row.osmCode),
        textCell(row.fullName),
        idTextCell(row.subdistrictCode),
        textCell(row.subdistrictNameTh),
        idTextCell(row.villageNo),
        textCell(row.healthServiceNameTh),
        textCell(defect.severity),
        idTextCell(defect.ruleCode),
        textCell(defect.section),
        textCell(defect.fieldName),
        textCell(defect.labelTh),
        textCell(defect.defectReason),
        textCell(defect.defectReasonTh, { wrap: true }),
        textCell(defect.firstDetectedAtUtc),
        textCell(defect.lastDetectedAtUtc),
      ]);
    }
  }

  const sheets: Sheet<never>[] = [
    makeSheet(FULL_AUDIT_MULTI_SHEET_NAMES[0], coreHeaders, CORE_FULL_WIDTHS, coreRows),
    makeSheet(
      FULL_AUDIT_MULTI_SHEET_NAMES[1],
      ["OSM ID", "รหัส อสม.", "ชื่อ-นามสกุล อสม.", ...buildFamilyMemberHeaders("คู่สมรส")],
      [18, 16, 24, ...FAMILY_MEMBER_WIDTHS],
      spouseRows,
    ),
    makeSheet(
      FULL_AUDIT_MULTI_SHEET_NAMES[2],
      ["OSM ID", "รหัส อสม.", "ชื่อ-นามสกุล อสม.", "ลำดับบุตร", ...buildFamilyMemberHeaders("บุตร")],
      [18, 16, 24, 10, ...FAMILY_MEMBER_WIDTHS],
      childRows,
    ),
    makeSheet(
      FULL_AUDIT_MULTI_SHEET_NAMES[3],
      [
        "OSM ID",
        "รหัส อสม.",
        "ชื่อ-นามสกุล อสม.",
        "รหัสตำแหน่ง",
        "ตำแหน่งทางการ",
        "ชื่อตำแหน่งเพิ่มเติม",
        "Record ID",
        "Legacy Code",
      ],
      [18, 16, 24, 18, 28, 26, 18, 14],
      officialPositionRows,
    ),
    makeSheet(
      FULL_AUDIT_MULTI_SHEET_NAMES[4],
      ["OSM ID", "รหัส อสม.", "ชื่อ-นามสกุล อสม.", "รหัสความชำนาญ", "ความชำนาญพิเศษ", "ความชำนาญเพิ่มเติม"],
      [18, 16, 24, 18, 30, 30],
      specialSkillRows,
    ),
    makeSheet(
      FULL_AUDIT_MULTI_SHEET_NAMES[5],
      [
        "OSM ID",
        "รหัส อสม.",
        "ชื่อ-นามสกุล อสม.",
        "รหัสตำแหน่งชมรม",
        "ตำแหน่งชมรม",
        "ระดับการแต่งตั้ง",
        "ปีเริ่มวาระ",
        "ปีสิ้นสุดวาระ",
        "วันที่แต่งตั้ง",
        "ไฟล์รูปภาพ",
        "ไฟล์เกียรติบัตร",
      ],
      [18, 16, 24, 18, 28, 16, 12, 12, 16, 26, 26],
      clubPositionRows,
    ),
    makeSheet(
      FULL_AUDIT_MULTI_SHEET_NAMES[6],
      [
        "OSM ID",
        "รหัส อสม.",
        "ชื่อ-นามสกุล อสม.",
        "ประเภท",
        "Record ID",
        "รหัสหลักสูตร",
        "หลักสูตร",
        "ปีที่อบรม/วันที่ผ่าน",
        "หัวข้อ/หมายเหตุ",
        "ช่องทาง",
        "ผ่าน e-Learning",
        "บทเรียนที่ผ่าน",
        "บทเรียนทั้งหมด",
        "เลือกได้ถึงวันที่",
        "รหัสอ้างอิง",
      ],
      [18, 16, 24, 12, 18, 18, 32, 18, 32, 14, 14, 14, 14, 18, 16],
      trainingRows,
    ),
    makeSheet(
      FULL_AUDIT_MULTI_SHEET_NAMES[7],
      [
        "OSM ID",
        "รหัส อสม.",
        "ชื่อ-นามสกุล อสม.",
        "รหัสตำบล",
        "ตำบล",
        "หมู่ที่",
        "หน่วยบริการ",
        "ระดับปัญหา",
        "รหัสเกณฑ์",
        "แท็บ/ส่วนข้อมูล",
        "ฟิลด์",
        "ชื่อฟิลด์ (ไทย)",
        "รหัสสาเหตุ",
        "รายละเอียดข้อบกพร่อง",
        "ตรวจพบครั้งแรก (UTC)",
        "ตรวจพบล่าสุด (UTC)",
      ],
      [18, 16, 24, 12, 16, 10, 26, 12, 26, 16, 20, 24, 24, 42, 22, 22],
      openDefectRows,
    ),
  ];

  return writeXlsxFile(sheets, {
    fontFamily: "Sarabun",
    fontSize: 11,
  }).toBlob();
}

export function buildExportFilename(
  mode: VolunteerExportMode,
  layout: FullAuditExportLayout,
  appliedFilters: VolunteerExportAppliedFilters,
  exportedAtUtc: string,
): string {
  const scopePart = appliedFilters.subdistrictCode
    ? appliedFilters.subdistrictCode
    : appliedFilters.healthServiceCode
      ? appliedFilters.healthServiceCode.toLowerCase().replace(/[^a-z0-9_-]/g, "")
      : "5406";
  const datePart = formatBangkokFileStamp(exportedAtUtc);
  if (mode === "safe") {
    return `thaiphc-safe-handoff-${scopePart}-${datePart}.xlsx`;
  }
  const layoutSlug = layout === "multi_sheet" ? "full-6section" : "full-audit";
  return `thaiphc-${layoutSlug}-${scopePart}-${datePart}.xlsx`;
}
