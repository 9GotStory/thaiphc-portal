# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary users — `District Operator` (เจ้าหน้าที่ สสอ.สอง):** Authorized Song District Public Health Office staff authenticated via Cloudflare Access Email OTP (up to 50 whitelisted emails). All `District Operator`s hold equal permissions to inspect `Volunteer Profile`s, trigger `Manual Sync` runs, record `Tracking Note`s, and generate exports.
- **Downstream handoff recipients (non-portal users) — Subdistrict health facilities (`รพ.สต.`):** Receive `Safe Handoff Export` `.xlsx` workbooks from `District Operator`s to correct defective records upstream in `ThaiPHC`. They do not have direct portal accounts.
- **Scope boundary:** Confirmed strictly for Song District (`Geographic Scope (54 / 5406)`) and `District Operator` users only.

## Product Purpose

`ThaiPHC Portal` is a read-only data quality audit web portal for active approved Village Health Volunteers (อสม., ~1,571 volunteers) across Phrae province (`54`) / Song district (`5406`) — 8 subdistricts (`540601`–`540608`) and 85 villages. It synchronizes complete six-section `Volunteer Profile` records and 11 `Profile Lookup` catalogs from `ThaiPHC` into Cloudflare D1 to automatically detect missing, placeholder, malformed, or cross-sectionally inconsistent data.

Success for `District Operator`s means rapidly identifying and resolving `Critical` `Quality Defect`s (particularly core identity, locality, and allowance bank-account fields) during periodic audit and allowance-readiness cycles, and handing off clean, PDPA-safe correction lists to local `รพ.สต.` facilities.

## Positioning

Unlike `ThaiPHC` (the upstream operational registry, which lacks district-wide cross-section defect auditing and local follow-up workflows) and unlike the sibling Google Apps Script `thaiphc-data-connector` (built for Google Sheets exports and report datasets), `ThaiPHC Portal` provides a dedicated relational SQL audit console on Cloudflare Workers + D1 that:

- Automatically evaluates 27 cross-section `Quality Rule`s on every `Manual Sync` and auto-resolves `Quality Defect`s when upstream `ThaiPHC` corrections are confirmed.
- Preserves previously synchronized profiles that disappear from the active approved population as `Missing in Source` for operator review rather than auto-deleting them. Those whom ThaiPHC lists as retired (พ้นสภาพ) become `Retired` instead: a `Manual Sync` moves them out of the everyday list and back by itself, with no work for operators, and stops checking the quality of their data. Volunteers who retired before the portal knew them are imported as a `Basic Record`: identity, area, health service, registration, positions, expertise and training only.
- Isolates internal `Tracking Note`s inside the portal without ever writing back to `ThaiPHC`.
- Enforces PDPA-first default PII masking, audited per-volunteer reveal, and dual-mode client-side `.xlsx` exports within Cloudflare Free Plan limits.

## Operating Context

- **Primary environment:** Office desktop and laptop web browsers during periodic data-quality audit and allowance-readiness cycles.
- **Core operational loop:**
  1. Run a `Manual Sync` (`Incremental Sync`, `Subdistrict Refresh`, or `Full Refresh`) to pull current `Volunteer Profile`s and 11 `Profile Lookup` catalogs from `ThaiPHC` in resumable 20-volunteer chunks.
  2. Review district, subdistrict, and health-service KPIs plus top missing fields on the Quality Dashboard (`/`), then drill down into filtered volunteer queues (`/volunteers`).
  3. Inspect complete six-section `Volunteer Profile` drawers (with citizen ID and bank account masked by default; explicit audited `PII_REVEAL` when needed) and record internal `Tracking Note`s for follow-up.
  4. Export `Safe Handoff Export` `.xlsx` files to share with `รพ.สต.` staff for upstream correction in `ThaiPHC`, or `Full Audit Export` workbooks strictly for internal สสอ. audits.
  5. Re-run `Manual Sync` after upstream fixes to verify corrections and auto-resolve `Quality Defect`s.
- **Coexistence:** Operates independently from sibling project `../thaiphc-data-connector/` (`ADR-0001`), which must remain untouched.

## Capabilities and Constraints

