# Page Override: Manual Sync Console (`manual-sync`)

> Active Design System: [DESIGN.md](../../DESIGN.md) | Domain Vocabulary: [GLOSSARY.md](../../GLOSSARY.md)

## Purpose

District Operators can start, pause, and resume Manual Sync, inspect a selected run, and retry its failed Sync Queue items.

## Layout Hierarchy

### Page Header

- Show the fixed Geographic Scope `จ.แพร่ (54) / อ.สอง (5406)` and the read-only ThaiPHC boundary.

### Current Run and Actions

- Place `สถานะ Manual Sync` before the Sync Mode controls and Sync Run History. Show the mode and target subdistrict when applicable, status, run ID, District Operator, last update, progress as a count and percentage, and estimated remaining time (`etaSeconds`) while chunks are running. Show the success, pending, failed, Retired, and Missing in Source counts (demoting `0` counts to muted slate per the Zero-Noise rule).
- Guard mid-sync navigation and logout with `SyncLeaveGuardDialog` and `beforeunload` while a chunked run is actively executing.
- Use the same status panel for a run started here and a run returned by the active status API. Show one Resume action for a paused run or a stale running lock. A successful Pause response confirms the paused state while the active status check runs. A paused run stays paused until an operator presses Resume: a console that is still running it stops when it sees the pause, whether that lands during planning, after Retry Failed, or between two batches. Resuming a run with an empty Sync Queue completes it.
- If a fresh active lock blocks an action, show `SYNC_ALREADY_RUNNING`, the conflicting run details when available, and `รีเฟรชสถานะ` to check for completion, pause, or a stale lock. Keep new launch actions disabled while the lock is known.
- Announce loading, pause pending, and completion in the status region. If another run needs attention after completion, identify the completed run by ID, Sync Mode, and result counts. Display an action error with its diagnostic code and let operators refresh the active status if the check fails. Pause waits for the in-flight batch of up to 20 records before sending the pause request.

### Start a New Run

- Use three stacked mode cards on narrow screens and three columns at the desktop breakpoint (`lg`). Both layouts use the same controls, permission checks, and Full Refresh confirmation. Use a 44 px minimum height and visible keyboard focus for the status actions, mode controls, and confirmation buttons.
- Highlight Incremental Sync as the default. It updates Profile Lookup and fetches details for new, changed, and previously unfetched Volunteer Profiles.
- Subdistrict Refresh uses a labeled selector for one of the eight Song subdistricts (`540601`–`540608`).
- Full Refresh covers all approved Volunteer Profiles in the district and updates Profile Lookup. Focus Cancel when its confirmation opens. Escape or Cancel returns focus to the launcher or the current status heading if the launcher has become disabled. Starting a run or requesting Pause moves focus to the status heading.
- Every mode also adds Retired volunteers whom the portal does not have yet, as a Basic Record; Subdistrict Refresh adds only those of its subdistrict. One note below the three cards says so.

### Sync Run History and Details

- Show recent runs in API order. Each entry shows its Sync Mode and scope, start time, ID, District Operator, status, and queue counts. Stack the summary on narrow screens and align metadata and outcome counts in two columns at the desktop breakpoint. Show loading, empty, and error states. Keep the last loaded history visible and offer a reload after a refresh error.
- Use a disclosure button with visible focus and a 44 px minimum height. Open details and the failure list immediately below the selected history entry or inside the current run panel. Details show source and processed counts, duration, target subdistrict when supplied, and safe run diagnostics including `unexpected_fields`.
- The dashboard action opens the exact completed run. If the run falls outside recent history or history fails to load, keep its finish time and Sync Mode visible, explain that detailed scope is unavailable, and allow inspection by run ID.

### Failed Sync Queue Items

- Show the selected run ID, Sync Mode, and failed items returned by the API. Each item shows `osm_id`, the available volunteer name and code, attempts, last attempt time, and the safe diagnostic code. Stack this information on narrow screens and use two columns when space allows. If the summary reports more failures than the API returns, show both counts.
- Give the failure list its own loading, empty, and error states. On error, provide a reload button for the selected run.
- Offer a single `ลองใหม่เฉพาะรายการที่ล้มเหลว (Retry Failed)` action for the selected run when the API returns failed entries. Respect the active lock and keep the action disabled while a sync operation is in flight or the failure list is refreshing. The API requeues only failed entries. If someone pauses the run just before that, nothing is requeued: the run stays paused and its failed entries stay available to retry. If the selected Sync Queue also has pending work, explain that stepping the run processes both sets of queued entries. Move focus to the Manual Sync status heading when retry starts and keep the selected history entry open for the refreshed result.

### Gate 0

- Show Gate 0 after history for an authenticated District Operator when the session enables it in Local or Staging. Hide Gate 0 in Production.
- Announce a probe in progress and show the outcome, timing, and per-step diagnostics in compact cards. Stack the cards on narrow screens and align them in three columns on desktop. Use the existing read-only probe and expose its diagnostic response.
