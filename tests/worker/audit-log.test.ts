import { afterEach, describe, expect, it } from "vitest";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const LAST_MIGRATION_BEFORE_REBUILD = "0004_tracking_notes_and_audit_indexes.sql";
const OPERATOR = "officer.song@moph.go.th";
const AT = "2026-12-27T03:00:00.000Z";

const EXISTING_ROWS = [
  [1, "SYNC_START", "run-1", '{"syncMode":"INCREMENTAL"}', "2026-11-26T01:00:00.000Z"],
  [2, "SYNC_COMPLETE", "run-1", '{"succeededCount":20}', "2026-11-26T01:05:00.000Z"],
  [3, "PII_REVEAL", "osm-01", '{"hasCitizenId":true}', "2026-11-26T02:00:00.000Z"],
  [5, "EXPORT_SAFE", "volunteers:safe", '{"rowCount":12}', "2026-11-27T02:00:00.000Z"],
  [6, "EXPORT_FULL", "volunteers:full", '{"rowCount":3}', "2026-11-27T02:00:00.000Z"],
  [9, "NOTE_UPSERT", "osm-02", '{"operation":"CREATE"}', "2026-11-28T02:00:00.000Z"],
  [12, "GATE0_PROBE", null, "{}", "2026-11-25T02:00:00.000Z"],
].map(([id, action_type, target_id, metadata_json, created_at_utc]) => ({
  id,
  actor_email: OPERATOR,
  action_type,
  target_id,
  metadata_json,
  created_at_utc,
}));

