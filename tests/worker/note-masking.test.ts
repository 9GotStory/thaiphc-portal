import ExcelJS from "exceljs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SafeHandoffExportResponse } from "../../shared/contracts.ts";
import type { PortalApiClient } from "../../src/api/portal-api-client.ts";
import { buildSafeHandoffWorkbookBlob } from "../../src/lib/excel-export.ts";
import { createApp } from "../../worker/app.ts";
import { connectRealApiClient } from "./helpers/real-api-client.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const OSM_ID = "osm-01";
const STORED_ACCOUNT = "0123456789";
const MASKED_ID = "1-5406-xxxxx-xx-x";

describe("Seam 1 — Masking numbers typed into a Tracking Note", () => {
  let d1: LocalD1Harness;
  let client: PortalApiClient;

  beforeEach(async () => {
    d1 = await createLocalD1Harness();
    client = connectRealApiClient(
      createApp({ now: () => Date.parse("2026-12-27T03:00:00.000Z") }),
      {
        DB: d1.db,
        APP_ENV: "local",
        LOCAL_DEV_AUTH_ENABLED: "true",
        LOCAL_DEV_OPERATOR_EMAIL: "officer.song@moph.go.th",
      },
    );
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await d1.dispose();
  });

  /** Written straight to the table, like a note from before masking existed. */
  async function storeNote(noteText: string, bankAccount: string | null = STORED_ACCOUNT) {
    await d1.db
      .prepare("INSERT INTO osm_profiles (osm_id, bank_account_number) VALUES (?, ?)")
      .bind(OSM_ID, bankAccount)
      .run();
    await d1.db
      .prepare(
        `INSERT INTO tracking_notes (
           osm_id, follow_up_status, note_text, author_email, created_at_utc, updated_at_utc
         ) VALUES (?, 'NOTIFIED_FACILITY', ?, 'officer.song@moph.go.th', ?, ?)`,
      )
      .bind(OSM_ID, noteText, "2026-12-01T03:00:00.000Z", "2026-12-01T03:00:00.000Z")
      .run();
  }

  async function exportSafe(): Promise<SafeHandoffExportResponse> {
    return (await client.exportVolunteers("safe")) as SafeHandoffExportResponse;
  }

  /** The note text in the volunteer list, after checking that Safe Handoff Export shows the same. */
  async function readMaskedNote(): Promise<string | undefined> {
    const list = await client.getVolunteers();
    const safe = await exportSafe();
    const listed = list.items[0]?.latestNote?.noteText;
    expect(safe.items[0]?.latestNote?.noteText).toBe(listed);
    return listed;
  }

  it.each([
    ["13 digits", "เลข 1540600001234 ครับ", `เลข ${MASKED_ID} ครับ`],
    ["13 digits touching letters", "ID1540600001234ครับ", `ID${MASKED_ID}ครับ`],
    ["Thai digits", "๑๕๔๐๖๐๐๐๐๑๒๓๔", MASKED_ID],
    ["Thai digits with dashes", "๑-๕๔๐๖-๐๐๐๐๑-๒๓-๔", MASKED_ID],
    ["dashes", "1-5406-00001-23-4", MASKED_ID],
    ["typographic dashes", "1–5406–00001‑23—4", MASKED_ID],
    ["spaces", "1 5406 00001 23 4", MASKED_ID],
    ["no-break and zero-width spaces", "1\u00a05406\u00a000001\u200b23\u200b4", MASKED_ID],
    ["dashes with spaces around them", "1 - 5406 - 00001 - 23 - 4", MASKED_ID],
    ["unusual groups", "154 0600001 234", MASKED_ID],
    ["a phone number beside it", "1540600001234 0812345678", `${MASKED_ID} 0812345678`],
    [
      "a phone number before it, with spaces in both",
      "081 234 5678 1 5406 00001 23 4",
      `081 234 5678 ${MASKED_ID}`,
    ],
    ["a short number before it", "หมู่ 3 1540600001234", `หมู่ 3 ${MASKED_ID}`],
    ["unusual groups after a short number", "หมู่ 5 154 0600001 234", "หมู่ xxx-x-xx123-4"],
    [
      "unusual groups after a phone number",
      "081 234 5678 154 0600001 234",
      "081 234 5678 1-5406-xxxxx-xx-x",
    ],
    [
      "a valid check digit, although its end looks like a phone number",
      "เลข 5 154 0600001231",
      `เลข 5 ${MASKED_ID}`,
    ],
    ["two of them", "1540600001234 1-5406-00001-23-4", `${MASKED_ID} ${MASKED_ID}`],
  ])("masks a citizen ID written with %s", async (_label, noteText, expected) => {
    await storeNote(noteText);
    expect(await readMaskedNote()).toBe(expected);
  });

  it.each([
    ["as stored, although it looks like a phone number", STORED_ACCOUNT, "0123456789"],
    ["with dashes", STORED_ACCOUNT, "012-3-45678-9"],
    ["with spaces", STORED_ACCOUNT, "012 3 45678 9"],
    ["in Thai digits", STORED_ACCOUNT, "๐๑๒๓๔๕๖๗๘๙"],
    ["when the stored value has dashes", "012-3-45678-9", "0123456789"],
    ["beside a phone number", STORED_ACCOUNT, "0123456789 0812345678"],
    ["when it is shorter than 10 digits", "3456789", "345-6789"],
  ])("masks the stored bank account %s", async (_label, bankAccount, typed) => {
    await storeNote(`บัญชี ${typed}`, bankAccount);
    expect(await readMaskedNote()).toBe(
      `บัญชี xxx-x-xx678-9${typed.includes(" 08") ? " 0812345678" : ""}`,
    );
  });

  it.each([
    ["10 digits", "1234567890", "xxx-x-xx789-0"],
    ["10 digits with dashes", "123-4-56789-0", "xxx-x-xx789-0"],
    ["12 digits starting with 0", "020123456789", "xxx-x-xx678-9"],
    ["12 digits starting with 0, in groups", "020 123 456 789", "xxx-x-xx678-9"],
    ["12 digits that start like a spaced phone number", "08 1234 5678 90", "xxx-x-xx789-0"],
    ["15 digits", "123456789012345", "xxx-x-xx234-5"],
    ["a phone number beside it", "081-234-5678 123-4-56789-0", "081-234-5678 xxx-x-xx789-0"],
  ])("masks another number of %s", async (_label, noteText, expected) => {
    await storeNote(noteText);
    expect(await readMaskedNote()).toBe(expected);
  });

  it.each([
    ["a mobile number", "โทร 0812345678"],
    ["a mobile number with dashes", "โทร 081-234-5678"],
    ["a mobile number with spaces", "โทร 081 234 5678"],
    ["a mobile number in Thai digits", "โทร ๐๘๑-๒๓๔-๕๖๗๘"],
    ["a landline", "โทร 054-591234 หรือ 054591234"],
    ["two numbers side by side", "0812345678 0898765432"],
    ["two numbers with dashes", "081-234-5678 089-876-5432"],
    ["two numbers with spaces", "081 234 5678 089 876 5432"],
    ["two numbers joined by a dash", "0812345678-0898765432"],
    ["two landlines", "054-591234 054-123-456"],
    ["one number per line", "0812345678\n0898765432"],
    ["a number after a house or postal code", "หมู่ 5 0812345678 สอง 54120 081-234-5678"],
    ["a number beside others that make 13 digits", "บ้านเลขที่ 123 0812345678 100 บาท"],
    ["a landline beside an emergency number", "โทร 054-591234 1669"],
    ["two numbers in groups of 4, 3 and 3", "0812-345-678 0898-765-432"],
    ["two landlines with spaces", "054 591234 054 591235"],
    ["a number after a date", "27-12-2569 0812345678"],
    ["dates, times and short numbers", "นัด 27-12-2569 14:30 น. บ้านเลขที่ 123 หมู่ 4 จ.แพร่ 54120"],
    ["an ISO date and time", "2026-12-27 10:30"],
  ])("leaves %s readable", async (_label, noteText) => {
    await storeNote(noteText);
    expect(await readMaskedNote()).toBe(noteText);
  });

  it.each([
    ["phone numbers", `${"0812345678-".repeat(170)}1540600001234`],
    ["zeros", `${"0".repeat(1900)}-1`],
    ["single digits", "0 ".repeat(1000)],
    ["gaps", `1${" -".repeat(990)}1`],
  ])("reads the longest allowed note quickly when it is full of %s", async (_label, noteText) => {
    await storeNote(noteText);
    const startedAt = performance.now();
    await readMaskedNote();
    expect(performance.now() - startedAt).toBeLessThan(2000);
  });

  it("masks only the list and the Safe Handoff Export, and changes nothing that is stored", async () => {
    await storeNote("เดิม 1540600001234");
    const noteText = "บัตร 1-5406-00001-23-4 บัญชี ๐๑๒๓๔๕๖๗๘๙ และ 9876543210 โทร 0812345678";
    const profile = await client.getVolunteerDetail(OSM_ID);
    const saved = await client.updateTrackingNote(OSM_ID, profile.trackingNotes[0]!.id, {
      noteText,
    });
    expect(saved.note.noteText).toBe(noteText);

    const list = await client.getVolunteers();
    expect(list.items[0]?.latestNote?.noteText).toBe(
      `บัตร ${MASKED_ID} บัญชี xxx-x-xx678-9 และ xxx-x-xx321-0 โทร 0812345678`,
    );
    // Neither the typed numbers nor the stored account that they are compared with.
    for (const raw of ["00001-23-4", "๐๑๒๓๔๕๖๗๘๙", "9876543210", STORED_ACCOUNT, "1540600001234"]) {
      expect(JSON.stringify(list)).not.toContain(raw);
    }

    expect((await client.getVolunteerDetail(OSM_ID)).trackingNotes[0]?.noteText).toBe(noteText);
    const full = await client.exportVolunteers("full");
    expect(full.items[0]?.latestNote?.noteText).toBe(noteText);
    const stored = await d1.db
      .prepare(
        "SELECT note_text FROM tracking_note_versions UNION ALL SELECT note_text FROM tracking_notes",
      )
      .all<{ note_text: string }>();
    expect(stored.results.map((row) => row.note_text)).toEqual(["เดิม 1540600001234", noteText]);
  });

  it("writes no such number into a real Safe Handoff Export workbook", async () => {
    await storeNote("บัตร ๑๕๔๐๖๐๐๐๐๑๒๓๔ บัญชี 012-3-45678-9 และ 9876543210 โทร 081-234-5678");

    const blob = await buildSafeHandoffWorkbookBlob(await exportSafe());
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const cells: string[] = [];
    workbook.eachSheet((sheet) =>
      sheet.eachRow((row) => row.eachCell((cell) => cells.push(String(cell.value ?? "")))),
    );

    expect(cells).toContain(
      `บัตร ${MASKED_ID} บัญชี xxx-x-xx678-9 และ xxx-x-xx321-0 โทร 081-234-5678`,
    );
    expect(cells.join("\n")).not.toMatch(/๑๕๔๐๖|012-3-45678-9|0123456789|9876543210/);
  });
});
