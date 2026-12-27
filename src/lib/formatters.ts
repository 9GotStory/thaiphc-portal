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

/**
 * Thai clock time (`14:30`) from which a retry succeeds. Rounded up to the next whole minute,
 * because the seconds are not shown and trying at the start of that minute could be too early.
 */
export function formatBangkokRetryTime(isoUtc: string): string {
  const minuteMs = 60_000;
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(Math.ceil(Date.parse(isoUtc) / minuteMs) * minuteMs);
}
