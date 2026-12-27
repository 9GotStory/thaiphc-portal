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
    ["dots", "1.5406.00001.23.4", MASKED_ID],
    ["slashes", "1/5406/00001/23/4", MASKED_ID],
    ["Thai digits with dots", "๑.๕๔๐๖.๐๐๐๐๑.๒๓.๔", MASKED_ID],
    ["dots with spaces after them", "1. 5406. 00001. 23. 4", MASKED_ID],
    ["mixed dashes, dots and slashes", "1-5406.00001/23-4", MASKED_ID],
    ["unusual groups after a slash", "12/154 0600001231", `12/${MASKED_ID}`],
    ["unusual groups before a slash", "1540600 001231/2", `${MASKED_ID}/2`],
    ["dots, after a list number", "ข้อ 1.1.5406.00001.23.4", `ข้อ 1.${MASKED_ID}`],
    [
      "slashes, joined to a phone number",
      "1/5406/00001/23/4/0812345678",
      `${MASKED_ID}/0812345678`,
    ],
    ["a dash to a phone number", "1540600001234-0812345678", `${MASKED_ID}-0812345678`],
    [
      "dots, beside a date and after a phone number and a slash",
      "27/12/2569 081-234-5678/1.5406.00001.23.4.",
      `27/12/2569 081-234-5678/${MASKED_ID}.`,
    ],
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
    ["with dots", STORED_ACCOUNT, "012.3.45678.9"],
    ["with slashes, in unusual groups", STORED_ACCOUNT, "01234/56789"],
    ["when it is shorter than 10 digits, with a dot", "3456789", "345.6789"],
  ])("masks the stored bank account %s", async (_label, bankAccount, typed) => {
    await storeNote(`บัญชี ${typed}`, bankAccount);
    expect(await readMaskedNote()).toBe(
      `บัญชี xxx-x-xx678-9${typed.includes(" 08") ? " 0812345678" : ""}`,
    );
  });

  it.each([
    ["before a phone number", "0123456789-0812345678", "xxx-x-xx678-9-0812345678"],
    ["after a phone number", "0812345678-0123456789", "0812345678-xxx-x-xx678-9"],
    ["in groups", "081-234-5678-012-3-45678-9", "081-234-5678-xxx-x-xx678-9"],
    ["with slashes", "0812345678/012/3/45678/9", "0812345678/xxx-x-xx678-9"],
    ["with dots, after a list number", "2.012.3.45678.9", "2.xxx-x-xx678-9"],
  ])(
    "masks the stored bank account when it is joined to another number, %s",
    async (_label, typed, expected) => {
      await storeNote(typed);
      expect(await readMaskedNote()).toBe(expected);
    },
  );

  it.each([
    ["10 digits", "1234567890", "xxx-x-xx789-0"],
    ["10 digits with dashes", "123-4-56789-0", "xxx-x-xx789-0"],
    ["10 digits with dots, grouped like an account", "123.4.56789.0", "xxx-x-xx789-0"],
    ["12 digits starting with 0", "020123456789", "xxx-x-xx678-9"],
    ["12 digits starting with 0, in groups", "020 123 456 789", "xxx-x-xx678-9"],
    ["12 digits that start like a spaced phone number", "08 1234 5678 90", "xxx-x-xx789-0"],
    ["15 digits", "123456789012345", "xxx-x-xx234-5"],
    ["groups before a slash", "234 567 8901/0812345678", "xxx-x-xx890-1/0812345678"],
    [
      "12 digits in groups before a slash",
      "020 123 456 789/0812345678",
      "xxx-x-xx678-9/0812345678",
    ],
    ["12 digits with dashes after a list number", "3.449-030-856-831", "3.xxx-x-xx683-1"],
    ["groups before what is not a date", "23456 789 45/12/2569", "xxx-x-xx894-5/12/2569"],
    ["short groups between slashes", "1/12345 67890/2", "1/xxx-x-xx789-0/2"],
    ["groups after a slash", "0812345678/234 567 8901", "0812345678/xxx-x-xx890-1"],
    [
      "10 digits with dots, joined to a phone number",
      "234.5.67890.1-0812345678",
      "xxx-x-xx890-1-0812345678",
    ],
    [
      "10 digits before a phone number with dots",
      "2345678901 081.234.5678",
      "xxx-x-xx890-1 081.234.5678",
    ],
    ["10 digits before a date", "2345678901 27/12/2569", "xxx-x-xx890-1 27/12/2569"],
    ["10 digits after a date", "27/12/2569 2345678901", "27/12/2569 xxx-x-xx890-1"],
    ["10 digits with dots before a date", "234.5.67890.1 27/12/2569", "xxx-x-xx890-1 27/12/2569"],
    [
      "10 digits with dots before a phone number with dots",
      "234.5.67890.1 081.234.5678",
      "xxx-x-xx890-1 081.234.5678",
    ],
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
    ["a phone number with dots", "โทร 081.234.5678"],
    ["phone numbers joined by a slash", "0812345678/0898765432 หรือ 054-591234/101"],
    ["dates and times with slashes and dots", "27/12/2569 14.30 น. และ 27/12/69 08.30-16.30 น."],
    ["ranges of dates", "27-28/12/2569 หรือ 27/12/2569-5/1/2570"],
    ["house and document numbers", "บ้านเลขที่ 123/45 หนังสือ พร 0033.301/12345 ลว. 27/12/2569"],
    ["an amount of money", "ค้างจ่าย 12345678.50 บาท"],
    ["a landline with spaces after a date", "27/12/2569 054 591234"],
    ["a landline with spaces after a house number", "บ้านเลขที่ 123/4 054 591234"],
    ["a date joined to a phone number", "0812345678-27/12/2569 และ 27/12/2569-0812345678"],
    ["a house number, postal code and date", "123/4 54120 5 หรือ ครั้งที่ 1/2569 54120 27/1/2570"],
    ["a landline with spaces between both", "123/45 054 591 234 27/12/2569 14.30 น."],
    ["a landline with spaces before a time", "054 591234 14.30 น."],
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
