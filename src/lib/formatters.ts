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

/** Thai calendar date with a short month name (`27 ธ.ค. 2569`). */
export function formatBangkokDate(isoUtc: string): string {
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(isoUtc));
}

/** Date and time in Thailand for a file name (`20261229-0756`), with the Gregorian year so that names sort by date. */
export function formatBangkokFileStamp(isoUtc: string): string {
  const bangkokOffsetMs = 7 * 60 * 60 * 1000;
  const bangkokIso = new Date(Date.parse(isoUtc) + bangkokOffsetMs).toISOString();
  return bangkokIso.slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
}

/**
 * Thai time from which a retry succeeds: `เวลา 14:30 น.`, or `พรุ่งนี้เวลา 10:00 น.` when that is
 * after midnight in Thailand. This wording suits limits of up to 24 hours; a longer one needs a
 * date. Rounded up to the next whole minute, because the seconds are not shown and trying at the
 * start of that minute could be too early.
 */
export function formatBangkokRetryTime(isoUtc: string): string {
  const minuteMs = 60_000;
  const retryAtMs = Math.ceil(Date.parse(isoUtc) / minuteMs) * minuteMs;
  const time = new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(retryAtMs);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" });
  const isLaterDay = day.format(retryAtMs) > day.format(Date.now());
  return `${isLaterDay ? "พรุ่งนี้" : ""}เวลา ${time} น.`;
}
