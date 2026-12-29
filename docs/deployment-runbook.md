# Staging & Production Deployment Runbook — ThaiPHC Portal

**Scope:** Operational deployment, Cloudflare D1 migration, Worker Secrets, Cloudflare Access Email OTP configuration, and Staging UAT sign-off runbook for **`thaiphc-portal`** — the Song district (`Geographic Scope (54 / 5406)`) six-section `Volunteer Profile` data quality audit portal hosted on **Cloudflare Workers (Static Assets) + Cloudflare D1** (`ADR-0001`, `ADR-0002`, `ADR-0003`).

> **Non-Authorization Notice:** Passing offline tests, Playwright Browser QA, or Staging UAT does **not** authorize Production deployment or Production go-live. Do **not** provision Production secrets, apply Production D1 migrations, or deploy to Production until **Section 5 (Staging UAT Sign-Off)** and **Section 6 (Explicit Production Go-Live Approval Gate)** are independently completed and approved by the responsible Song district operator.

---

## 1. Architecture & Safety Invariants Enforced by Code

Before provisioning any environment, note the non-negotiable runtime guardrails compiled into `thaiphc-portal`:

- **Project Isolation (`ADR-0001`):** `thaiphc-portal/` is completely separate from `thaiphc-data-connector/` (GAS + Google Sheets). Deploying or migrating D1 never touches Google Sheets or Apps Script.
- **Read-Only Upstream Boundary (`ADR-0002`):** The Worker only sends requests to `https://api-thaiphc.hss.moph.go.th` with `redirect: "manual"`, permitting exclusively `POST /api/v1/auth/login/json`, `POST /api/v1/auth/token/refresh`, and allowlisted read-only `GET` endpoints (`/api/v1/dashboard/assignments`, `/api/v1/osm/{id}`, and the 11 `Profile Lookup` endpoints).
- **Fail-Closed Edge Auth (`ADR-0003`):** Every `/api/*` route verifies `Cf-Access-Jwt-Assertion` (RS256) against `CF_ACCESS_TEAM_DOMAIN` JWKS and `CF_ACCESS_AUD`. Missing configuration returns `403 ACCESS_AUTH_NOT_CONFIGURED`; missing JWT returns `401 MISSING_ACCESS_JWT`; invalid JWT returns `403 INVALID_ACCESS_JWT`. The local-dev identity bypass (`LOCAL_DEV_AUTH_ENABLED`) is hard-rejected (`403 LOCAL_DEV_AUTH_FORBIDDEN`) whenever `APP_ENV !== "local"`, Cloudflare Access config is present, or the request host is non-loopback.
- **Same-Origin API:** After sign-in is verified, every `/api/*` request must carry `Sec-Fetch-Site: same-origin`, which browsers set themselves and page scripts cannot change. Anything else, including reads, sibling `workers.dev` sites and clients that send no such header, gets `403 CROSS_ORIGIN_REQUEST_REFUSED` and writes nothing. Endpoints that read a request body accept only `application/json` (`415 JSON_BODY_REQUIRED`). Operators need Chrome or Edge 111, Safari 16.4, Firefox 128 or later. A browser too old to send the header gets the same `403`, and the screen may wrongly say that the account has no access.
- **Portal Page Headers:** `public/_headers` gives the portal pages and their static files a Content Security Policy, `X-Content-Type-Options`, `Referrer-Policy` and HSTS. No website can embed the portal, and the browser loads only the portal's own files and Google Fonts. `worker-src blob:` is needed because a large `.xlsx` is compressed in a browser worker; without it, the download never finishes. Cloudflare applies the file on deployment, and `npm run dev` does not. To see the headers locally, run `npm run build`, then `npm run dev:worker`, and open port `8787`.
- **Refused Sign-Ins & Workers Logs:** Each request that fails the sign-in check writes one `SIGN_IN_REFUSED` entry with a reason code to Workers Logs, never the token or anything read from it. An unexpected error is logged without its message, which can quote personal data. `wrangler.jsonc` sets `observability` separately for Staging and Production and removes query strings, because they carry search text. Section 8 explains how to read and check the logs.
- **Production Gate 0 Lockout:** `POST /api/gate0/probe` is hard-disabled (`403 GATE0_PROBE_DISABLED`) and hidden from the UI whenever `APP_ENV=production` or `GATE0_PROBE_ENABLED !== "true"`.
- **Encrypted Ephemeral Upstream Sessions:** ThaiPHC credentials stay strictly inside encrypted Cloudflare Worker Secrets. Mid-run upstream tokens stored in `sync_sessions` are AES-256-GCM encrypted using `SYNC_SESSION_ENC_KEY`, tied to their run, and purged automatically when a run is paused, completes (`COMPLETED`), fails, or is superseded after stale-lock expiry. A run without a readable session signs in to ThaiPHC again. The key must be 32 bytes in Base64: with any other value, starting or continuing a `Manual Sync` returns `503 SYNC_SESSION_KEY_INVALID`, or `503 SYNC_SESSION_KEY_NOT_CONFIGURED` when it is missing.
- **Zero Auto-Deletion:** Previously synchronized `Volunteer Profile` rows that disappear from ThaiPHC's active approved index are marked `Missing in Source` (`MISSING_IN_SOURCE`), or `Retired` (`RETIRED`) when ThaiPHC lists them as พ้นสภาพ, preserving all six sections, defect history, and internal `Tracking Note` entries.

---

## 2. Environment Matrix (`wrangler.jsonc`)

| Setting | Staging (`--env staging`) | Production (default env) |
|---|---|---|
| Worker Name | `thaiphc-staging` | `thaiphc` |
| Worker URL | `https://thaiphc-staging.9tk.workers.dev` | `https://thaiphc.9tk.workers.dev` |
| D1 Database Name | `thaiphc-d1-portal-db-staging` | `thaiphc-portal-db-prod` |
| D1 Binding | `DB` | `DB` |
| `APP_ENV` | `staging` | `production` |
| `GATE0_PROBE_ENABLED` | `true` | `false` |
| Workers Logs (`observability`) | On, `redact_query_string: true`, traces and Issues off | On, `redact_query_string: true`, traces and Issues off |
| Limits per request (`limits`) | 5 s of CPU, 200 subrequests (inherited) | 5 s of CPU, 200 subrequests |
| Static Assets Binding | `ASSETS` (`./dist`, SPA fallback, `/api/*` Worker-first) | `ASSETS` (`./dist`, SPA fallback, `/api/*` Worker-first) |
| Local Dev Auth Vars | **MUST NOT BE SET** | **MUST NOT BE SET** |

