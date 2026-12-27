import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrackingNoteItem, UpdateTrackingNoteRequest } from "../../shared/contracts.ts";
import type { PortalApiClient } from "../../src/api/portal-api-client.ts";
import { createApp } from "../../worker/app.ts";
import { connectRealApiClient } from "./helpers/real-api-client.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const LAST_MIGRATION_BEFORE_HISTORY = "0005_protect_audit_logs.sql";
const OSM_ID = "osm-01";
const WRITER = "officer.song@moph.go.th";
const EDITOR = "officer2.song@moph.go.th";
const THIRD_OPERATOR = "officer3.song@moph.go.th";
const WRITTEN_AT = "2026-12-25T03:00:00.000Z";
const EDITED_AT = "2026-12-26T03:00:00.000Z";
const EDITED_AGAIN_AT = "2026-12-27T03:00:00.000Z";

describe("Seam 1 — Tracking Note history", () => {
  let d1: LocalD1Harness;

  afterEach(async () => {
    vi.unstubAllGlobals();
    await d1.dispose();
  });

  async function openDatabase(stopAfter?: string): Promise<void> {
    d1 = await createLocalD1Harness(stopAfter ? { stopAfter } : {});
    await d1.db.prepare("INSERT INTO osm_profiles (osm_id) VALUES (?)").bind(OSM_ID).run();
  }

  function signIn(operator: string, atUtc: string): PortalApiClient {
    return connectRealApiClient(createApp({ now: () => Date.parse(atUtc) }), {
      DB: d1.db,
      APP_ENV: "local",
      LOCAL_DEV_AUTH_ENABLED: "true",
      LOCAL_DEV_OPERATOR_EMAIL: operator,
    });
  }

  async function writeNote(): Promise<TrackingNoteItem> {
    const { note } = await signIn(WRITER, WRITTEN_AT).createTrackingNote(OSM_ID, {
      followUpStatus: "NOTIFIED_FACILITY",
      noteText: "แจ้ง รพ.สต. แล้ว",
    });
    return note;
  }

  async function editNote(
    noteId: number,
    operator: string,
    atUtc: string,
    request: UpdateTrackingNoteRequest,
  ): Promise<TrackingNoteItem> {
    return (await signIn(operator, atUtc).updateTrackingNote(OSM_ID, noteId, request)).note;
  }

  async function readProfileNotes(): Promise<TrackingNoteItem[]> {
    return (await signIn(WRITER, EDITED_AGAIN_AT).getVolunteerDetail(OSM_ID)).trackingNotes;
  }

  async function readVersions(): Promise<unknown[]> {
    const { results } = await d1.db
      .prepare(
        `SELECT note_id, osm_id, follow_up_status, note_text, author_email, saved_at_utc
         FROM tracking_note_versions ORDER BY id`,
      )
      .all();
    return results;
  }

  async function countAuditedNoteChanges(): Promise<number | null> {
    return d1.db
      .prepare("SELECT COUNT(*) AS total FROM audit_logs WHERE action_type = 'NOTE_UPSERT'")
      .first<number>("total");
  }

  function writtenVersion(noteId: number) {
    return {
      note_id: noteId,
      osm_id: OSM_ID,
      follow_up_status: "NOTIFIED_FACILITY",
      note_text: "แจ้ง รพ.สต. แล้ว",
      author_email: WRITER,
      saved_at_utc: WRITTEN_AT,
    };
  }

  it("keeps the text, status, author and time of every version, and names the writer and the last editor", async () => {
    await openDatabase();
    const written = await writeNote();
    expect(written).toMatchObject({ authorEmail: WRITER, originalAuthorEmail: WRITER });
    expect(await readVersions()).toEqual([]);

    const edited = await editNote(written.id, EDITOR, EDITED_AT, {
      followUpStatus: "FACILITY_FIXING",
      noteText: "รพ.สต. กำลังแก้ไข",
    });
    expect(edited).toEqual({
      id: written.id,
      osmId: OSM_ID,
      followUpStatus: "FACILITY_FIXING",
      noteText: "รพ.สต. กำลังแก้ไข",
      authorEmail: EDITOR,
      originalAuthorEmail: WRITER,
      createdAtUtc: WRITTEN_AT,
      updatedAtUtc: EDITED_AT,
    });

    const editedAgain = await editNote(written.id, THIRD_OPERATOR, EDITED_AGAIN_AT, {
      followUpStatus: "AWAITING_SYNC_VERIFY",
    });
    expect(editedAgain).toMatchObject({
      noteText: "รพ.สต. กำลังแก้ไข",
      authorEmail: THIRD_OPERATOR,
      originalAuthorEmail: WRITER,
    });

    expect(await readProfileNotes()).toEqual([editedAgain]);
    expect(await readVersions()).toEqual([
      writtenVersion(written.id),
      {
        note_id: written.id,
        osm_id: OSM_ID,
        follow_up_status: "FACILITY_FIXING",
        note_text: "รพ.สต. กำลังแก้ไข",
        author_email: EDITOR,
        saved_at_utc: EDITED_AT,
      },
    ]);
  });

  it.each([
    ["the earlier version", "tracking_note_versions"],
    ["the audit row", "audit_logs"],
  ])("saves nothing when %s cannot be saved", async (_label, table) => {
    await openDatabase();
    const written = await writeNote();
    await d1.db
      .prepare(
        `CREATE TRIGGER synthetic_failure BEFORE INSERT ON ${table}
         BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END`,
      )
      .run();

    await expect(
      editNote(written.id, EDITOR, EDITED_AT, { noteText: "ข้อความใหม่" }),
    ).rejects.toMatchObject({ status: 500 });

    await d1.db.prepare("DROP TRIGGER synthetic_failure").run();
    expect(await readProfileNotes()).toEqual([written]);
    expect(await readVersions()).toEqual([]);
    expect(await countAuditedNoteChanges()).toBe(1);
  });

  describe("with notes from before the migration", () => {
    const UNEDITED_NOTE_ID = 4;
    const EDITED_NOTE_ID = 7;

    async function readStoredNotes(): Promise<unknown[]> {
      const { results } = await d1.db
        .prepare(
          `SELECT id, osm_id, follow_up_status, note_text, author_email, created_at_utc, updated_at_utc
           FROM tracking_notes ORDER BY id`,
        )
        .all();
      return results;
    }

    async function insertAsPreviousWorker(
      id: number,
      author: string,
      updatedAtUtc: string,
    ): Promise<void> {
      await d1.db
        .prepare(
          `INSERT INTO tracking_notes (
             id, osm_id, follow_up_status, note_text, author_email, created_at_utc, updated_at_utc
           ) VALUES (?, ?, 'NOTIFIED_FACILITY', 'แจ้ง รพ.สต. แล้ว', ?, ?, ?)`,
        )
        .bind(id, OSM_ID, author, WRITTEN_AT, updatedAtUtc)
        .run();
    }

    async function migrateExistingNotes(): Promise<void> {
      await openDatabase(LAST_MIGRATION_BEFORE_HISTORY);
      await insertAsPreviousWorker(UNEDITED_NOTE_ID, WRITER, WRITTEN_AT);
      await insertAsPreviousWorker(EDITED_NOTE_ID, EDITOR, EDITED_AT);
      const before = await readStoredNotes();
      expect(before).toHaveLength(2);

      await d1.applyRemainingMigrations();

      expect(await readStoredNotes()).toEqual(before);
    }

    it("keeps them, and does not present the last editor of an edited note as its writer", async () => {
      await migrateExistingNotes();

      expect(await readProfileNotes()).toMatchObject([
        { id: EDITED_NOTE_ID, authorEmail: EDITOR, originalAuthorEmail: null },
        { id: UNEDITED_NOTE_ID, authorEmail: WRITER, originalAuthorEmail: WRITER },
      ]);
      expect(await readVersions()).toEqual([]);
    });

    it("keeps their stored version when they are edited, and still does not name an unknown writer", async () => {
      await migrateExistingNotes();

      const newText = { noteText: "ข้อความใหม่" };
      const unedited = await editNote(UNEDITED_NOTE_ID, THIRD_OPERATOR, EDITED_AGAIN_AT, newText);
      const edited = await editNote(EDITED_NOTE_ID, THIRD_OPERATOR, EDITED_AGAIN_AT, newText);

      expect(unedited.originalAuthorEmail).toBe(WRITER);
      expect(edited.originalAuthorEmail).toBeNull();
      expect(await readVersions()).toEqual([
        writtenVersion(UNEDITED_NOTE_ID),
        { ...writtenVersion(EDITED_NOTE_ID), author_email: EDITOR, saved_at_utc: EDITED_AT },
      ]);
    });

    it("keeps the writer and the earlier version when the previous Worker version writes and edits", async () => {
      await openDatabase();
      await insertAsPreviousWorker(UNEDITED_NOTE_ID, WRITER, WRITTEN_AT);

      // Copied from that version on purpose: a rollback runs this, whatever the current code does.
      await d1.db
        .prepare(
          `UPDATE tracking_notes
           SET follow_up_status = ?, note_text = ?, author_email = ?, updated_at_utc = ?
           WHERE id = ? AND osm_id = ?`,
        )
        .bind("FACILITY_FIXING", "ข้อความใหม่", EDITOR, EDITED_AT, UNEDITED_NOTE_ID, OSM_ID)
        .run();

      expect(await readProfileNotes()).toMatchObject([
        { noteText: "ข้อความใหม่", authorEmail: EDITOR, originalAuthorEmail: WRITER },
      ]);
      expect(await readVersions()).toEqual([writtenVersion(UNEDITED_NOTE_ID)]);
    });
  });

  it.each([
    ["an update", "UPDATE tracking_note_versions SET note_text = 'x'"],
    ["a deletion", "DELETE FROM tracking_note_versions"],
    [
      "an insert that replaces a version",
      `INSERT OR REPLACE INTO tracking_note_versions
         (id, note_id, osm_id, follow_up_status, note_text, author_email, saved_at_utc)
       SELECT id, note_id, osm_id, follow_up_status, 'x', author_email, saved_at_utc
       FROM tracking_note_versions`,
    ],
  ])("rejects %s of an earlier version", async (_label, sql) => {
    await openDatabase();
    const written = await writeNote();
    await editNote(written.id, EDITOR, EDITED_AT, { noteText: "ข้อความใหม่" });

    await expect(d1.db.prepare(sql).run()).rejects.toThrow(/tracking_note_versions is append-only/);

    expect(await readVersions()).toEqual([writtenVersion(written.id)]);
  });
});
