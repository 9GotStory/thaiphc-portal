# Page Override: Quality Dashboard (`quality-dashboard`)

> Inherits all tokens, typography, and accessibility rules from [MASTER.md](../MASTER.md).

## Purpose
Give `District Operator` officers an immediate, scannable picture of Song district (`54 / 5406`) data quality right after login or after a `Manual Sync`, enabling 1-click drill-down into the Volunteer Audit Workspace filtered to any subdistrict, health service, or missing field.

## Layout Hierarchy (Top to Bottom)

### 1. Context Strip & Quick Actions
- Compact top bar inside the page:
  - Left: Page title (`ภาพรวมคุณภาพข้อมูล อสม. — อ.สอง (5406)`) + optional filter dropdowns (`ทุกตำบล` / select 1 of 8 subdistricts, `ทุกหน่วยบริการ`).
  - Right: Last `Manual Sync` timestamp pill (clicking navigates to Manual Sync Console) + primary CTA `ส่งออกรายงานแจ้งแก้ไข (รพ.สต.)`.

### 2. Critical drill-down and supporting KPIs

Place a full-width Critical action above the supporting grid. Display the number of affected volunteers, percentage and scope returned by the dashboard API. The action opens page 1 of the volunteer list with the confirmed subdistrict and health service filters, `CRITICAL` severity and `ACTIVE` presence. While the scope updates, show the previous confirmed result with a status message and disable its Critical action.

Display the remaining clickable KPIs in two columns on small screens and four on desktop. Each opens the volunteer list with the corresponding filter.
1. **อสม. ปกติทั้งหมด (`ACTIVE`):** Total synced active volunteers (`1,571`) + subtitle of last sync date.
2. **ข้อมูลสมบูรณ์ 100% (`CLEAN`):** Count + percentage (`bg-clean-bg` left accent bar, `CheckCircle2`).
3. **มีข้อสังเกตข้ามแท็บ (`WARNING` เท่านั้น):** Count and percentage (`bg-warning-bg`, `AlertTriangle`).
4. **ไม่พบในต้นทาง (`MISSING_IN_SOURCE`):** Count (`bg-missing-bg`, `UserMinus`), highlighted when greater than zero.

### 3. Main Analytical Split (`grid-cols-1 xl:grid-cols-12 gap-5`)
- **Left (`xl:col-span-7`) — Top Missing / Malformed Fields Ranking (`Horizontal Bar Chart`):**
  - Displays top `10–15` open `Quality Rule` defects sorted descending by affected volunteer count (per `ui-ux-pro-max` chart rule: horizontal bars for `≤ 15` categories, sorted descending).
  - Each row is a full-width keyboard-focusable button showing:
    - Severity pill (`CRITICAL` / `WARNING`) + Thai field label (e.g., `รหัสไปรษณีย์`, `เบอร์โทรศัพท์`, `สังกัดหน่วยบริการ`, `หมู่เลือด`)
    - Horizontal fill bar (`bg-critical-fg/80` for Critical, `bg-warning-fg/80` for Warning on `bg-muted` track)
    - Direct right-aligned tabular count + `% ของทั้งหมด` (never hover-only!)
  - Clicking any bar drills into Volunteer Audit Workspace pre-filtered by `ruleCode=<rule>`.
- **Right (`xl:col-span-5`) — Subdistrict Completion Breakdown (8 Subdistricts Table):**
  - Compact sortable table for all 8 Song subdistricts (`540601`–`540608`):
    - Columns: `ตำบล`, `ทั้งหมด`, `สมบูรณ์ (%)` (with inline 6px progress bar), `Critical`, `Warning`.
  - Clicking any subdistrict row drills into Volunteer Audit Workspace pre-filtered by `subdistrict=<code >`.

### 4. Health Service (รพ.สต. / รพท.) Breakdown Card (Full Width)
- Sortable dense table listing every health service in district `5406` plus an explicit top/pinned row **`ยังไม่ระบุหน่วยบริการ (Unassigned)`** whenever volunteers have missing `health_service_id` (so unassigned migration records are impossible to overlook!).
- Columns: `หน่วยบริการ`, `ตำบลหลัก`, `อสม. ทั้งหมด`, `สมบูรณ์ (%)`, `Critical`, `Warning`, `ปุ่มดูรายชื่อ / Export รพ.สต.`.

## Empty & First-Run State
- When D1 has `0` synced volunteers (before initial backfill), show a single calm onboarding card explaining that no `Volunteer Profile` data has been synced yet, with a single primary button `ไปหน้าซิงก์ข้อมูล (เริ่มต้นดึง 1,571 รายการ)`.