All commands below assume working directory `thaiphc-portal/` on **Node.js 26** (`>=26 <27`) with clean local verification (`npm run check` passing).

### 2.1 Workers Paid: Limits and Cost Alerts

Both environments run in one Cloudflare account on **Workers Paid**, so they share its included usage and its bill. Cloudflare Access is billed separately: its Free plan still covers up to 50 users.

**Limits per request.** `limits` in `wrangler.jsonc` stops a request that runs away. Cloudflare's defaults are 30 seconds of CPU and 10,000 subrequests. Measured locally with 1,571 synthetic volunteers, the heaviest request used under 0.5 seconds of CPU and 25 subrequests; a `Manual Sync` step in which every ThaiPHC request has to be repeated needs about 50. Waiting for ThaiPHC or D1 does not count as CPU time. If Workers Logs show `exceededCpu` or `Too many subrequests`, find the cause before raising a limit. Change limits here, not in the dashboard, because the next deployment replaces them.

**Cost alert (once per account, in the dashboard).** Normal use stays inside the included usage, so any extra charge is worth a look:

1. Open **Manage Account → Billing → Billable Usage → Set Budget Alert**. Cloudflare may already have created one that starts at $10.
2. Set the lowest amount to **$1**, and keep the higher ones, so that a cost that keeps growing sends more than one email. It counts usage charges only, not the monthly plan fee, and arrives by email the day after.
3. **Do not set a Workers spending limit that blocks usage.** It covers every Worker in the account, so a problem on Staging would also stop Production (error `1103`).

**D1.** Workers Paid includes 50 million rows written per month, and has no daily limit. A `Full Refresh` writes roughly 30,000 to 60,000 rows (estimated from synthetic data). Actual use is under **D1 → the database → Metrics → Row Metrics**. Time Travel keeps 30 days.

---

## 3. Staging Deployment Procedure

### 3.1 Authenticate Wrangler & Verify Clean Build

```bash
cd thaiphc-portal
npx wrangler login
npm run check
```

Confirm `typecheck`, `lint`, `format:check`, Seam 1 Worker + D1 tests, Seam 2 React + `.xlsx` tests, and `vite build` all exit `0`.

### 3.2 Provision Staging D1 Database & Apply SQL Migrations

1. Create the isolated staging D1 database (skip if `thaiphc-d1-portal-db-staging` already exists):
   ```bash
   npx wrangler d1 create thaiphc-d1-portal-db-staging
   ```
2. Copy the returned `database_id` into `wrangler.jsonc` under `env.staging.d1_databases[0].database_id`.
3. If this database already holds data and `0005_protect_audit_logs.sql` is pending, take the backup in Section 3.6 first. Then apply all eight SQL migrations (`0001_init_audit_logs.sql` through `0008_basic_retired_records.sql`) to remote staging D1:
   ```bash
   npm run db:migrate:staging
   ```
   *(Equivalent explicit command: `npx wrangler d1 migrations apply thaiphc-d1-portal-db-staging --env staging --remote`)*
4. Verify all migrations are applied cleanly with zero pending files:
   ```bash
   npx wrangler d1 migrations list thaiphc-d1-portal-db-staging --env staging --remote
   ```

Expected migration files in order:
- `0001_init_audit_logs.sql` — `audit_logs` table
- `0002_sync_and_profiles.sql` — 11 `lookup_*` tables, `osm_profiles`, 7 child relational tables (`ON DELETE CASCADE`), `sync_runs`, `sync_queue`, `sync_sessions`
- `0003_quality_defects.sql` — `quality_defects` table and composite quality indexes
- `0004_tracking_notes_and_audit_indexes.sql` — `tracking_notes` table and audit/list query indexes
- `0005_protect_audit_logs.sql` — one-time rebuild of `audit_logs` that keeps every row, plus triggers that reject changes and deletions (`ADR-0005`)
- `0006_tracking_note_versions.sql` — `tracking_note_versions` table with every earlier `Tracking Note` version, protected like `audit_logs`, plus the original author on `tracking_notes`. Additive: no backup step of its own, and the previous Worker version also keeps history with it
- `0007_volunteer_retirements.sql` — `volunteer_retirements` with one row per retirement, `retirement_reasons` with every reason that an operator recorded, protected like `audit_logs`, and `retired_count` on `sync_runs`. Additive: no backup step of its own. The previous Worker version keeps working with it and shows retired volunteers as `MISSING_IN_SOURCE`. After the deployment, volunteers already missing become `RETIRED` at the next `Manual Sync`, not before
- `0008_basic_retired_records.sql` — `is_basic_record` on `osm_profiles`, which marks volunteers who retired before the portal knew them, and a trigger that removes the mark when a full profile is stored. Additive: no backup step of its own. The first `Manual Sync` after the deployment imports all of them (about 1,165 profiles in 2026), so it takes a few minutes. Before a rollback, read Section 6

### 3.3 Configure Cloudflare Access Email OTP Policy (Staging)

Cloudflare Zero Trust Free Plan supports up to **50 users free** via Email One-Time PIN with **no Cloudflare account required** for Song district officers (`ADR-0003`).

1. Open **Cloudflare Zero Trust Dashboard → Access → Applications → Add an application → Self-hosted**.
2. Set **Application Name** to `ThaiPHC D1 Portal (Staging)` and **Application domain** to the staging Worker hostname (e.g., `thaiphc-staging.<your-subdomain>.workers.dev` or a dedicated staging custom domain).
3. Set **Session Duration** to `8 hours` (or `12 hours` to cover a district workday without frequent OTP prompts).
4. Under **Policies**, create an **Allow** policy named `Song District Operators (Staging)`:
   - **Action:** `Allow`
   - **Include → Emails:** explicitly list only authorized Song district (`54 / 5406`) `District Operator` email addresses. Never use public email domain wildcards or `Everyone`.
5. Under **Login methods**, enable **One-time PIN** (and disable any unused identity providers).
6. Save the application, then select **Edit** and open **Advanced settings → Cookie settings**. Set and save:

   | Setting | Value | Why |
   |---|---|---|
   | **SameSite Attribute** | `Lax` | Other websites cannot send the sign-in cookie with background requests. Do not use `Strict`: it can cause a redirect loop (`ERR_TOO_MANY_REDIRECTS`) after sign-in. |
   | **HttpOnly** | On | Page scripts cannot read the sign-in cookie. Cloudflare leaves it off for new applications, so check it. |

