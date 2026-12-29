# Page Override: Volunteer Audit Workspace (`volunteer-audit`)

> Active Design System: [DESIGN.md](../../DESIGN.md) | Domain Vocabulary: [GLOSSARY.md](../../GLOSSARY.md)

## Purpose
Enable `District Operator` officers to filter, inspect, annotate, and export any slice of the ~1,571 `Volunteer Profile` records while keeping sensitive identifiers masked by default and surfacing exact missing/malformed fields inline across all 6 sections.

## Layout Hierarchy

### 1. Search and filters

- Keep `ค้นหา อสม.`, `ตำบล`, `หน่วยบริการ`, and `ระดับปัญหา` visible. Search accepts part of a name, part of an อสม. code, or a complete citizen ID, with or without dashes. A citizen ID matches only when all 13 digits are given: partial digits and the masked form find nothing. The line `เลขบัตรประชาชนต้องพิมพ์ครบ 13 หลัก` stays visible under the search field. Search text over 100 characters shows an error that asks for shorter text. Wait 250 ms after typing before requesting results. The search field includes `ล้างคำค้นหา`.
- A complete citizen ID search is recorded with the operator and the volunteer found, or that none was found, and never the digits. It adds no step or message for the operator. The list does not repeat such a search by itself when the operator returns to the browser tab, reconnects, or reopens the workspace soon after, unless a Manual Sync or a saved Tracking Note changed the data.
- Put village, Quality Rule, source presence, allowance eligibility, and Tracking Note presence in the collapsed `ตัวกรองเพิ่มเติม` disclosure. Enable village selection when a subdistrict is selected and clear the village when the subdistrict changes.
- Show each active filter as a removable chip below the disclosure, including Quality Rule and source presence sent from the dashboard. `ล้างตัวกรอง` clears the entire scope, including the search. Keep search and filters in memory during portal navigation.
- Leave Retired volunteers out unless the source presence filter is `พ้นสภาพ`; its default option reads `ทั้งหมด (ไม่รวมพ้นสภาพ)`. A search follows the same rule. With the `พ้นสภาพ` filter the count shows only the number found, because the district total does not include Retired volunteers.
- Start on page 1 when search or filters change. Show a live result count after loading and announce when results are updating. Distinguish an empty district, no matches, and an API error with retry.
- Put `ส่งออก Excel` next to the count. It opens the Dual-Mode Export Modal with the list's active scope.

### 2. Responsive volunteer results

- Paginate on the server with 25, 50, or 100 rows per page. Keep page controls usable with keyboard and touch.
- On desktop at 1024 CSS px (`lg`) and above, show eight comparison columns (with horizontal scroll support and sticky name/action columns when viewport width is between 1024px and 1280px).
  1. `ชื่อ-นามสกุล / รหัส อสม.` with a `MISSING_IN_SOURCE` badge labeled `ไม่พบในต้นทาง`, or a neutral `RETIRED · พ้นสภาพ` badge, when applicable
  2. `เลขบัตรประชาชน` (**Always masked** `1-5406-xxxxx-xx-x` in `font-mono` with a lock icon)
  3. `พื้นที่` (`ต.xxx หมู่ x`)
  4. `หน่วยบริการ` (Resolved Thai health service name, or crimson `ยังไม่ระบุ` badge if missing; muted `ไม่ระบุ` with `NOT_CHECKED`)
  5. `ระดับปัญหา` (`CRITICAL` / `WARNING` / `CLEAN` pill with count, or `NOT_CHECKED` for a Retired volunteer, whose defect column says `ไม่ตรวจ`)
  6. `รายการข้อมูลไม่สมบูรณ์` (`flex flex-wrap gap-1` showing up to 3 Thai field chips + `+N อื่นๆ` badge)
  7. `บันทึกติดตาม` (Latest `Tracking Note` status pill using the 4 color-coded status triads from `DESIGN.md`, or muted `—`) with its text. The Worker masks citizen IDs and bank accounts in the text (see Section 5).
  8. `จัดการ` with an `เปิดโปรไฟล์` button opening the Volunteer Profile drawer
- Below 1024 CSS px (`< lg`), show the name, อสม. code, masked citizen ID with a lock icon, and Missing in Source or Retired badge together. Keep severity and the `เปิดโปรไฟล์` action visible alongside them. Status badges show an icon, monospace code, and Thai label. The compact list fits the viewport without horizontal scrolling. The profile button has a 44 px minimum height.

