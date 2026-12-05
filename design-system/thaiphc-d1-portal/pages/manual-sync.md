# Page Override: Manual Sync Console (`manual-sync`)

> Inherits all tokens, typography, and accessibility rules from [MASTER.md](../MASTER.md).

## Purpose
Provide `District Operator` officers with safe, transparent, 1-click control over two-phase chunked `Manual Sync` runs against ThaiPHC—making progress, lock status, pause/resume recovery, and per-volunteer failures unmistakable.

## Layout Hierarchy

### 1. Security & Read-Only Boundary Banner
- Compact calm info strip confirming:
  - Fixed scope: `จ.แพร่ (54) / อ.สอง (5406)`
  - Upstream mode: `Read-Only Mirror (ไม่แก้ไขข้อมูลต้นทางใน ThaiPHC)`
  - Credentials: `ยืนยันตัวตนฝั่ง Server ด้วย Cloudflare Secrets (ไม่ส่งรหัสผ่านมายังเบราว์เซอร์)`

### 2. Active Sync Lock / Live Progress Card (Visible whenever a run is `RUNNING` or `PAUSED`)
- **If another operator holds the active lock:** Amber/Orange banner (`PauseCircle`) showing `started_by_email`, `Sync Mode`, current progress, and `heartbeat_at_utc`—disabling new Plan creation until complete or stale (`> 15 นาที`).
- **Active Run Progress Panel:**
  - Mode badge (`INCREMENTAL` / `SUBDISTRICT_REFRESH` / `FULL_REFRESH`) + `run_id` in `font-mono`
  - High-contrast progress bar (`processed / total_queued` with `%` in `tabular-nums`, plus batch info `ทีละ 20 รายการ`)
  - 4 mini counters: `สำเร็จ`, `รอคิว`, `ล้มเหลว`, `MISSING_IN_SOURCE`
  - Controls: `พักชั่วคราว (Pause)` / `ทำต่อ (Resume)` / `ลองใหม่เฉพาะรายการที่ล้มเหลว (Retry Failed)` (never auto-retry blindly on unexpected fatal errors; stop cleanly with safe diagnostic code).

### 3. Sync Mode Launcher (3-Column Card Grid: `grid-cols-1 md:grid-cols-3 gap-4`)
Disabled while another run is actively executing:
1. **`Incremental Sync` (แนะนำ — ค่าเริ่มต้น):**
   - Badge `เร็วที่สุด` (`--primary-soft`)
   - Explanation: ดึงรายชื่อปกติทั้งหมด (2 หน้า) + ซิงก์รายละเอียดเฉพาะคนใหม่, คนที่ `updatedAt` เปลี่ยน, และคนที่ยังไม่เคยดึงรายละเอียด (รอบแรกดึงครบ 1,571 คนอัตโนมัติ)
   - Primary CTA: `เริ่ม Incremental Sync`
2. **`Subdistrict Refresh` (รีเฟรชเฉพาะตำบล):**
   - Embedded dropdown to choose 1 of the 8 Song subdistricts (`540601`–`540608`)
   - Explanation: บังคับดึงรายละเอียด 6 แท็บใหม่ทุกคนในตำบลที่เลือก (เหมาะหลัง รพ.สต. แจ้งว่าแก้ไขแท็บย่อยครบแล้ว ~15–30 วินาที)
   - Secondary CTA: `ซิงก์เฉพาะตำบลที่เลือก`
3. **`Full Refresh` (รีเฟรชทั้งอำเภอ):**
   - Explanation: บังคับดึงรายละเอียด 6 แท็บใหม่ครบทั้ง 1,571 คน + อัปเดต Lookup ทั้ง 11 ชุด (~2.5–3.5 นาที)
   - Secondary CTA with brief confirmation dialog: `เริ่ม Full Refresh ทั้งอำเภอ`

### 4. Failed Queue Items Inspector
- Compact table listing only failed `osm_id` / volunteer name, `attempts`, safe diagnostic code (e.g., `HTTP_502`, `SCOPE_MISMATCH`, `TIMEOUT`), and a `Retry Failed` action button.
- When opened from the dashboard's latest completed run, show that run's failures when available. If the run falls outside the recent history or the history request fails, keep the reported finish time and Sync Mode visible, explain that detailed scope is unavailable, and show the failures that the API still returns by run ID.

### 5. Sync Run History Table
- Dense chronological table of past `sync_runs`:
  - Columns: `เวลาเริ่ม`, `โหมด (Sync Mode)`, `ผู้สั่งซิงก์`, `สถานะ`, `คิวทั้งหมด`, `สำเร็จ`, `ล้มเหลว`, `ไม่พบในต้นทาง`, `ระยะเวลา`.
  - Clicking a run row expands safe summary diagnostics (including any `unexpected_fields` drift notices detected during that run).
  - The dashboard action expands the corresponding history row, including the target subdistrict when supplied. `COMPLETED` uses `จบรอบ` beside the separate success and failure counts.