7. Record:
   - **Team Domain:** `https://<your-team-name>.cloudflareaccess.com` (must start with `https://`)
   - **Application Audience (AUD) Tag:** copy the hex/alphanumeric AUD string from the application overview page.

### 3.4 Configure Encrypted Staging Worker Secrets

Generate a dedicated 32-byte Base64 encryption key for staging `sync_sessions`:

```bash
openssl rand -base64 32
# Alternative with Node.js 26:
# node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

> **For a Worker that is already deployed, set a valid key before deploying this version (Staging and Production).** Earlier versions accepted any text of 16 or more characters. From this version on, only a 32-byte Base64 key works, and `Manual Sync` stops until one is set. A stored key cannot be read back, so unless you are sure how it was created, set a new one:
>
> 1. Finish or pause any `RUNNING` `Manual Sync`. If you paused one, do not resume it until step 3 is done.
> 2. Upload the new key with the `SYNC_SESSION_ENC_KEY` command below, or the one in Section 4.3 for Production. It takes effect at once. **Changing a Production secret needs explicit approval.**
> 3. Deploy. A paused `Manual Sync` can then be resumed after reloading the portal page (Section 3.5): it signs in to ThaiPHC again.

Upload all six encrypted secrets to the staging Worker (never commit secrets to Git, `.dev.vars`, or `wrangler.jsonc`):

```bash
npx wrangler secret put CF_ACCESS_TEAM_DOMAIN --env staging   # https://<your-team>.cloudflareaccess.com
npx wrangler secret put CF_ACCESS_AUD --env staging           # Staging Application Audience (AUD) tag
npx wrangler secret put THAIPHC_USERNAME --env staging        # Authorized ThaiPHC username
npx wrangler secret put THAIPHC_PASSWORD --env staging        # Authorized ThaiPHC password
npx wrangler secret put THAIPHC_CLIENT_ID --env staging       # Authorized ThaiPHC client_id
npx wrangler secret put SYNC_SESSION_ENC_KEY --env staging    # 32-byte Base64 AES-256-GCM key
```

Verify the secret names (values are never printed):

```bash
npx wrangler secret list --env staging
```

Confirm all six keys are listed (`CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `THAIPHC_USERNAME`, `THAIPHC_PASSWORD`, `THAIPHC_CLIENT_ID`, `SYNC_SESSION_ENC_KEY`) and neither `LOCAL_DEV_AUTH_ENABLED` nor `LOCAL_DEV_OPERATOR_EMAIL` is present.

### 3.5 Deploy Staging Worker + Static SPA

```bash
npm run deploy:staging
```

*(Runs `npm run build` followed by `wrangler deploy --env staging`.)*

Then ask every operator who has the portal open to reload the page. In a page opened before a version that asks for Resume explicitly, `ทำต่อ (Resume)` leaves a paused `Manual Sync` paused until the page is reloaded.

### 3.6 Back Up D1 Before Migration `0005` (Staging and Production)

`0005_protect_audit_logs.sql` replaces the `audit_logs` table (`ADR-0005`). Do this once per database, just before applying it. A new, empty database needs no backup.

The commands show Staging. For Production, use `thaiphc-portal-db-prod` and leave out `--env staging`, and name the export file in step 3 `audit_logs-prod-before-0005.sql`.

1. Choose a time when no `District Operator` is working and no `Manual Sync` is `RUNNING`, so that nothing is written between the backup and the migration.
2. Record the current Time Travel bookmark. This is the backup of the whole database:
   ```bash
   npx wrangler d1 time-travel info thaiphc-d1-portal-db-staging --env staging
   ```
   Cloudflare keeps it for 7 days on the Workers Free plan and 30 days on Workers Paid.
3. Export the audit log to a file outside the repository, because the bookmark expires:
   ```bash
   npx wrangler d1 export thaiphc-d1-portal-db-staging --env staging --remote --table audit_logs --output ../audit_logs-staging-before-0005.sql
   ```
   The file holds operator emails and volunteer identifiers. Keep it where only the Cloudflare account administrator can read it, and never commit or send it. Keep `--table audit_logs`: a full export would hold every citizen ID and bank account.
4. Record the row count and the lowest and highest `id`:
   ```bash
   npx wrangler d1 execute thaiphc-d1-portal-db-staging --env staging --remote \
     --command "SELECT COUNT(*) AS total, MIN(id) AS first_id, MAX(id) AS last_id FROM audit_logs;"
   ```
5. Apply the migration (`npm run db:migrate:staging`, or `npm run db:migrate:prod`), then run step 4 again. The three numbers must be the same.
6. Confirm that the protection is in place. This must list `audit_logs_reject_delete`, `audit_logs_reject_id_reuse` and `audit_logs_reject_update`:
   ```bash
   npx wrangler d1 execute thaiphc-d1-portal-db-staging --env staging --remote \
     --command "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'audit_logs' ORDER BY name;"
   ```

**If the migration reports an error:** D1 rolls it back and the old table stays. Run step 6 to confirm: no triggers listed means that it was rolled back. Do not restore.

**If the numbers differ:** stop, keep every `District Operator` out, and restore the bookmark from step 2. On Production this needs the same approval as a Production deployment, because it **returns the whole database to that moment** and discards every sync, `Tracking Note` and audit row written since:

```bash
npx wrangler d1 time-travel restore thaiphc-d1-portal-db-staging --env staging --bookmark=<bookmark from step 2>
```

The Worker version deployed before this migration works with the new table, so a Worker rollback needs no database change.

---

## 4. Production Deployment Procedure (Hold Until Section 5 & Section 6 Sign-Off)

> **STOP:** Execute this section **only after** Staging UAT (Section 5) passes completely and the responsible district lead grants explicit separate Production approval (Section 6).

### 4.1 Provision Dedicated Production D1 Database

1. Create a **separate** Production D1 database (never share the staging D1 database with Production):
   ```bash
   npx wrangler d1 create thaiphc-portal-db-prod
   ```
2. Update `wrangler.jsonc` top-level `d1_databases[0].database_id` to the real Production `database_id`.
3. Verify `wrangler.jsonc` top-level `vars` strictly keep:
   - `"APP_ENV": "production"`
   - `"GATE0_PROBE_ENABLED": "false"`
