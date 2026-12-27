import type { D1Database } from "@cloudflare/workers-types";
import {
  isValidTrackingFollowUpStatus,
  type AuditActionType,
  type TrackingFollowUpStatus,
  type TrackingNoteMutationResponse,
} from "../../shared/contracts.ts";
import { buildAuditLogStatement } from "../audit/audit-log.ts";
import { mapTrackingNoteRow, type TrackingNoteDbRow } from "./volunteer-helpers.ts";
import { VolunteerQueryError } from "./volunteer-list.ts";

const MAX_NOTE_TEXT_LENGTH = 2000;

interface ValidatedCreateNoteInput {
  followUpStatus: TrackingFollowUpStatus;
  noteText: string;
}

interface ValidatedUpdateNoteInput {
  followUpStatus?: TrackingFollowUpStatus;
  noteText?: string;
}

function assertJsonObject(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new VolunteerQueryError(
      400,
      "INVALID_NOTE_REQUEST",
      "Request body must be a JSON object.",
    );
  }
  return raw as Record<string, unknown>;
}

function validateFollowUpStatusValue(value: unknown): TrackingFollowUpStatus {
  const rawStatus = typeof value === "string" ? value.trim() : "";
  if (!isValidTrackingFollowUpStatus(rawStatus)) {
    throw new VolunteerQueryError(
      400,
      "INVALID_FOLLOW_UP_STATUS",
      "followUpStatus must be one of NOT_STARTED, NOTIFIED_FACILITY, FACILITY_FIXING, or AWAITING_SYNC_VERIFY.",
    );
  }
  return rawStatus;
}

function validateNoteTextValue(value: unknown): string {
  const rawText = typeof value === "string" ? value.trim() : "";
  if (rawText.length === 0) {
    throw new VolunteerQueryError(
      400,
      "INVALID_NOTE_TEXT",
      "noteText is required and cannot be empty.",
    );
  }
  if (rawText.length > MAX_NOTE_TEXT_LENGTH) {
    throw new VolunteerQueryError(
      400,
      "NOTE_TEXT_TOO_LONG",
      `noteText must not exceed ${MAX_NOTE_TEXT_LENGTH} characters.`,
    );
  }
  return rawText;
}

function validateCreateNoteInput(raw: unknown): ValidatedCreateNoteInput {
  const record = assertJsonObject(raw);
  const followUpStatus =
    record.followUpStatus === undefined || record.followUpStatus === null
      ? "NOT_STARTED"
      : validateFollowUpStatusValue(record.followUpStatus);
  const noteText = validateNoteTextValue(record.noteText);
  return { followUpStatus, noteText };
}

function validateUpdateNoteInput(raw: unknown): ValidatedUpdateNoteInput {
  const record = assertJsonObject(raw);
  const hasStatus = "followUpStatus" in record && record.followUpStatus !== undefined;
  const hasText = "noteText" in record && record.noteText !== undefined;

  if (!hasStatus && !hasText) {
    throw new VolunteerQueryError(
      400,
      "INVALID_NOTE_REQUEST",
      "At least one of followUpStatus or noteText must be provided.",
    );
  }

  return {
    ...(hasStatus ? { followUpStatus: validateFollowUpStatusValue(record.followUpStatus) } : {}),
    ...(hasText ? { noteText: validateNoteTextValue(record.noteText) } : {}),
  };
}

function parsePositiveNoteId(rawNoteId: string): number {
  const trimmed = rawNoteId.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new VolunteerQueryError(400, "INVALID_NOTE_ID", "noteId must be a positive integer.");
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new VolunteerQueryError(400, "INVALID_NOTE_ID", "noteId must be a positive integer.");
  }
  return parsed;
}

