import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  LockKeyhole,
  OctagonAlert,
  ShieldAlert,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type {
  VolunteerActorInfo,
  VolunteerDetailDefectItem,
  VolunteerFamilyMemberDetail,
} from "../../../shared/contracts.ts";

export const GENDER_LABELS_TH: Readonly<Record<string, string>> = {
  male: "ชาย",
  female: "หญิง",
  other: "อื่นๆ",
};

export const MARITAL_STATUS_LABELS_TH: Readonly<Record<string, string>> = {
  single: "โสด",
  married: "สมรส",
  divorced: "หย่าร้าง",
  widowed: "หม้าย",
  separated: "แยกกันอยู่",
};

export const VOLUNTEER_STATUS_LABELS_TH: Readonly<Record<string, string>> = {
  already_volunteer: "เป็น อสม. ปฏิบัติงานอยู่",
  wants_to_be_volunteer: "ประสงค์สมัครเป็น อสม.",
  not_interested: "ไม่ประสงค์เป็น อสม.",
};

export const APPOINTED_LEVEL_LABELS_TH: Readonly<Record<string, string>> = {
  village: "ระดับหมู่บ้าน",
  subdistrict: "ระดับตำบล",
  district: "ระดับอำเภอ",
  province: "ระดับจังหวัด",
  region: "ระดับเขต",
  national: "ระดับประเทศ",
};

export function displayOrDash(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return "—";
  }
  const str = String(value).trim();
  return str.length > 0 ? str : "—";
}

export function formatBooleanTh(value: boolean | null): string {
  if (value === null) {
    return "ไม่ระบุ";
  }
  return value ? "ใช่" : "ไม่ใช่";
}

export function formatMappedEnum(
  raw: string | null,
  map: Readonly<Record<string, string>>,
): { primary: string; code: string | null } {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) {
    return { primary: "—", code: null };
  }
  const label = map[trimmed.toLowerCase()];
  if (label) {
    return { primary: label, code: trimmed };
  }
  return { primary: trimmed, code: null };
}

export function formatLookupValue(
  label: string | null,
  code: string | null,
): { primary: string; code: string | null } {
  const cleanLabel = label?.trim() ?? "";
  const cleanCode = code?.trim() ?? "";
  if (cleanLabel && cleanCode && cleanLabel !== cleanCode) {
    return { primary: cleanLabel, code: cleanCode };
  }
  if (cleanLabel) {
    return { primary: cleanLabel, code: null };
  }
  if (cleanCode) {
    return { primary: cleanCode, code: null };
  }
  return { primary: "—", code: null };
}

export function formatActor(actor: VolunteerActorInfo | null): string {
  if (!actor) {
    return "—";
  }
  const parts = [actor.name, actor.positionName, actor.scopeLabel, actor.scopeLevel].filter(
    (p): p is string => Boolean(p && p.trim().length > 0),
  );
  if (parts.length > 0) {
    return parts.join(" • ");
  }
  return actor.id ?? "—";
}