4. If this database already holds data and `0005_protect_audit_logs.sql` is pending, take the backup in Section 3.6 first. Then apply all eight SQL migrations to remote Production D1 and confirm zero pending migrations:
   ```bash
   npm run db:migrate:prod
   npx wrangler d1 migrations list thaiphc-portal-db-prod --remote
   ```

### 4.2 Configure Dedicated Production Cloudflare Access Policy

1. Create a **separate** Self-hosted Cloudflare Access application (`ThaiPHC Portal — Song District 5406`) covering the Production hostname (`thaiphc.9tk.workers.dev` or approved custom domain).
2. Configure **One-time PIN** login and an explicit **Allow → Emails** policy listing every authorized Song district `District Operator` (up to 50 free).
3. Set the same cookie settings as Staging (Section 3.3, step 6): **SameSite Attribute** `Lax` and **HttpOnly** on.
4. Copy the Production **Application Audience (AUD) Tag** (distinct from Staging).

### 4.3 Configure Encrypted Production Worker Secrets

Generate a **fresh, unique** 32-byte Base64 `SYNC_SESSION_ENC_KEY` for Production (do not reuse the Staging key). For a Worker that is already deployed, follow the note in Section 3.4 before deploying. Then upload all six secrets to the default (Production) Worker:

```bash
npx wrangler secret put CF_ACCESS_TEAM_DOMAIN   # https://<your-team>.cloudflareaccess.com
npx wrangler secret put CF_ACCESS_AUD           # Production Application Audience (AUD) tag
npx wrangler secret put THAIPHC_USERNAME
npx wrangler secret put THAIPHC_PASSWORD
npx wrangler secret put THAIPHC_CLIENT_ID
npx wrangler secret put SYNC_SESSION_ENC_KEY    # Fresh 32-byte Base64 AES-256-GCM key
npx wrangler secret list
```

### 4.4 Deploy Production Release

From a clean Git checkout at the approved release commit SHA:

```bash
npm run check
npx wrangler deploy
```

*(Note: `npm run check` runs `typecheck`, `lint`, `format:check`, all Vitest suites, and `npm run build`.)*

Then ask operators to reload the portal page, as in Section 3.5.

### 4.5 Post-Deploy Production Smoke Verification

1. **Fail-Closed Edge Auth Check (unauthenticated terminal):**
   ```bash
   curl -i https://<production-host>/api/me
   ```
   Must return `401 MISSING_ACCESS_JWT` or Cloudflare Access `302` login redirect (never `200`).