export async function createTrackingNote(
  db: D1Database,
  rawOsmId: string,
  rawBody: unknown,
  actorEmail: string,
  now: () => number = Date.now,
): Promise<TrackingNoteMutationResponse> {
  const osmId = rawOsmId.trim();
  if (!osmId) {
    throw new VolunteerQueryError(400, "INVALID_OSM_ID", "Volunteer osmId is required.");
  }

  const input = validateCreateNoteInput(rawBody);

  const volunteer = await db
    .prepare("SELECT osm_id FROM osm_profiles WHERE osm_id = ?")
    .bind(osmId)
    .first<{ osm_id: string }>();

  if (!volunteer) {
    throw new VolunteerQueryError(
      404,
      "VOLUNTEER_NOT_FOUND",
      `Volunteer profile "${osmId}" was not found.`,
    );
  }

  const nowIso = new Date(now()).toISOString();
  // Execute note INSERT and NOTE_UPSERT audit log atomically in a single D1 batch transaction
  const batchResults = await db.batch([
    db
      .prepare(
        `INSERT INTO tracking_notes (
           osm_id, follow_up_status, note_text, author_email, original_author_email,
           created_at_utc, updated_at_utc
         ) VALUES (?, ?, ?, ?, ?, ?, ?)
         RETURNING id, osm_id, follow_up_status, note_text, author_email, original_author_email,
                   created_at_utc, updated_at_utc`,
      )
      .bind(osmId, input.followUpStatus, input.noteText, actorEmail, actorEmail, nowIso, nowIso),
    db
      .prepare(
        `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
         VALUES (
           ?,
           ?,
           ?,
           json_object('operation', 'CREATE', 'noteId', last_insert_rowid(), 'followUpStatus', ?),
           ?
         )`,
      )
      .bind(
        actorEmail,
        "NOTE_UPSERT" satisfies AuditActionType,
        osmId,
        input.followUpStatus,
        nowIso,
      ),
  ]);

  const inserted = ((batchResults[0]?.results ?? []) as unknown as TrackingNoteDbRow[])[0];
  if (!inserted) {
    throw new Error("Failed to insert tracking note.");
  }

  return { note: mapTrackingNoteRow(inserted) };
}

export async function updateTrackingNote(
  db: D1Database,
  rawOsmId: string,
  rawNoteId: string,
  rawBody: unknown,
  actorEmail: string,
  now: () => number = Date.now,
): Promise<TrackingNoteMutationResponse> {
  const osmId = rawOsmId.trim();
  if (!osmId) {
    throw new VolunteerQueryError(400, "INVALID_OSM_ID", "Volunteer osmId is required.");
  }

  const noteId = parsePositiveNoteId(rawNoteId);
  const input = validateUpdateNoteInput(rawBody);

  const existing = await db
    .prepare(
      `SELECT id, osm_id, follow_up_status, note_text, author_email, original_author_email,
              created_at_utc, updated_at_utc
       FROM tracking_notes
       WHERE id = ? AND osm_id = ?`,
    )
    .bind(noteId, osmId)
    .first<TrackingNoteDbRow>();

  if (!existing) {
    throw new VolunteerQueryError(
      404,
      "TRACKING_NOTE_NOT_FOUND",
      `Tracking note "${noteId}" for volunteer "${osmId}" was not found.`,
    );
  }

  const existingMapped = mapTrackingNoteRow(existing);
  const nextStatus = input.followUpStatus ?? existingMapped.followUpStatus;
  const nextText = input.noteText ?? existingMapped.noteText;
  const nowIso = new Date(now()).toISOString();

  // A trigger on tracking_notes stores the replaced version within this same transaction.
  await db.batch([
    db
      .prepare(
        `UPDATE tracking_notes
         SET follow_up_status = ?, note_text = ?, author_email = ?, updated_at_utc = ?
         WHERE id = ? AND osm_id = ?`,
      )
      .bind(nextStatus, nextText, actorEmail, nowIso, noteId, osmId),
    buildAuditLogStatement(db, {
      actorEmail,
      actionType: "NOTE_UPSERT",
      targetId: osmId,
      metadata: {
        operation: "UPDATE",
        noteId,
        followUpStatus: nextStatus,
      },
      createdAtUtc: nowIso,
    }),
  ]);

  return {
    note: {
      ...existingMapped,
      followUpStatus: nextStatus,
      noteText: nextText,
      authorEmail: actorEmail,
      updatedAtUtc: nowIso,
    },
  };
}
