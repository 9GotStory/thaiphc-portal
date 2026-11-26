# Page Override: Volunteer Audit Workspace (`volunteer-audit`)

> Inherits all tokens, typography, and accessibility rules from [MASTER.md](../MASTER.md).

## Purpose
Enable `District Operator` officers to filter, inspect, annotate, and export any slice of the ~1,571 `Volunteer Profile` records while keeping sensitive identifiers masked by default and surfacing exact missing/malformed fields inline across all 6 sections.

## Layout Hierarchy

### 1. Sticky Filter & Action Bar (`bg-card border border-border rounded-lg p-3`)
- **Row 1 (Search + Primary Filters):**
  - Debounced search input (`ชื่อ-สกุล / เลขบัตร / รหัส อสม.`) with clear button
  - Selects: `ตำบล`, `หมู่ที่` (scoped to selected subdistrict), `หน่วยบริการ`, `ระดับปัญหา` (`ทั้งหมด`, `CRITICAL`, `WARNING`, `CLEAN`), `ฟิลด์ที่ขาด (Quality Rule)`
- **Row 2 (Secondary Toggles + Export CTA):**
  - Quick filter chips: `เฉพาะ MISSING_IN_SOURCE`, `เฉพาะมีบันทึกติดตาม`, `สถานะค่าป่วยการ` (`ได้รับสิทธิ์` / `รอรับ` / `ไม่รับ`)
  - Active filter summary count (`พบ 142 จาก 1,571 รายการ`) + `ล้างตัวกรอง` button
  - Right-aligned CTA: `ส่งออก Excel (142 รายการ)` → opens the **Dual-Mode Export Modal**

### 2. Dense Volunteer Audit Table (`overflow-x-auto bg-card border border-border rounded-lg`)
- Paginated server-side (`25` / `50` / `100` rows per page).
- **Columns (8 focused columns, zero horizontal bloat):**
  1. `ชื่อ-นามสกุล / รหัส อสม.` (Thai full name + `osm_code` monospace subtitle + `MISSING_IN_SOURCE` pill if applicable)
  2. `เลขบัตรประชาชน` (**Always masked** `1-5406-xxxxx-xx-x` in `font-mono` with subtle shield icon)
  3. `พื้นที่` (`ต.xxx หมู่ x`)
  4. `หน่วยบริการ` (Resolved Thai health service name, or crimson `ยังไม่ระบุ` badge if missing)
  5. `ระดับปัญหา` (`CRITICAL` / `WARNING` / `CLEAN` pill with count)
  6. `รายการข้อมูลไม่สมบูรณ์` (`flex flex-wrap gap-1` showing up to 3 Thai field chips + `+N อื่นๆ` badge)
  7. `บันทึกติดตาม` (Latest `Tracking Note` status pill or muted `—`)
  8. `จัดการ` (`ตรวจสอบ 6 แท็บ` button opening the Detail Drawer)
- Hover state: `hover:bg-muted/50 transition-colors duration-150 cursor-pointer`.

### 3. Six-Section `Volunteer Profile` Detail Drawer (Slide-Over, `max-w-3xl w-full`)
- Opens from right with translucent backdrop (`bg-slate-900/40`), `Escape` to close, focus trap, and focus restoration.
- **Sticky Drawer Header:**
  - Volunteer full name, `osm_code`, `subdistrict` / `village`, overall severity badge, and `MISSING_IN_SOURCE` banner if applicable.
  - **Audited PII Reveal Control:** Masked `citizen_id` + button `เปิดดูเลขบัตร/เลขบัญชีเต็ม (บันทึก Audit Log)` → calls `POST /api/volunteers/:osmId/reveal`, switches the drawer header and Tab 1/Tab 6 fields to unmasked text inside a subtle `--critical-bg` sensitivity pill for the current drawer session only (re-masks automatically when drawer closes).
- **Defect Summary Banner (Pinned below header when open defects > 0):**
  - Lists every open `CRITICAL` and `WARNING` `Quality Defect` with Thai field name + exact reason (e.g., `เบอร์โทรศัพท์: รูปแบบไม่ถูกต้อง (0000000000)`).
  - Collapsible accordion for `รายการที่แก้ไขแล้ว (Resolved)` showing `resolved_at_utc`.
- **6 Section Tabs (Exact parity with ThaiPHC `/Healths` modal):**
  1. `1. ข้อมูลทั่วไปและครอบครัว` (`1.1 ข้อมูล อสม.` + `1.2 คู่สมรส` + `1.3 บุตร`)
  2. `2. ตำแหน่งทางการ`
  3. `3. ความชำนาญพิเศษ`
  4. `4. ตำแหน่งชมรม`
  5. `5. การอบรมและ e-Learning`
  6. `6. สิทธิ์ค่าป่วยการและประวัติระบบ`
  - Every field with an active `Quality Defect` renders with an inline `--critical-bg` or `--warning-bg` highlight border + defect reason caption directly beneath the value.
  - All lookup UUIDs/codes render as resolved Thai labels (with raw code tooltip/subtitle where helpful).
- **Internal `Tracking Note` Section (Pinned at Drawer Footer / dedicated side tab):**
  - Quick follow-up status selector (`ยังไม่ติดตาม`, `แจ้ง รพ.สต. แล้ว`, `รพ.สต. กำลังแก้ไข`, `รอซิงก์ยืนยัน`) + textarea + `บันทึกโน้ต` button.
  - Displays chronological note history with `author_email` and timestamp, explicitly labeled *"บันทึกภายใน สสอ. — ไม่ส่งกลับไปยัง ThaiPHC"*.

### 4. Dual-Mode Excel Export Modal
- Displays active filter scope (`142 รายการ — ต.บ้านกลาง, เฉพาะ CRITICAL`) and two clearly separated selectable mode cards:
  1. **`Safe Handoff Export` (แนะนำสำหรับส่งต่อ รพ.สต.)** — Teal border (`--primary-soft`), `ShieldCheck` icon. Lists exact included columns (ชื่อ-สกุล, เลขบัตรแบบ Mask, พื้นที่, หน่วยบริการ, สรุปฟิลด์ที่ขาด, โน้ตติดตามล่าสุด) and explicitly states *"ไม่รวมเลขบัตรเต็ม เลขบัญชีธนาคาร คู่สมรส และบุตร"*.
  2. **`Full Audit Export` (เฉพาะใช้งานภายใน สสอ.)** — Crimson accent (`--critical-bg`), `ShieldAlert` icon. Offers choice of *Filtered Audit Sheet (Unmasked)* or *Full 6-Section Multi-Sheet Workbook (8 ชีต)* with explicit notice *"ระบบจะบันทึกประวัติการส่งออกลง Audit Log"*.
- Shows live client-side `.xlsx` generation progress and triggers browser download.