describe("Seam 1 — audit log protection (ADR-0005)", () => {
  let d1: LocalD1Harness;

  afterEach(async () => {
    await d1.dispose();
  });

  async function openDatabaseWithExistingRows(): Promise<void> {
    d1 = await createLocalD1Harness({ stopAfter: LAST_MIGRATION_BEFORE_REBUILD });
    const insert = d1.db.prepare(
      `INSERT INTO audit_logs (id, actor_email, action_type, target_id, metadata_json, created_at_utc)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    await d1.db.batch(EXISTING_ROWS.map((row) => insert.bind(...Object.values(row))));
  }

  async function readRows(): Promise<unknown[]> {
    return (await d1.db.prepare("SELECT * FROM audit_logs ORDER BY id").all()).results;
  }

  async function readIndexes(): Promise<unknown[]> {
    const { results } = await d1.db
      .prepare(
        `SELECT name, sql FROM sqlite_master
         WHERE type = 'index' AND tbl_name = 'audit_logs' ORDER BY name`,
      )
      .all();
    return results;
  }

  async function insertRow(actionType: string): Promise<number> {
    const result = await d1.db
      .prepare(
        `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
         VALUES (?, ?, 'osm-01', '{}', ?)`,
      )
      .bind(OPERATOR, actionType, AT)
      .run();
    return result.meta.last_row_id;
  }

  it("keeps every existing row, identifier and index, and accepts a new kind of event", async () => {
    await openDatabaseWithExistingRows();
    const indexesBefore = await readIndexes();
    expect(indexesBefore).toHaveLength(2);
    await expect(insertRow("SYNTHETIC_NEW_EVENT")).rejects.toThrow(/CHECK/);

    await d1.applyRemainingMigrations();

    expect(await readRows()).toEqual(EXISTING_ROWS);
    expect(await readIndexes()).toEqual(indexesBefore);
    expect(await insertRow("SYNTHETIC_NEW_EVENT")).toBe(13);
  });

  it("does not hand out the identifier of a row that was deleted before the rebuild", async () => {
    await openDatabaseWithExistingRows();
    const deletedId = await insertRow("PII_REVEAL");
    await d1.db.prepare("DELETE FROM audit_logs WHERE id = ?").bind(deletedId).run();

    await d1.applyRemainingMigrations();

    expect(await insertRow("PII_REVEAL")).toBe(deletedId + 1);
  });

  it("keeps the identifier counter when every row was deleted before the rebuild", async () => {
    await openDatabaseWithExistingRows();
    await d1.db.prepare("DELETE FROM audit_logs").run();

    await d1.applyRemainingMigrations();

    expect(await insertRow("PII_REVEAL")).toBe(13);
  });

  it.each([
    ["an update", "UPDATE audit_logs SET actor_email = 'other@moph.go.th' WHERE id = 3"],
    ["an update of every row", "UPDATE audit_logs SET metadata_json = '{}'"],
    ["a deletion", "DELETE FROM audit_logs WHERE id = 3"],
    ["a deletion of every row", "DELETE FROM audit_logs"],
    [
      "an insert that replaces a row",
      `INSERT OR REPLACE INTO audit_logs (id, actor_email, action_type, created_at_utc)
       VALUES (3, 'other@moph.go.th', 'PII_REVEAL', '${AT}')`,
    ],
    [
      "an insert that updates a row on conflict",
      `INSERT INTO audit_logs (id, actor_email, action_type, created_at_utc)
       VALUES (3, 'other@moph.go.th', 'PII_REVEAL', '${AT}')
       ON CONFLICT (id) DO UPDATE SET actor_email = excluded.actor_email`,
    ],
    ["an update that replaces another row", "UPDATE OR REPLACE audit_logs SET id = 3 WHERE id = 5"],
  ])("rejects %s and leaves the log as it was", async (_label, sql) => {
    await openDatabaseWithExistingRows();
    await d1.applyRemainingMigrations();

    await expect(d1.db.prepare(sql).run()).rejects.toThrow(/audit_logs is append-only/);

    expect(await readRows()).toEqual(EXISTING_ROWS);
  });

  it("refuses an identifier that would stop later rows from being written", async () => {
    await openDatabaseWithExistingRows();
    await d1.applyRemainingMigrations();

    // SQLite shows a BEFORE INSERT trigger the id -1 when the row does not name one.
    await expect(
      d1.db
        .prepare(
          `INSERT INTO audit_logs (id, actor_email, action_type, created_at_utc)
           VALUES (-1, ?, 'PII_REVEAL', ?)`,
        )
        .bind(OPERATOR, AT)
        .run(),
    ).rejects.toThrow(/CHECK/);

    expect(await insertRow("PII_REVEAL")).toBe(13);
  });

  it("accepts the statements of the Worker version deployed before the rebuild", async () => {
    await openDatabaseWithExistingRows();
    await d1.applyRemainingMigrations();
    await d1.db.batch([
      d1.db.prepare("INSERT INTO osm_profiles (osm_id) VALUES ('osm-01')"),
      d1.db
        .prepare(
          `INSERT INTO sync_runs (run_id, sync_mode, status, started_by_email, started_at_utc, heartbeat_at_utc)
           VALUES ('run-2', 'INCREMENTAL', 'COMPLETED', ?, ?, ?)`,
        )
        .bind(OPERATOR, AT, AT),
    ]);

    // Copied from that version on purpose: a rollback runs these, whatever the current code does.
    await d1.db.batch([
      d1.db
        .prepare(
          `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
       VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(OPERATOR, "PII_REVEAL", "osm-01", "{}", AT),
      d1.db
        .prepare(
          `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
         SELECT ?, 'SYNC_COMPLETE', ?, json_object('syncMode', r.sync_mode), ?
         FROM sync_runs r WHERE r.run_id = ? AND r.status = 'COMPLETED'`,
        )
        .bind(OPERATOR, "run-2", AT, "run-2"),
      d1.db
        .prepare(
          `INSERT INTO tracking_notes (
           id, osm_id, follow_up_status, note_text, author_email, created_at_utc, updated_at_utc
         ) VALUES (77, 'osm-01', 'NOTIFIED_FACILITY', 'แจ้งแล้ว', ?, ?, ?)`,
        )
        .bind(OPERATOR, AT, AT),
      d1.db
        .prepare(
          `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
         VALUES (?, 'NOTE_UPSERT', ?, json_object('operation', 'CREATE', 'noteId', last_insert_rowid()), ?)`,
        )
        .bind(OPERATOR, "osm-01", AT),
    ]);

    const added = (await readRows()).slice(EXISTING_ROWS.length);
    expect(added).toMatchObject([
      { id: 13, action_type: "PII_REVEAL", target_id: "osm-01" },
      { id: 14, action_type: "SYNC_COMPLETE", metadata_json: '{"syncMode":"INCREMENTAL"}' },
      { id: 15, action_type: "NOTE_UPSERT", metadata_json: '{"operation":"CREATE","noteId":77}' },
    ]);
  });
});