2. **Production Badge & Gate 0 Hard-Block Check:**
   - Sign in via Cloudflare Access Email OTP.
   - Verify header displays `PRODUCTION` badge, `จ.แพร่ 54 / อ.สอง 5406`, and your authenticated `District Operator` email.
   - Open **ซิงก์ข้อมูล ThaiPHC** and confirm the **Gate 0 Egress Probe** panel is **hidden** (and `POST /api/gate0/probe` sent from the portal page's DevTools console returns `403 GATE0_PROBE_DISABLED`).
3. **Initial Production Backfill (`Manual Sync`):**
   - Run `Incremental Sync` once to populate all 11 `Profile Lookup` catalogs and ~1,571 active approved Song district `Volunteer Profile` records in 20-volunteer chunks. The same run imports about 1,165 `Retired` volunteers as `Basic Record`.
   - Verify Quality Dashboard loads district KPIs, 8 subdistricts (`540601`–`540608`), health services, and zero leaked PII in browser storage (`localStorage`, `sessionStorage`, cookies).

---

## 5. Staging UAT Sign-Off Gates (Mandatory Before Production)

Complete every check on the deployed **Staging** Worker (`thaiphc-staging`) and confirm zero blockers before requesting Production approval:

### 5.1 Edge Authentication, Isolation & Gate 0
- [ ] **Unauthenticated Fail-Closed Check:** `curl -i https://<staging-host>/api/me` returns `401 MISSING_ACCESS_JWT` or Cloudflare Access redirect; unauthorized email addresses are rejected by Cloudflare Access OTP.
- [ ] **Authorized Email OTP Login:** At least two Song district `District Operator` emails sign in cleanly via Email One-Time PIN (without Cloudflare accounts) and see `STAGING`, `จ.แพร่ 54 / อ.สอง 5406`, and their email in the top navigation bar.
- [ ] **Access Cookie Settings:** In DevTools, the portal's `CF_Authorization` cookie shows `SameSite=Lax` and `HttpOnly`. After the session ends, signing in again returns the operator to the portal without a redirect loop.
- [ ] **Sign-In with Security Headers:** With DevTools open and **Preserve log** on, sign in through Cloudflare Access with an Email One-Time PIN. In **Network**, the portal page response has `content-security-policy` (ending in `frame-ancestors 'none'`), `x-content-type-options: nosniff`, `referrer-policy: same-origin` and `strict-transport-security`. Open all three workspaces and download one `Safe Handoff Export` and one 8-sheet `Full Audit Export` of the whole district. Both files open, the fonts look normal, and the Console shows no `Content Security Policy` message from the portal pages.
- [ ] **Expired Sign-In with Security Headers:** Keep the portal open, end the session (**Action → Revoke**, Section 6), then change a filter. The list shows an error and no data. A Console message that `connect-src` blocked `cloudflareaccess.com` is expected here only. Reloading the page leads to the sign-in page, and signing in returns to the portal.
- [ ] **Gate 0 Egress Probe (`GO_CANDIDATE`):** Running Gate 0 on Staging confirms `login`, `assignments`, and `singleProfile` return HTTP 200 with `outOfScopeCount === 0`, `withinGeographicScope5406 === true`, redirects disabled, and zero PII returned.
- [ ] **No Search Text in Workers Logs:** The check in Section 8.2 passes with synthetic search text.

### 5.2 Manual Sync, Resilience & D1 Schema Integrity
- [ ] **Initial Backfill (`Incremental Sync`):** Completes all ~1,571 active approved Song district volunteers, and about 1,165 `Retired` ones as `Basic Record`, in 20-volunteer chunks, refreshes all 11 `Profile Lookup` tables, preserves leading zeros (`citizen_id`, `phone`, `postal_code`, `bank_account_number`, `village_no`, `village_code`, `osm_code`), and purges `sync_sessions` on completion.
- [ ] **Subsequent `Incremental Sync`:** Skips unchanged volunteers quickly and records an accurate `Sync Run History` row.
- [ ] **`Subdistrict Refresh` & `Full Refresh`:** `Subdistrict Refresh` reloads a single selected subdistrict (`540601`–`540608`); `Full Refresh` prompts confirmation before reloading the full district.
- [ ] **Pause / Resume & Single Active Sync Lock:** Pausing mid-run preserves remaining `Sync Queue` items and resumes cleanly; a pause made by a second operator stops the console that is running the sync, and the run stays paused until someone presses Resume; while the run is paused, the `remaining_sessions` query in Section 5.5 returns `0`; a second operator attempting to start a concurrent run receives `409 SYNC_ALREADY_RUNNING` with active run metadata.
- [ ] **Retry Failed & `Missing in Source`:** Any transient per-volunteer fetch failure isolates to the `Failed Queue Items Inspector` with working `Retry Failed`; disappeared volunteers remain preserved as `MISSING_IN_SOURCE` without auto-deletion.
- [ ] **`Retired` volunteers:** After a `Manual Sync`, volunteers whom ThaiPHC lists as พ้นสภาพ are counted under `พ้นสภาพ`, are absent from the default list, the `MISSING_IN_SOURCE` card and the default exports, and appear with the `พ้นสภาพ` filter, with `NOT_CHECKED` instead of a severity. A Workers Logs entry `RETIRED_LIST_UNAVAILABLE` means that the retired list could not be read: the sync still completed, and the next one tries again.
- [ ] **`Basic Record` import:** The first `Manual Sync` adds volunteers who retired before the portal knew them. The next one queues only those that failed. Their profiles show only the data that `GLOSSARY.md` lists for a `Basic Record`. The default list, the Dashboard and the default exports have the same totals as before.

### 5.3 Quality Dashboard, 6-Section Drawer, PII Reveal & Tracking Notes
- [ ] **Quality Dashboard Accuracy:** District KPIs (`ACTIVE`, `CLEAN`, `CRITICAL`, `WARNING`, `MISSING_IN_SOURCE`), Top Missing Fields chart, 8-subdistrict table, and health-service table (with unassigned volunteers pinned at top) render cleanly and drill down into filtered Volunteer Audit lists.
- [ ] **Multi-Filter Audit List & Default Masking:** Combinable filters (subdistrict, village, health service, severity, `Quality Rule`, presence status, allowance status, `hasNote`, debounced search) and server-side pagination work cleanly; `citizen_id` renders masked (`1-5406-xxxxx-xx-x`) by default.
- [ ] **Citizen ID Search:** A complete citizen ID finds its volunteer with and without dashes; 12 digits and the masked form find nobody. The Section 7 query shows who searched and which volunteer was found, or that none was found, and no digits.
- [ ] **6-Section Drawer & Audited PII Reveal:** All 6 ThaiPHC tabs display resolved Thai lookup labels and inline defect highlights; clicking **แสดงข้อมูลเต็ม** reveals unmasked `citizen_id`, `bank_account_number`, and spouse/children `citizen_id` for that single volunteer only, records `PII_REVEAL` in `audit_logs`, and automatically re-masks when the drawer closes.
- [ ] **Reveal Limit:** For one operator, the 61st **แสดงข้อมูลเต็ม** within an hour shows `ใช้ครบจำนวนที่กำหนดแล้ว ลองใหม่ได้เวลา … น.` (or `พรุ่งนี้เวลา … น.` after midnight) and no data. Another operator can still reveal, and browsing and searching still work.
- [ ] **Recorded Profile Views:** Two operators open the same `Volunteer Profile`, and one reopens it within 10 minutes. The Section 7 query lists each operator once.
- [ ] **Internal `Tracking Note` Persistence:** Creating and editing a `Tracking Note` records `NOTE_UPSERT` in `audit_logs`, displays immediately in the table, survives subsequent `Manual Sync` runs, and never transmits data back to ThaiPHC.
- [ ] **Optional `Retirement Reason`:** Recording a reason on a `Retired` profile records `RETIREMENT_REASON_RECORD` in `audit_logs` without the reason itself. The reason is in Full Audit Export and not in Safe Handoff Export.
- [ ] **`Tracking Note` History:** One operator writes a note and another edits it. The note shows `เขียนโดย … · แก้ไขล่าสุดโดย … · <date>`, and the Section 7 query lists both versions with their own operator. A note that was never edited looks as before.

### 5.4 Dual-Mode Client-Side Excel Export & Security Hygiene
- [ ] **`Safe Handoff Export` (for รพ.สต.):** Downloads `.xlsx` in browser containing masked `citizen_id`, Thai missing-fields summary, latest `Tracking Note`, plain-text (`@`) identifier columns, formula-injection neutralization, and **strictly zero** raw citizen IDs, bank account numbers, spouse, or children data; writes `EXPORT_SAFE` to `audit_logs`.
- [ ] **`Full Audit Export` (for สสอ.):** Downloads `.xlsx` in both 8-sheet 6-section and 1-sheet audit layouts with leading zeros preserved as text (`@`) and formula neutralization; writes `EXPORT_FULL` to `audit_logs`. The 11th export within 24 hours shows the limit message, with `พรุ่งนี้` before the time when the next export is possible only after midnight, and downloads nothing, while `Safe Handoff Export` still works.
- [ ] **Browser & Storage Hygiene:** DevTools confirms zero entries in `localStorage`, `sessionStorage`, or portal-set cookies, zero console errors, and zero leaked ThaiPHC credentials, JWTs, or unmasked PII in logs or error banners.
- [ ] **`thaiphc-data-connector` Untouched:** Confirm the existing GAS + Google Sheets connector remains completely unmodified and passing its own checks.

### 5.5 D1 Audit Log & Quota Spot-Check (Staging)

```bash
npx wrangler d1 execute thaiphc-d1-portal-db-staging --env staging --remote \
  --command "SELECT action_type, COUNT(*) AS total FROM audit_logs GROUP BY action_type ORDER BY action_type;"

npx wrangler d1 execute thaiphc-d1-portal-db-staging --env staging --remote \
  --command "SELECT COUNT(*) AS remaining_sessions FROM sync_sessions;"

# Changes nothing even if the protection is missing. It must fail with "audit_logs is append-only".
npx wrangler d1 execute thaiphc-d1-portal-db-staging --env staging --remote \
  --command "UPDATE audit_logs SET action_type = action_type WHERE id = (SELECT MAX(id) FROM audit_logs);"
```

Confirm expected audit actions (`GATE0_PROBE`, `SYNC_START`, `SYNC_COMPLETE`, `SYNC_PAUSE`, `PROFILE_VIEW`, `CITIZEN_ID_SEARCH`, `PII_REVEAL`, `NOTE_UPSERT`, `EXPORT_SAFE`, `EXPORT_FULL`) are recorded. `RETIREMENT_REASON_RECORD` appears only if a reason was recorded. `SYNC_AUTO_PAUSE`, `SYNC_FAIL` and `SYNC_TAKEOVER` appear only if a `Manual Sync` was interrupted. `remaining_sessions` returns `0` whenever no run is `RUNNING`, except for a session that an earlier version left on a paused run: that one is removed when the next `Manual Sync` starts or resumes.

---

## 6. Explicit Production Go-Live Approval Gate & Incident Rollback

> Leave every checkbox below **unchecked** until Staging UAT (Section 5) is completed and the district lead explicitly authorizes Production deployment.

- [ ] **Release Artifact Verified:** Exact Git commit SHA recorded; `npm run check` passes cleanly on Node.js 26; offline Playwright Chromium QA passes across `1440px`, `768px`, and `375px`.
- [ ] **Staging UAT Completed:** All checkboxes in Section 5 passed on `thaiphc-staging` with real Cloudflare Access Email OTP and real ThaiPHC read-only egress.
- [ ] **Production Isolation Ready:** Dedicated `thaiphc-portal-db-prod` provisioned, unique Production `SYNC_SESSION_ENC_KEY` generated, Production Cloudflare Access Email OTP policy restricted to approved Song district `District Operator` emails, and `GATE0_PROBE_ENABLED=false` verified.
- [ ] **Session Key Valid:** `SYNC_SESSION_ENC_KEY` is known to be a 32-byte Base64 key, or a new one was set before deploying (Section 3.4).
- [ ] **Explicit Operator Go-Live Approval:** Responsible Song district officer explicitly approves Production deployment and initial `Manual Sync` backfill.

### Emergency Mitigation & Rollback Reference

*(Commands below target Production by default; append `--env staging` when mitigating Staging.)*

- **Remove an Operator (always do both steps):** Removing the email only stops new sign-ins. A session that is already open keeps working until it expires.
  1. Remove the operator's email from the Cloudflare Access **Allow** policy, on both Staging and Production if they had both.
  2. End their open sessions: **Zero Trust → Team & Resources → Users**, select the user, then **Action → Revoke**. This covers every Access application in the account.
- **Rotate Compromised Secrets:** Re-run `npx wrangler secret put <SECRET_NAME>` (append `--env staging` for Staging). `SYNC_SESSION_ENC_KEY` can be rotated at any time, with a new 32-byte Base64 key (Section 3.4): sessions encrypted with the old key count as missing, so a `RUNNING` run signs in to ThaiPHC again at its next step, and a `PAUSED` one when it is resumed.
- **Rollback Worker Code:** Use `npx wrangler deployments list` and `npx wrangler rollback <version-id>` (append `--env staging` for Staging) to revert the Worker/SPA bundle without dropping D1 tables or `tracking_notes`. A version from before sessions were tied to their run cannot read newer ones: pause a `RUNNING` `Manual Sync` before rolling back, then resume it. If you have already rolled back and its steps fail, pause it and start a new `Incremental Sync` instead. Wrangler warns when the target version has different secret values: a rollback can bring back an earlier `SYNC_SESSION_ENC_KEY`, so set a valid key again before the next deployment (Section 3.4).
- **Rollback to a Version Before the `Basic Record` Import (`0008`):** That version shows imported volunteers as `RETIRED` with severity `CLEAN` and empty fields. If it processes an import that is still queued, it stores that person as an active volunteer with full data. So let a `RUNNING` or `PAUSED` `Manual Sync` finish before rolling back, and afterwards do not retry the failed items of an earlier run: start a new `Incremental Sync` instead.

### Blank Redacted Deployment & UAT Sign-Off Record

*Never record raw ThaiPHC credentials, JWTs, `SYNC_SESSION_ENC_KEY`, `CF_ACCESS_AUD`, or unmasked volunteer PII in Git or chat.*

```text
Candidate Git SHA / Node.js 26 Version:          PENDING
Offline Check & Playwright Chromium QA Status:   PENDING
Staging Deployment Date (Asia/Bangkok):          PENDING
Staging Gate 0 Egress Probe Status:              PENDING
Staging Full Backfill & Resilience Verified:     PENDING
Staging PII Mask/Reveal & Dual-Mode Export OK:   PENDING
Production D1 & Access Email OTP Verified:       PENDING
Separate Production Go-Live Approval Decision:   HOLD (Not Yet Approved)
```

---

## 7. Audit Log and Tracking Note History Queries

The portal has no audit log screen. A Cloudflare account administrator reads `audit_logs` with these read-only queries. Days are Thai calendar days (UTC+7). Results name operators, so do not paste them into Git, tickets or chat.

> **What the log proves:** the database rejects changes to audit rows and their deletion. This protects the log against application bugs and operator mistakes, **not** against a Cloudflare account administrator, who can remove the protection (`ADR-0005`). Rows are never purged; retention is reviewed yearly.

The commands show Production. For Staging, use `thaiphc-d1-portal-db-staging` and add `--env staging`. Change `-30 days` to look further back.

**Reveals per operator per day** (`volunteers` counts each `Volunteer Profile` once):

```bash
npx wrangler d1 execute thaiphc-portal-db-prod --remote --command "
SELECT date(created_at_utc, '+7 hours') AS day_th,
       actor_email,
       COUNT(*) AS reveals,
       COUNT(DISTINCT target_id) AS volunteers
FROM audit_logs
WHERE action_type = 'PII_REVEAL'
  AND date(created_at_utc, '+7 hours') >= date('now', '+7 hours', '-30 days')
GROUP BY day_th, actor_email
ORDER BY day_th DESC, reveals DESC;"
```

Each operator may make 60 reveals per hour and 10 `Full Audit Export` downloads in 24 hours, over rolling windows. The Worker counts these same rows, so a limit cannot be reset by hand; it ends by itself. A refused attempt adds no row. To change a limit, edit `ACTION_LIMITS` in `worker/audit/action-limits.ts` and release as usual.

**Exports per operator per day** (`rows_exported` adds up the volunteers in every file):

```bash
npx wrangler d1 execute thaiphc-portal-db-prod --remote --command "
SELECT date(created_at_utc, '+7 hours') AS day_th,
       actor_email,
       SUM(action_type = 'EXPORT_SAFE') AS safe_exports,
       SUM(action_type = 'EXPORT_FULL') AS full_exports,
       SUM(json_extract(metadata_json, '$.rowCount')) AS rows_exported
FROM audit_logs
WHERE action_type IN ('EXPORT_SAFE', 'EXPORT_FULL')
  AND date(created_at_utc, '+7 hours') >= date('now', '+7 hours', '-30 days')
GROUP BY day_th, actor_email
ORDER BY day_th DESC, full_exports DESC, safe_exports DESC;"
```

**Everyone who opened a given `Volunteer Profile`** (replace `<OSM_CODE>` with the รหัส อสม. shown in the profile):

```bash
npx wrangler d1 execute thaiphc-portal-db-prod --remote --command "
SELECT datetime(a.created_at_utc, '+7 hours') AS viewed_at_th,
       a.actor_email,
       a.target_id AS osm_id
FROM audit_logs AS a
JOIN osm_profiles AS p ON p.osm_id = a.target_id
WHERE a.action_type = 'PROFILE_VIEW'
  AND p.osm_code = '<OSM_CODE>'
ORDER BY a.created_at_utc DESC;"
```

If the same operator reopens the profile within 10 minutes of a recorded view, no new row is added. A profile left open longer can add a row when the page refreshes itself, for example when the operator returns to the tab, so a row does not always mean a new opening. Views from before this event was released were not recorded. Exports are not Profile Views: use the export query above for them. If the volunteer has no รหัส อสม., replace the `p.osm_code` condition with `a.target_id = '<OSM_ID>'`.

**Citizen ID searches** (an empty `osm_id` means that nobody was found):

```bash
npx wrangler d1 execute thaiphc-portal-db-prod --remote --command "
SELECT datetime(a.created_at_utc, '+7 hours') AS searched_at_th,
       a.actor_email,
       a.target_id AS osm_id,
       p.osm_code
FROM audit_logs AS a
LEFT JOIN osm_profiles AS p ON p.osm_id = a.target_id
WHERE a.action_type = 'CITIZEN_ID_SEARCH'
  AND date(a.created_at_utc, '+7 hours') >= date('now', '+7 hours', '-30 days')
ORDER BY a.created_at_utc DESC;"
```

Only searches with all 13 digits are recorded, from the list and from exports, and never with the digits. Finding the same volunteer again within 10 minutes of a recorded search adds no new row. Every search that finds nobody adds one, so many of them from one operator in a short time can mean guessing. "Nobody found" applies to the filters in use: the volunteer may exist outside them. Changing a filter or page, saving a `Tracking Note`, or reopening the list after a `Manual Sync` or a few minutes away can repeat the current search and add a row.

**History of a `Manual Sync` run** (replace `<RUN_ID>` with the run ID shown on the `Manual Sync` page):

```bash
npx wrangler d1 execute thaiphc-portal-db-prod --remote --command "
SELECT datetime(created_at_utc, '+7 hours') AS happened_at_th,
       action_type,
       actor_email,
       json_extract(metadata_json, '$.startedByEmail') AS started_by,
       json_extract(metadata_json, '$.outcome') AS takeover_outcome,
       json_extract(metadata_json, '$.errorCode') AS error_code,
       json_extract(metadata_json, '$.processedCount') AS processed,
       json_extract(metadata_json, '$.totalQueued') AS queued
FROM audit_logs
WHERE target_id = '<RUN_ID>'
  AND action_type LIKE 'SYNC_%'
ORDER BY id;"
```

To list the pauses, failures and takeovers of every run instead, add `target_id` to the selected columns and replace the `WHERE` conditions with `action_type IN ('SYNC_PAUSE', 'SYNC_AUTO_PAUSE', 'SYNC_FAIL', 'SYNC_TAKEOVER')`.

| `action_type` | Meaning | `actor_email` |
|---|---|---|
| `SYNC_START` | The run was planned, or its failed items were queued again | who did it |
| `SYNC_PAUSE` | An operator paused the run | who paused it |
| `SYNC_AUTO_PAUSE` | The portal paused the run itself because signing in to ThaiPHC failed, or because the new session could not be stored (`error_code` is `AUTH_UNEXPECTED_ERROR`), before or while it was fetching profiles. The volunteers of that step stay in the `Sync Queue` and are fetched again on resume | who was running it, **not** someone who chose to pause |
| `SYNC_TAKEOVER` | Someone continued, retried or ended a run that had been silent for 15 minutes or more. `takeover_outcome` is `CONTINUED`, `RETRIED` (its failed items were queued again) or `EXPIRED` (it was ended so that another run could go ahead, or because its planning never finished) | who took over, which can be the operator who started it |
| `SYNC_FAIL` | The run ended without finishing | who started the run, even if someone else's action ended it |
| `SYNC_COMPLETE` | The run finished; some volunteers may still have failed | who ran the last step, or who planned the run if nothing needed updating |

A run that fails while it is being planned has `SYNC_FAIL` and no `SYNC_START`. A run paused while it is being planned stays paused, and its `SYNC_PAUSE` comes before its `SYNC_START`. An expired run has both `SYNC_TAKEOVER` and `SYNC_FAIL`. Resuming a paused run adds no row of its own, and pausing a silent run adds only `SYNC_PAUSE`. Pauses, failures and takeovers from before these events were released were not recorded.

**Every version of the `Tracking Note` entries on a given `Volunteer Profile`** (replace `<OSM_CODE>` as above; the row with `is_current` 1 is the one on screen):

```bash
npx wrangler d1 execute thaiphc-portal-db-prod --remote --command "
SELECT v.note_id,
       datetime(v.saved_at_utc, '+7 hours') AS saved_at_th,
       v.author_email AS saved_by,
       v.follow_up_status,
       v.note_text,
       v.is_current
FROM (
  SELECT note_id, osm_id, id AS version_id, saved_at_utc, author_email,
         follow_up_status, note_text, 0 AS is_current
  FROM tracking_note_versions
  UNION ALL
  SELECT id, osm_id, NULL, updated_at_utc, author_email, follow_up_status, note_text, 1
  FROM tracking_notes
) AS v
JOIN osm_profiles AS p ON p.osm_id = v.osm_id
WHERE p.osm_code = '<OSM_CODE>'
ORDER BY v.note_id, v.is_current, v.version_id;"
```

The result shows note text in full, which can include personal data. `saved_by` is the operator who saved that version, so the first row of a note normally names its original author. The exception is a note edited before migration `0006`: its earlier text and author were already lost, so its first row names whoever had edited it last by then. These are the notes whose `original_author_email` in `tracking_notes` is empty. Earlier versions are protected and kept in the same way as audit rows.

**Every `Retirement Reason` recorded for a given `Volunteer Profile`** (replace `<OSM_CODE>` as above; the last row of the open retirement, whose `ended_at_utc` is empty, is the one on screen):

```bash
npx wrangler d1 execute thaiphc-portal-db-prod --remote --command "
SELECT vr.id AS retirement_id,
       datetime(vr.detected_at_utc, '+7 hours') AS detected_at_th,
       vr.ended_at_utc,
       datetime(rr.recorded_at_utc, '+7 hours') AS recorded_at_th,
       rr.recorded_by_email,
       rr.reason_code
FROM volunteer_retirements AS vr
JOIN osm_profiles AS p ON p.osm_id = vr.osm_id
LEFT JOIN retirement_reasons AS rr ON rr.retirement_id = vr.id
WHERE p.osm_code = '<OSM_CODE>'
ORDER BY vr.id, rr.id;"
```

---

## 8. Workers Logs

Refused sign-ins are in Workers Logs, not in `audit_logs`, because there is no verified `District Operator` to name. Cloudflare keeps Workers Logs for up to 7 days. Only the Cloudflare account can read them.

Open the Cloudflare dashboard → **Workers & Pages → Observability** and choose the Worker: `thaiphc-staging` or `thaiphc`. The settings are in `wrangler.jsonc` and take effect on the next deployment. Do not change them in the dashboard, because the next deployment replaces them.

### 8.1 Refused Sign-Ins

Search for `event = "SIGN_IN_REFUSED"`. Each entry has a `reason`:

| `reason` | Meaning | What to do |
|---|---|---|
| `ACCESS_CONFIG_MISSING`, `ACCESS_CONFIG_INVALID` | `CF_ACCESS_TEAM_DOMAIN` or `CF_ACCESS_AUD` is not set, or the team domain is not a valid `https://` address. Nobody can sign in. | Set the secrets again (Section 3.4 or 4.3). |
| `ACCESS_KEYS_UNAVAILABLE` | The Worker could not load the team's signing keys. | If it continues, check `CF_ACCESS_TEAM_DOMAIN` and Cloudflare status. |
| `ACCESS_JWT_MISSING` | The request did not pass through Cloudflare Access. | Check that the Access application covers this hostname. |
| `ACCESS_JWT_EXPIRED` | The session ended. | Nothing, unless there are many. |
| `ACCESS_JWT_WRONG_AUDIENCE`, `ACCESS_JWT_WRONG_ISSUER` | The token is for another Access application or team. | If every operator is refused, check `CF_ACCESS_AUD` and `CF_ACCESS_TEAM_DOMAIN`. |
| `ACCESS_JWT_UNKNOWN_KEY`, `ACCESS_JWT_BAD_SIGNATURE`, `ACCESS_JWT_MALFORMED` | The token was not issued by this team, or was changed. | If every operator is refused, check `CF_ACCESS_TEAM_DOMAIN`. Otherwise treat it as possible misuse. |
| `ACCESS_JWT_WITHOUT_EMAIL` | The token is genuine but names no email, for example a service token. | Check the Access policy for anything other than named emails. |
| `ACCESS_JWT_INVALID` | Any other failed check, for example a token that is not valid yet. | Look at the time and number of entries. |
| `LOCAL_DEV_AUTH_FORBIDDEN`, `LOCAL_DEV_AUTH_INVALID_CONFIG` | Local development sign-in is switched on or set up wrongly. | On Staging or Production, remove `LOCAL_DEV_AUTH_ENABLED` and `LOCAL_DEV_OPERATOR_EMAIL`. |

One page can send several requests, so several entries can come from one visit. A person whom Cloudflare Access itself stops, such as one with an email that is not allowed or a wrong PIN, never reaches the Worker. Those attempts are in the Cloudflare Access authentication logs, not here.

### 8.2 Confirm on Staging That No Search Text Is Logged

Do this after the first Staging deployment with these settings, and again whenever `observability` in `wrangler.jsonc` changes. Use only the made-up text below, never a real name or citizen ID.

1. Sign in to Staging, open the volunteer list, and search for `ทดสอบล็อก`, then for `zzlogcheck`, then for `1540600000011`. Nobody needs to be found.
2. In **Observability**, choose `thaiphc-staging` and the last 15 minutes. Find the `GET` entries for `/api/volunteers`. **There must be at least three.** With no entries the check proves nothing: wait a minute and refresh.
3. Open each entry. The URL must end at `/api/volunteers`, with no `?` or anything after it. No other field, such as `search`, may show the query.
4. Search all fields for `zzlogcheck`, for `1540600000011`, for `ทดสอบล็อก`, and for `%E0%B8%97%E0%B8%94%E0%B8%AA%E0%B8%AD%E0%B8%9A`, which is how a URL writes `ทดสอบ`. Each must find nothing.
5. Clear the search box, choose one subdistrict, and download a `Safe Handoff Export`. (An export needs at least one volunteer, so the made-up text cannot be used here.) Its `POST` entry must end at `/api/export/volunteers`, with no `?`. The portal always sends `?mode=…` there, so this shows that the query was removed.
6. In any of these entries, confirm that the request headers `cf-access-jwt-assertion`, `cf-access-authenticated-user-email` and `cookie` show `REDACTED` or are absent. Cloudflare hides them by header name; the portal has no setting for it.

If any search text, token or operator email appears, do not release to Production. Record in the ticket only which field showed it, not a copy of the entry.

### 8.3 What the Logs Still Hold

- Each request entry keeps the path, time, status and request headers. Cloudflare hides sign-in headers and cookies, but the operator's IP address stays, and the path of a `Volunteer Profile` contains its `osm_id`. Do not paste entries into Git, tickets or chat.
- The Cloudflare documentation describes query string removal for stored logs and traces, not for live logs. Treat `npx wrangler tail` and the dashboard's **Live** view as able to show search text, and do not save their output.
