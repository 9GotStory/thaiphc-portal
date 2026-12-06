# Page Override: Manual Sync Console (`manual-sync`)

> Inherits all tokens, typography, and accessibility rules from [MASTER.md](../MASTER.md).

## Purpose

District Operators can check Manual Sync progress, start a run, pause after the current batch, and resume the remaining Sync Queue.

## Layout Hierarchy

### Page Header

- Show the fixed Geographic Scope `จ.แพร่ (54) / อ.สอง (5406)` and the read-only ThaiPHC boundary.

### Current Run and Actions

- Place `สถานะ Manual Sync` before the Sync Mode controls and Sync Run History. Show the mode and target subdistrict when applicable, status, run ID, District Operator, last update, and progress as a count and percentage. Show the success, pending, failed, and Missing in Source counts.
- Use the same status panel for a run started here and a run returned by the active status API. Show one Resume action for a paused run or a stale running lock. A successful Pause response confirms the paused state while the active status check runs.
- If a fresh active lock blocks an action, show `SYNC_ALREADY_RUNNING`, the conflicting run details when available, and `รีเฟรชสถานะ` to check for completion, pause, or a stale lock. Keep new launch actions disabled while the lock is known.
- Announce loading, pause pending, and completion in the status region. If another run needs attention after completion, identify the completed run by ID, Sync Mode, and result counts. Display an action error with its diagnostic code and let operators refresh the active status if the check fails. Pause waits for the in-flight batch of up to 20 records before sending the pause request.

### Start a New Run

- Use three stacked mode cards on narrow screens and three columns at the desktop breakpoint (`lg`). Both layouts use the same controls, permission checks, and Full Refresh confirmation. Use a 44 px minimum height and visible keyboard focus for the status actions, mode controls, and confirmation buttons.
- Highlight Incremental Sync as the default. It updates Profile Lookup and fetches details for new, changed, and previously unfetched Volunteer Profiles.
- Subdistrict Refresh uses a labeled selector for one of the eight Song subdistricts (`540601`–`540608`).
- Full Refresh covers all approved Volunteer Profiles in the district and updates Profile Lookup. Focus Cancel when its confirmation opens. Escape or Cancel returns focus to the launcher or the current status heading if the launcher has become disabled. Starting a run or requesting Pause moves focus to the status heading.

### Failed Queue Items Inspector
- Compact table listing only failed `osm_id` / volunteer name, `attempts`, safe diagnostic code (e.g., `HTTP_502`, `SCOPE_MISMATCH`, `TIMEOUT`), and a `Retry Failed` action button.
- When opened from the dashboard's latest completed run, show that run's failures when available. If the run falls outside the recent history or the history request fails, keep the reported finish time and Sync Mode visible, explain that detailed scope is unavailable, and show the failures that the API still returns by run ID.

### Sync Run History Table
- Dense chronological table of past `sync_runs`:
  - Columns: `เวลาเริ่ม`, `โหมด (Sync Mode)`, `ผู้สั่งซิงก์`, `สถานะ`, `คิวทั้งหมด`, `สำเร็จ`, `ล้มเหลว`, `ไม่พบในต้นทาง`, `ระยะเวลา`.
  - Clicking a run row expands safe summary diagnostics (including any `unexpected_fields` drift notices detected during that run).
  - The dashboard action expands the corresponding history row, including the target subdistrict when supplied. `COMPLETED` uses `จบรอบ` beside the separate success and failure counts.
