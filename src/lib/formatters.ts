import type { SyncMode } from "../../shared/contracts.ts";

export function formatSyncModeLabel(mode: SyncMode): string {
  switch (mode) {
    case "INCREMENTAL":
      return "Incremental Sync";
    case "SUBDISTRICT_REFRESH":
      return "Subdistrict Refresh";
    case "FULL_REFRESH":
      return "Full Refresh";
  }
}

export function formatNumber(n: number): string {
  return n.toLocaleString("th-TH");
}

export function formatPercent(p: number): string {
  return `${p.toFixed(1)}%`;
}

export function formatBangkokTimestamp(
  isoUtc: string | null | undefined,
  options?: { includeSeconds?: boolean; fallback?: string },
): string {
  if (!isoUtc) {
    return options?.fallback ?? "—";
  }
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return isoUtc;
  }
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    ...(options?.includeSeconds ? { second: "2-digit" } : {}),
    hour12: false,
  }).format(date);
}