- **Implemented workspaces & routes:** Quality Dashboard (`/`), Volunteer Audit Workspace (`/volunteers`, with 6-section `Volunteer Profile` drawer), and Manual Sync Console (`/sync`, plus staging/local-only Gate 0 egress probe panel).
- **Quality evaluation:** 27 automated `Quality Rule`s (`22 Critical`, `5 Warning`) covering Thai citizen ID Mod-11 checksums, Thai phone numbers, placeholder detection, locality/health-service linkage, allowance bank eligibility, family consistency, and training history.
- **Chunked `Manual Sync`:** Two-phase (`Plan` + 20-volunteer `Step`) engine with persistent `Sync Queue`, Pause/Resume, failed-item inspector, `Retry Failed`, and D1 single-active-sync lock to stay within Cloudflare Workers Free Plan ceilings (50 subrequests / 10 ms CPU per invocation).
- **Dual-mode client-side export:** Browser-side `.xlsx` generation (`Safe Handoff Export` 1-sheet masked vs `Full Audit Export` 8-sheet or 1-sheet unmasked) preserving leading zeros and neutralizing spreadsheet formula injection.
- **Security & PDPA guardrails:**
  - Read-only upstream `ThaiPHC` boundary (allowlisted `GET` + login/refresh only; zero upstream mutation).
  - Fail-closed `/api/*` verified via Cloudflare Access RS256 JWKS (`Cf-Access-Jwt-Assertion`); no custom password login or local user table.
  - Zero PII or upstream tokens in browser storage (`localStorage`, `sessionStorage`, or portal cookies); ThaiPHC credentials remain in Cloudflare Worker Secrets with AES-256-GCM encrypted ephemeral sync sessions.
  - Append-only `audit_logs` for sync runs (starts, completions, pauses, failures, and takeovers of stalled runs), `PROFILE_VIEW`, `CITIZEN_ID_SEARCH`, `PII_REVEAL`, `NOTE_UPSERT`, `RETIREMENT_REASON_RECORD`, `EXPORT_SAFE`, and `EXPORT_FULL`. The database rejects changes and deletions, which protects the log against application bugs and operator mistakes, **not** against a Cloudflare account administrator, who can remove that protection ([ADR-0005](./docs/adr/0005-audit-log-integrity-boundary.md)).
  - Every earlier version of a `Tracking Note` is kept in `tracking_note_versions`, with the same protection and the same limit as `audit_logs`.
  - Production hard-locks: `APP_ENV="production"` and `GATE0_PROBE_ENABLED="false"` in `wrangler.jsonc`.
- **Canonical domain terminology:** Must use exact terms from `GLOSSARY.md` (`ThaiPHC`, `Geographic Scope (54 / 5406)`, `Volunteer Profile`, `Profile Lookup`, `District Operator`, `Profile View`, `Manual Sync`, `Sync Mode`, `Sync Queue`, `Missing in Source`, `Retired`, `Basic Record`, `Retirement Reason`, `Quality Rule`, `Quality Defect`, `Tracking Note`, `Safe Handoff Export`, `Full Audit Export`).
- **Primary language:** Thai (`lang="th"`) operational UI paired with canonical `GLOSSARY.md` terms and standardized status codes.

## Brand Commitments

- **Product name:** `ThaiPHC Portal` with explicit geographic scope identification (`จ.แพร่ 54 / อ.สอง 5406`).
- **Voice & terminology:** Clear Thai public-health operational copy strictly aligned to `GLOSSARY.md`.

## Evidence on Hand

- **Domain & architecture specifications:** `GLOSSARY.md`, `README.md`, `docs/adr/0001-separate-cloudflare-d1-portal-from-gas-connector.md`, `docs/adr/0002-chunked-manual-sync-and-worker-secrets-auth.md`, `docs/adr/0003-cloudflare-access-otp-and-dual-mode-pdpa-export.md`, `docs/adr/0004-global-first-multi-agent-and-frontend-design-baseline.md`, `docs/adr/0005-audit-log-integrity-boundary.md`.
- **Operational & workflow docs:** `docs/sdlc-workflow.md`, `docs/deployment-runbook.md`, `docs/gate0-staging-runbook.md`.
- **Contracts & rules source of truth:** `shared/contracts.ts` (geographic scope constants, 27 `Quality Rule` definitions, API contracts).
- **Environments:** Configured Cloudflare Workers + D1 environments for `staging` (`thaiphc-staging.9tk.workers.dev`) and `production` (`thaiphc.9tk.workers.dev`) in `wrangler.jsonc`.
- **Absences (do not fabricate):** No official MOPH or สสอ.สอง graphic logo/emblem asset is committed in this repository; no public marketing testimonials, press, pricing, or usage benchmarks beyond the ~1,571 active volunteer baseline documented in ADRs.

## Product Principles

1. **Read-Only Upstream Integrity:** Treat `ThaiPHC` as the sole authoritative registry—never write back upstream and never auto-delete `Missing in Source` or `Retired` volunteers.
2. **PDPA-First by Default:** Keep citizen IDs and bank accounts masked by default, audit every individual PII reveal, keep browser storage free of PII, and strictly separate `Safe Handoff Export` from `Full Audit Export`.
3. **Operator-Controlled Resilience:** Keep synchronization explicitly operator-initiated, resumable across network interruptions, and reliable within Cloudflare Free Plan resource ceilings.
4. **Scan-First Audit Efficiency:** Prioritize rapid detection of `Critical` allowance and core-data defects on desktop viewports so `District Operator`s can hand off accurate correction lists to `รพ.สต.` without friction.

## Accessibility & Inclusion

- Thai-language primary document (`lang="th"`) with keyboard skip-to-content navigation, focus-trapped dialogs/drawers, and `prefers-reduced-motion` support already established in the application.
- Existing codebase conventions target WCAG 2.1 AA contrast and redundant status cues (combining text/Thai label, icon, and status code rather than relying on color alone).
