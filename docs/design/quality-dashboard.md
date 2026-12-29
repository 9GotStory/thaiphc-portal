# Page Override: Quality Dashboard (`quality-dashboard`)

> Active Design System: [DESIGN.md](../../DESIGN.md) | Domain Vocabulary: [GLOSSARY.md](../../GLOSSARY.md)

## Purpose
Give `District Operator` officers an immediate, scannable picture of Song district (`54 / 5406`) data quality right after login or after a `Manual Sync`, enabling 1-click drill-down into the Volunteer Audit Workspace filtered to any subdistrict, health service, or missing field.

## Layout Hierarchy (Top to Bottom)

### 1. Context Strip & Quick Actions
- Compact top bar inside the page:
  - Left: Page title (`ภาพรวมคุณภาพข้อมูล อสม. — อ.สอง (5406)`) + optional filter dropdowns (`ทุกตำบล` / select 1 of 8 subdistricts, `ทุกหน่วยบริการ`).
  - Right: `ส่งออก Excel (รพ.สต. / สสอ.)` action.

### 2. Critical drill-down and supporting KPIs

Place a full-width Critical action first in the visual and reading order of the results. Display the affected volunteer count, percentage, and confirmed scope. The action opens page 1 of the volunteer list with `CRITICAL` severity and `ACTIVE` presence. While the scope updates, retain the previous confirmed results, announce `กำลังอัปเดตจำนวนและขอบเขตแดชบอร์ด`, and disable all actions that open the volunteer list from those results.

Display the remaining clickable KPIs in two columns on small screens and four on desktop. All actions preserve the confirmed subdistrict and health service and open page 1 with the corresponding filters.

| KPI | Display and list filter |
| --- | --- |
| `ACTIVE` | Count of synchronized volunteers in the active ThaiPHC population. Filter by `ACTIVE` presence. |
| `CLEAN` | Count and percentage with `CheckCircle2`. Filter by `CLEAN` severity and `ACTIVE` presence. |
| `WARNING` | Count and percentage of active volunteers with Warning only, with `AlertTriangle` and text describing cross-section or training observations. Filter by `WARNING` severity and `ACTIVE` presence. |
| `MISSING_IN_SOURCE` | Count with `UserMinus` and text saying that retired volunteers are not included. Filter by `MISSING_IN_SOURCE` presence. |

### 3. Latest completed Manual Sync

Place `รอบซิงก์ที่จบล่าสุด` inline inside the Context Strip (above the KPI grid) so data freshness is immediately visible beside the scope selectors. Show it with a Bangkok finish time and Sync Mode when the dashboard API supplies `COMPLETED` and a finish time. The action opens Manual Sync for the reported run. Include `รอบที่จบอาจมีรายการล้มเหลวหรือซิงก์เฉพาะตำบล`. When no eligible run is reported, show `ยังไม่มีรอบซิงก์ที่จบ` and an action to open Manual Sync.

### 4. Main Analytical Split (`grid-cols-1 xl:grid-cols-12 gap-5`)
- **Left (`xl:col-span-7`) — Top Missing / Malformed Fields Ranking (`Horizontal Bar Chart`):**
  - Displays top `10–15` open `Quality Rule` defects as horizontal bars (`≤ 15` categories), sorted descending by affected volunteer count.
  - Each row is a full-width keyboard-focusable button showing:
    - Severity pill (`CRITICAL` / `WARNING`) + Thai field label (e.g., `รหัสไปรษณีย์`, `เบอร์โทรศัพท์`, `สังกัดหน่วยบริการ`, `หมู่เลือด`)
    - Horizontal fill bar (`bg-critical-fg/80` for Critical, `bg-warning-fg/80` for Warning on `bg-muted` track)
    - Direct right-aligned tabular count + `% ของทั้งหมด` (never hover-only!)
  - Each bar opens page 1 with the selected Quality Rule and `ACTIVE` presence within the confirmed dashboard scope.
- **Right (`xl:col-span-5`) — Subdistrict Completion Breakdown (8 Subdistricts Table):**
  - Compact sortable table for all 8 Song subdistricts (`540601`–`540608`):
    - Columns: `ตำบล`, `ทั้งหมด`, `สมบูรณ์ (%)` (with inline 6px progress bar), `Critical`, `Warning`.
  - Each in-scope subdistrict opens page 1 with that subdistrict, the confirmed health service, and `ACTIVE` presence. Rows outside the selected subdistrict remain visible with disabled actions.

### 5. Health Service (รพ.สต. / รพท.) Breakdown Card (Full Width)
- Sortable dense table listing every health service in district `5406` plus an explicit top/pinned row **`ยังไม่ระบุหน่วยบริการ (Unassigned)`** whenever volunteers have missing `health_service_id` (so unassigned migration records are impossible to overlook!).
- Columns include `หน่วยบริการ`, `ตำบลหลัก`, `อสม. ทั้งหมด`, `สมบูรณ์ (%)`, `Critical`, `Warning`, and `รายชื่อ อสม.`.
- `ดูรายชื่อ` opens page 1 with the row health service, the confirmed subdistrict, and `ACTIVE` presence. The unassigned row uses the `UNASSIGNED` filter. A row whose code from the source is malformed shows `รหัสหน่วยบริการไม่ถูกต้อง` in place of the action, because the list accepts only well-formed codes.

## Shell & Empty, loading, and error states

- Top header displays the portal title, fixed Geographic Scope (`54 / 5406`), environment badge (`PRODUCTION` / `STAGING` / `LOCAL`), compact 3-tab navigation, `OperationalHelpDrawer` trigger, and Cloudflare Access `/cdn-cgi/access/logout` link.
- Keep URLs path-only (`/`): subdistrict and health service filters live in memory. Zero-defect counts (`0`) use muted `Administrative Slate` typography.
- If the district has no synchronized Volunteer Profiles, show an onboarding card with the latest completed status and the primary action `ไปหน้า Manual Sync เพื่อเริ่มซิงก์`.
- While the dashboard summary loads, announce loading. If the request fails, show the error alert with retry and Cloudflare Access re-authentication controls outside the live region.