export function DefectReasonList({
  defects,
  includeFieldLabel = false,
  onInspectDefect,
}: {
  defects: readonly VolunteerDetailDefectItem[];
  includeFieldLabel?: boolean;
  onInspectDefect?: (defect: VolunteerDetailDefectItem) => void;
}) {
  return (
    <ul className="space-y-1">
      {defects.map((defect) => {
        const reason = (
          <span>
            <span className="font-mono font-semibold">{defect.severity}</span>
            {includeFieldLabel ? (
              <>
                {" "}
                <strong className="font-semibold">{defect.labelTh}</strong>
              </>
            ) : null}
            : {defect.defectReasonTh}
          </span>
        );
        return (
          <li
            key={defect.ruleCode}
            className={`flex items-start gap-1.5 text-xs font-medium leading-snug ${
              defect.severity === "CRITICAL" ? "text-critical-fg" : "text-warning-fg"
            }`}
          >
            {defect.severity === "CRITICAL" ? (
              <OctagonAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            {onInspectDefect ? (
              <button
                type="button"
                onClick={() => onInspectDefect(defect)}
                className="inline-flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-1.5 text-left transition-colors duration-150 hover:bg-card/60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <span className="underline underline-offset-2">{reason}</span>
                <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold no-underline opacity-90">
                  <span>ดูฟิลด์</span>
                  <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                </span>
              </button>
            ) : (
              reason
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface ProfileFieldProps {
  fieldName: string;
  label: string;
  value: ReactNode;
  codeHint?: string | null;
  defects?: readonly VolunteerDetailDefectItem[];
  mono?: boolean;
  fullWidth?: boolean;
}

export function ProfileField({
  fieldName,
  label,
  value,
  codeHint,
  defects,
  mono = false,
  fullWidth = false,
}: ProfileFieldProps) {
  const hasCritical = defects?.some((d) => d.severity === "CRITICAL") ?? false;
  const hasWarning = defects?.some((d) => d.severity === "WARNING") ?? false;
  const severityAttr = hasCritical ? "CRITICAL" : hasWarning ? "WARNING" : undefined;

  const containerClass = hasCritical
    ? "border-critical-border bg-critical-bg"
    : hasWarning
      ? "border-warning-border bg-warning-bg"
      : "border-border bg-muted/30";

  return (
    <div
      id={`volunteer-field-${fieldName}`}
      tabIndex={-1}
      data-testid={`profile-field-${fieldName}`}
      data-defect-severity={severityAttr}
      className={`rounded-lg border px-3 py-2 focus:outline-2 focus:-outline-offset-2 focus:outline-ring ${containerClass} ${fullWidth ? "sm:col-span-2" : ""}`}
    >
      <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
      <dd
        className={`mt-0.5 break-words text-sm leading-snug text-foreground ${
          mono ? "font-mono text-xs tabular-nums" : ""
        }`}
      >
        {value}
      </dd>
      {codeHint ? (
        <p className="mt-0.5 font-mono text-xs text-muted-foreground">รหัส: {codeHint}</p>
      ) : null}
      {defects && defects.length > 0 ? (
        <div className="mt-1.5">
          <DefectReasonList defects={defects} />
        </div>
      ) : null}
    </div>
  );
}

export function CopyValueButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function handleCopy() {
    try {
      await navigator.clipboard?.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copied ? `คัดลอก${label}แล้ว` : `คัดลอก${label}`}
      title={copied ? "คัดลอกแล้ว" : `คัดลอก${label}`}
      className="inline-flex min-h-8 min-w-8 items-center justify-center gap-1 rounded border border-input bg-card px-2 py-1 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
    >
      {copied ? (
        <Check className="h-3 w-3 shrink-0 text-clean-fg" aria-hidden="true" />
      ) : (
        <Copy className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      <span className="sr-only sm:not-sr-only">{copied ? "คัดลอกแล้ว" : "คัดลอก"}</span>
    </button>
  );
}

export function SensitiveIdentifierValue({
  maskedValue,
  revealedValue,
}: {
  maskedValue: string | null;
  revealedValue: string | null | undefined;
}) {
  if (revealedValue !== undefined) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-paused-border bg-paused-bg px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-paused-fg">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{displayOrDash(revealedValue)}</span>
      </span>
    );
  }
  if (!maskedValue) {
    return <span className="text-muted-foreground">—</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-border bg-muted px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-foreground">
      <LockKeyhole className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
      <span>{maskedValue}</span>
    </span>
  );
}

export function SectionDefectBanner({
  fieldName,
  defects,
}: {
  fieldName: string;
  defects?: readonly VolunteerDetailDefectItem[];
}) {
  if (!defects || defects.length === 0) {
    return null;
  }
  const isCritical = defects.some((d) => d.severity === "CRITICAL");
  return (
    <div
      data-testid={`profile-field-${fieldName}`}
      data-defect-severity={isCritical ? "CRITICAL" : "WARNING"}
      className={`rounded-lg border px-3 py-2.5 text-xs ${
        isCritical
          ? "border-critical-border bg-critical-bg text-critical-fg"
          : "border-warning-border bg-warning-bg text-warning-fg"
      }`}
    >
      <DefectReasonList defects={defects} includeFieldLabel />
    </div>
  );
}

export function FamilyMemberCard({
  title,
  member,
  revealedCitizenId,
}: {
  title: string;
  member: VolunteerFamilyMemberDetail;
  revealedCitizenId: string | null | undefined;
}) {
  const prefix = formatLookupValue(member.prefixNameTh, member.prefixId);
  const occupation = formatLookupValue(member.occupationNameTh, member.occupationId);
  const education = formatLookupValue(member.educationNameTh, member.educationId);
  const gender = formatMappedEnum(member.gender, GENDER_LABELS_TH);
  const fullName = [
    prefix.primary !== "—" ? prefix.primary : "",
    member.firstName ?? "",
    member.lastName ?? "",
  ]
    .filter((p) => p.trim().length > 0)
    .join(" ");

  const resolvedVillageName = member.villageNameTh ?? member.villageName;
  const addressSummary = member.isSameAddress
    ? "ที่อยู่เดียวกับ อสม."
    : [
        member.addressNumber ? `บ้านเลขที่ ${member.addressNumber}` : null,
        member.alley ? `ซ.${member.alley}` : null,
        member.street ? `ถ.${member.street}` : null,
        member.villageNo ? `หมู่ ${member.villageNo}` : null,
        resolvedVillageName ? `(${resolvedVillageName})` : null,
        member.subdistrictNameTh ? `ต.${member.subdistrictNameTh}` : null,
        member.districtNameTh ? `อ.${member.districtNameTh}` : null,
        member.provinceNameTh ? `จ.${member.provinceNameTh}` : null,
        member.postalCode,
      ]
        .filter(Boolean)
        .join(" ") || "—";

  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <p className="text-xs font-semibold text-foreground">
          {title}: {fullName || "ไม่ระบุชื่อ"}
        </p>
        <SensitiveIdentifierValue
          maskedValue={member.citizenIdMasked}
          revealedValue={revealedCitizenId}
        />
      </div>
      <dl className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium text-muted-foreground">เพศ / วันเกิด</dt>
          <dd className="text-xs text-foreground">
            {gender.primary} • {displayOrDash(member.birthDate)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">เบอร์โทร / หมู่เลือด</dt>
          <dd className="font-mono text-xs tabular-nums text-foreground">
            {displayOrDash(member.phone)} • {displayOrDash(member.bloodType)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">อาชีพ</dt>
          <dd className="text-xs text-foreground">{occupation.primary}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">ระดับการศึกษา</dt>
          <dd className="text-xs text-foreground">{education.primary}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs font-medium text-muted-foreground">ที่อยู่</dt>
          <dd className="text-xs text-foreground">{addressSummary}</dd>
        </div>
      </dl>
    </div>
  );
}
