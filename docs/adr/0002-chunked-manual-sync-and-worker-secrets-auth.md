---
status: accepted
---

# Two-Phase Chunked Manual Sync with Worker Secrets Authentication

Synchronization of `Volunteer Profile` records (~1,571 active approved volunteers in `Geographic Scope (54 / 5406)`) is executed on demand as a two-phase, UI-driven chunked `Manual Sync` (20 volunteers per Worker invocation) backed by a persistent `Sync Queue` in D1, authenticating to ThaiPHC via server-side encrypted Cloudflare Secrets (`THAIPHC_USERNAME`, `THAIPHC_PASSWORD`) against `POST /api/v1/auth/login/json`.

## Considered Options

- **Single backend request fetching all 1,571 profiles:** Impossible on Cloudflare Workers Free Plan, which enforces a hard ceiling of 50 subrequests and 10 ms CPU time per invocation.
- **Automated nightly Cron Trigger:** Rejected by the district team in favor of explicit operator control (`Manual Sync`) with `Incremental Sync`, `Subdistrict Refresh`, and `Full Refresh` modes, avoiding unattended background credential activity when no edits occurred.
- **Operator-supplied transient Bearer Token or per-run password entry:** Rejected because all `District Operator` team members share equal sync permissions and should be able to trigger 1-click syncs without copying tokens from DevTools or sharing raw ThaiPHC passwords across operators.

## Consequences

- Phase 1 (`Plan`) fetches the volunteer index in 2 requests (`pageSize=1000`), compares `updatedAt` against D1, enqueues work into `Sync Queue`, and flags disappeared records as `Missing in Source` (never auto-deleting). It also reads the list of retired volunteers in 2 more read-only requests to the same endpoint, to tell `Retired` from `Missing in Source` and to enqueue retired volunteers whom the portal does not have. Those are stored as a `Basic Record`: the full profile is fetched, because ThaiPHC offers no smaller one, and the fields that the portal does not keep are dropped in the Worker.
- Phase 2 (`Step`) processes ~20 volunteers per invocation (`1` D1 read + `20` ThaiPHC detail fetches + `1` atomic `env.DB.batch()` transaction = ~22/50 subrequests), allowing live progress reporting, Pause/Resume after network drops, and safe execution within Free Plan limits.
- ThaiPHC credentials and short-lived upstream JWTs never leave the Worker runtime or appear in browser storage/responses; a single active sync lock in D1 prevents concurrent operators from racing each other.