### 3. Six-Section `Volunteer Profile`
- Use a full-screen dialog below 768 CSS px and a drawer aligned to the right, up to 768 CSS px wide, on wider screens. Focus the close button when the dialog opens, keep Tab and Shift+Tab inside, and allow Escape, the close button, or browser Back to close it. The list stays in place while the profile body scrolls.
- Keep the search, filters, page, and scroll position when returning to the list, then focus the original profile button. If its row has disappeared, focus the row at that position or the nearest available row. If the page disappeared, use the final row of the last available page. If there are no matches, focus the results region. Browser Forward reopens the last visited profile, requested again and in its masked state.
- Opening a profile records a `Profile View` with no extra step or message for the operator. Every opening requests the profile again. If the view cannot be recorded on opening, show the load error with `ลองใหม่` and no profile data. If a later refresh of an open profile fails, show the update error and keep the loaded profile, so that a Tracking Note draft is not lost.
- **Sticky Drawer Header:**
  - Volunteer full name, `osm_code` (with a copy button for this non-PII reference code only), `subdistrict` / `village`, overall severity badge, `Alt+←`/`Alt+→` sequential stepping controls, and `MISSING_IN_SOURCE` or `RETIRED` banner if applicable.
  - A Retired volunteer shows `NOT_CHECKED · ไม่ตรวจคุณภาพ` in muted slate instead of a severity, in the list, the drawer and both exports, and no Quality Defects, corrected ones included. The severity and Quality Rule filters leave Retired volunteers out.
  - For a Retired volunteer, a `สาเหตุที่พ้นสภาพ` section shows the Retirement Reason, or `ThaiPHC ไม่ได้ระบุ`. Recording one is optional: nothing in the portal marks or counts a missing reason. `Escape` closes the open reason form first, and then the drawer.
  - A Basic Record has its own muted note above the Retired one: only basic data is kept, and an empty field is not missing data. It shows no allowance and bank strip. Its allowance status is empty, not `ไม่รับ`, and the allowance filters leave it out. After a return it stays `NOT_CHECKED`, as `MISSING_IN_SOURCE`, until the full profile is stored.
  - Villages and health services that only Retired volunteers have are filter options only while the Retired filter is on.
  - Mask citizen IDs and bank account numbers by default. `แสดงข้อมูลเต็ม` opens an inline `#pii-reveal-scope-confirm` bar (dismissible first on `Escape`) before calling `POST /api/volunteers/:osmId/reveal` (`cache: "no-store"`) through the existing Audit Log flow. Never provide one-click clipboard copy on revealed PII. Keep the response in the open dialog's memory; `ซ่อนข้อมูล`, closing the profile, and switching volunteers immediately restore masking.
  - Each operator may make 60 reveals per hour. After that, the alert above the profile reads `ใช้ครบจำนวนที่กำหนดแล้ว ลองใหม่ได้เวลา 14:30 น.` with the Thai time at which the next attempt succeeds, rounded up to the minute. When that is after midnight in Thailand, it reads `ใช้ครบจำนวนที่กำหนดแล้ว ลองใหม่ได้พรุ่งนี้เวลา 10:00 น.` The data stays masked and the rest of the profile stays usable.
- **Open Quality Defects appear before the six sections.**
  - Show every open `CRITICAL` and `WARNING` Quality Defect as a button with its Thai label and reason. Activating it selects the relevant tab, scrolls to the affected field or the section that explains the Quality Rule, and visibly focuses that destination. Family, training, and volunteer-status consistency rules lead to the supporting section.
  - Collapsible accordion for `รายการที่แก้ไขแล้ว (Resolved)` showing `resolved_at_utc`.
- **6 Section Tabs (Exact parity with ThaiPHC `/Healths` modal):**
  1. `1. ข้อมูลทั่วไปและครอบครัว` (`1.1 ข้อมูล อสม.` + `1.2 คู่สมรส` + `1.3 บุตร`)
  2. `2. ตำแหน่งทางการ`
  3. `3. ความชำนาญพิเศษ`
  4. `4. ตำแหน่งชมรม`
  5. `5. การอบรมและ e-Learning`
  6. `6. สิทธิ์ค่าป่วยการและประวัติระบบ`
  - Tab enters the selected section tab. Use the Left and Right arrow keys or Home and End to change tabs. Highlight active Quality Defects next to their field or section with the Critical or Warning colors and reason text.
  - All lookup UUIDs/codes render as resolved Thai labels (with raw code tooltip/subtitle where helpful).
