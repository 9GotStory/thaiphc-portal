import {
  isValidTrackingFollowUpStatus,
  type AllowanceStatusCode,
  type TrackingFollowUpStatus,
  type TrackingNoteItem,
} from "../../shared/contracts.ts";

export interface TrackingNoteDbRow {
  id: number;
  osm_id: string;
  follow_up_status: string;
  note_text: string;
  author_email: string;
  original_author_email: string | null;
  created_at_utc: string;
  updated_at_utc: string;
}

export const TRACKING_NOTE_COLUMNS = `id, osm_id, follow_up_status, note_text, author_email,
  original_author_email, created_at_utc, updated_at_utc`;

export interface FullNameSource {
  full_name: string | null;
  prefix_id: string | null;
  first_name: string | null;
  last_name: string | null;
}

export function trimOrNull(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeAllowanceStatus(raw: string | null): AllowanceStatusCode {
  const trimmed = raw?.trim() ?? "";
  if (trimmed === "1" || trimmed === "2") {
    return trimmed;
  }
  return "0";
}

export function resolveVolunteerFullName(
  source: FullNameSource,
  prefixMap: ReadonlyMap<string, string>,
): string {
  const full = source.full_name?.trim();
  if (full) {
    return full;
  }
  const prefix = source.prefix_id ? (prefixMap.get(source.prefix_id.trim()) ?? "") : "";
  const first = source.first_name?.trim() ?? "";
  const last = source.last_name?.trim() ?? "";
  const combined = `${prefix}${first}${first && last ? " " : ""}${last}`.trim();
  return combined.length > 0 ? combined : "ไม่ระบุชื่อ";
}

export function mapTrackingNoteRow(row: TrackingNoteDbRow): TrackingNoteItem {
  const followUpStatus: TrackingFollowUpStatus = isValidTrackingFollowUpStatus(row.follow_up_status)
    ? row.follow_up_status
    : "NOT_STARTED";
  return {
    id: row.id,
    osmId: row.osm_id,
    followUpStatus,
    noteText: row.note_text,
    authorEmail: row.author_email,
    originalAuthorEmail: row.original_author_email,
    createdAtUtc: row.created_at_utc,
    updatedAtUtc: row.updated_at_utc,
  };
}
