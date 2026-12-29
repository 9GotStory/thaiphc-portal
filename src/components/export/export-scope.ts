import {
  ALLOWANCE_STATUS_OPTIONS,
  getQualityRuleDefinition,
  getSongSubdistrictLabel,
  UNASSIGNED_HEALTH_SERVICE_CODE,
  UNASSIGNED_HEALTH_SERVICE_LABEL_TH,
  type DashboardFilterHealthServiceOption,
  type PresenceStatus,
  type VolunteerExportFilters,
} from "../../../shared/contracts.ts";

const PRESENCE_SCOPE_LABELS: Readonly<Record<PresenceStatus, string>> = {
  ACTIVE: "สถานะ: ปกติ (พบในต้นทาง)",
  MISSING_IN_SOURCE: "สถานะ: ไม่พบในต้นทาง (Missing in Source)",
  RETIRED: "สถานะ: พ้นสภาพ",
};

export interface ExportScopeOptions {
  healthServices?: readonly DashboardFilterHealthServiceOption[];
}

export function describeExportFilterScope(
  filters: VolunteerExportFilters,
  options?: ExportScopeOptions,
): string[] {
  const labels: string[] = [];

  if (filters.subdistrictCode) {
    labels.push(
      `ตำบล: ${getSongSubdistrictLabel(filters.subdistrictCode) ?? filters.subdistrictCode}`,
    );
  }
  if (filters.villageNo) {
    labels.push(`หมู่ที่: ${filters.villageNo}`);
  }
  if (filters.healthServiceCode) {
    if (filters.healthServiceCode === UNASSIGNED_HEALTH_SERVICE_CODE) {
      labels.push(`หน่วยบริการ: ${UNASSIGNED_HEALTH_SERVICE_LABEL_TH}`);
    } else {
      const matched = options?.healthServices?.find((h) => h.code === filters.healthServiceCode);
      labels.push(
        `หน่วยบริการ: ${matched ? `${matched.code} ${matched.nameTh}` : filters.healthServiceCode}`,
      );
    }
  }
  if (filters.severity) {
    const severityLabel =
      filters.severity === "CRITICAL"
        ? "CRITICAL · ข้อบกพร่องสำคัญ"
        : filters.severity === "WARNING"
          ? "WARNING · ข้อสังเกต"
          : "CLEAN · ข้อมูลสมบูรณ์";
    labels.push(`ระดับปัญหา: ${severityLabel}`);
  }
  if (filters.ruleCode) {
    const def = getQualityRuleDefinition(filters.ruleCode);
    labels.push(`เกณฑ์: ${def.labelTh}`);
  }
  if (filters.presenceStatus) {
    labels.push(PRESENCE_SCOPE_LABELS[filters.presenceStatus]);
  }
  if (filters.allowanceStatus) {
    const opt = ALLOWANCE_STATUS_OPTIONS.find((a) => a.code === filters.allowanceStatus);
    labels.push(`ค่าป่วยการ: ${opt?.labelTh ?? filters.allowanceStatus}`);
  }
  if (filters.hasNote === true) {
    labels.push("เฉพาะมีบันทึกติดตาม");
  } else if (filters.hasNote === false) {
    labels.push("เฉพาะยังไม่มีบันทึกติดตาม");
  }
  if (filters.q && filters.q.trim().length > 0) {
    labels.push(`คำค้นหา: "${filters.q.trim()}"`);
  }

  return labels.length > 0 ? labels : ["ทั้งอำเภอสอง (5406)"];
}