- **Internal `Tracking Note` section follows the profile sections.**
  - Quick follow-up status selector (`ยังไม่ติดตาม`, `แจ้ง รพ.สต. แล้ว`, `รพ.สต. กำลังแก้ไข`, `รอซิงก์ยืนยัน`) + textarea + `บันทึกโน้ต` button.
  - Saving a note that may contain a citizen ID or bank account opens a warning under the text box, for new and edited notes: `โน้ตนี้อาจมีเลขบัตรประชาชนหรือเลขบัญชีธนาคาร`, followed by where the number is masked and where it is shown in full. It uses the Warning colors and does not block. `บันทึกต่อ` replaces the save button and saves the text as typed. `กลับไปแก้` takes the focus when the warning opens, and returns it to the text box. Escape closes the warning before it closes the profile. Changing the text closes the warning too. The typed text is kept in every case.
  - The browser holds only the masked bank account, so a number of 6 digits or more that ends with the same four digits as the stored account also opens the warning.
  - Displays chronological note history, explicitly labeled *"บันทึกภายใน สสอ. — ไม่ส่งกลับไปยัง ThaiPHC"*.
  - A note that was never edited shows its author's email and timestamp. An edited note shows `เขียนโดย ก · แก้ไขล่าสุดโดย ข · 27 ธ.ค. 2569` instead, with emails for ก and ข and the Thai date of the last edit, also when both are the same person.
  - If the original author is not known, because the note was edited before earlier versions were kept, show only `แก้ไขล่าสุดโดย ข · 27 ธ.ค. 2569`. Never present the last editor as the original author.
  - Earlier text is not shown on screen. A Cloudflare account administrator reads it with the query in Section 7 of the deployment runbook.

### 4. Dual-Mode Excel Export Modal
- Shows the current filter scope and matching count in people (`142 คน — ต.บ้านกลาง, เฉพาะ CRITICAL`). The count covers every matching page. Confirmation stays disabled until the count for the current scope is ready, including during the search debounce.
- Offers two selectable modes:
  1. **`Safe Handoff Export` (แนะนำสำหรับส่งต่อ รพ.สต.)** — Teal border (`--primary-soft`), `ShieldCheck` icon. Lists exact included columns (ชื่อ-สกุล, เลขบัตรแบบ Mask, พื้นที่, หน่วยบริการ, สรุปฟิลด์ที่ขาด, โน้ตติดตามล่าสุด) and explicitly states *"ไม่รวมเลขบัตรเต็ม เลขบัญชีธนาคาร คู่สมรส และบุตร"*.
  2. **`Full Audit Export` (เฉพาะใช้งานภายใน สสอ.)** — Crimson accent (`--critical-bg`), `ShieldAlert` icon. Offers choice of *Filtered Audit Sheet (Unmasked)* or *Full 6-Section Multi-Sheet Workbook (8 ชีต)* with an explicit PDPA acknowledgment checkbox and notice *"ระบบจะบันทึกประวัติการส่งออกลง Audit Log"* (`cache: "no-store"`).
- Shows file preparation, download errors, and the number of rows downloaded alongside the actions. On narrow screens the scope and mode cards scroll while the footer stays visible. Opening moves focus into the dialog and closing returns it to the export action.
- Each operator may make 10 `Full Audit Export` downloads in 24 hours. Either workbook counts as one. After that, the alert above the actions shows the same limit message as a reveal, and `Safe Handoff Export` keeps working.

### 5. Citizen IDs and bank accounts inside a Tracking Note

| Where note text appears | Treatment |
|---|---|
| Volunteer list | masked |
| `Safe Handoff Export` | masked |
| `Volunteer Profile` | full |
| `Full Audit Export` | full |

- The Worker masks the text on output, so notes written before this rule are masked too. The stored text and its earlier versions do not change.
- It masks 13-digit numbers, the bank account stored for that volunteer, and other numbers of 10 digits or more that do not look like a Thai phone number (9–10 digits starting with 0). Thai digits, and dashes or spaces between digits, make no difference. Dots or slashes between digits count only in the stored account, and in the usual groups of a citizen ID (`1.5406.00001.23.4`) or bank account (`123.4.56789.0`), because dates, times, and house and document numbers use them too. A line break ends a number.
- A 13-digit number becomes `1-5406-xxxxx-xx-x`, and any other becomes `xxx-x-xx123-4`, as elsewhere in the portal.
- Phone numbers and dates stay readable, also beside another number. Digits that are left beside each other, with only spaces or dashes between them, count as one number. A time with a two-digit hour (`14.30`), and a house number with one or two digits after the slash before a landline (`123/4 054 591234`), are kept apart from the numbers beside them. Other house numbers and times are not, so `123/456 054 591234` hides the landline.
- Digits such as `123 0812345678` can be a house number and a phone number, or a citizen ID in unusual groups. They are masked only when the last digit is a valid citizen ID check digit.
- A landline written with a space (`054 591234`) is masked when only a space separates it from another bare number, as in `หมู่ 4 054 591234`, because the digits can also be an account.
- **Known limitation:** a 10-digit account that starts with 0, and is not the volunteer's stored account, looks like a phone number and is not masked.
