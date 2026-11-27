# SDLC & Environment Promotion Workflow — ThaiPHC Portal

This document defines the mandatory Software Development Life Cycle (SDLC) for **`thaiphc-portal`** (`9GotStory/thaiphc-portal`), combining the **Matt Pocock Skills Workflow** with strict **Dev → Staging → Production** environment promotion on Cloudflare Workers + Cloudflare D1.

---

## 1. Environment Matrix

| Stage | Branch / Ref | Runtime / URL | D1 Database | `APP_ENV` | `GATE0_PROBE_ENABLED` | Auth Mode |
|---|---|---|---|---|---|---|
| **Dev (Local)** | `feat/<slug>`, `fix/<slug>` | `http://localhost:5173` / `wrangler dev` | Local Miniflare D1 (`npm run db:migrate:local`) | `local` | `true` (optional) | Local-dev bypass allowed **only** on loopback + `APP_ENV=local` without Access vars |
| **Staging** | `feat/<slug>`, `fix/<slug>` (UAT candidate) | `https://thaiphc-staging.9tk.workers.dev` (`thaiphc-staging`) | `thaiphc-d1-portal-db-staging` | `staging` | `true` | Cloudflare Access Email OTP (Staging AUD) |
| **Production** | `main` + SemVer tag (`vX.Y.Z`) | `https://thaiphc.9tk.workers.dev` (`thaiphc`) | `thaiphc-portal-db-prod` | `production` | `false` (hard-locked) | Cloudflare Access Email OTP (Production AUD, separate app) |

### Isolation Invariants (Non-Negotiable)
- **Zero Cross-Environment Sharing:** Production and Staging never share a D1 database, Cloudflare Access Application/AUD, or `SYNC_SESSION_ENC_KEY`.
- **Zero Upstream Writes (`ADR-0002`):** ThaiPHC egress is strictly read-only across all environments.
- **Zero Auto-Deletion:** Disappeared volunteers transition to `MISSING_IN_SOURCE`; D1 rows and `tracking_notes` are never dropped on deploy or rollback.
- **Project Isolation (`ADR-0001`):** `thaiphc-portal/` is independent from `thaiphc-data-connector/` (GAS + Google Sheets). Changes here must never alter `thaiphc-data-connector/`.

---

## 2. End-to-End Workflow (Matt Pocock Skills + SDLC Gates)

Every feature, enhancement, or bugfix follows this exact sequence:

### Phase 1 — Discovery, Domain Modeling & Spec (Pre-Code)
1. **Align on requirements & domain language (`/grill-with-docs`):**
   - Run `/grill-with-docs` (invokes `grilling` + `domain-modeling`) to stress-test edge cases, security/PDPA implications, and design choices before writing code.
   - Update [GLOSSARY.md](../GLOSSARY.md) whenever new domain terms are introduced, and record architectural decisions in `docs/adr/` (never silently contradict an existing ADR).
2. **Synthesize the spec (`/to-spec`):**
   - Produce `.scratch/<feature-slug>/spec.md` with Problem Statement, Solution, User Stories, Implementation Decisions, Testing Decisions, and Out of Scope.
   - Agree on the **highest testing seams** before coding:
     - **Seam 1 (Backend):** Hono Worker + real Miniflare D1 migrations + mocked upstream `fetch` (`tests/worker/`).
     - **Seam 2 (Frontend):** React UI + `PortalApiClient` mock + real client-side `.xlsx` generation (`tests/web/`).
3. **Slice into vertical tracer-bullet tickets (`/to-tickets`):**
   - Break the spec into numbered vertical-slice tickets under `.scratch/<feature-slug>/issues/<NN>-<slug>.md` with explicit `Blocked by:` edges and `Status: ready-for-agent`.
   - Prefer narrow end-to-end slices (schema + API + UI + tests) over horizontal layer slices. Use expand-contract only for wide mechanical refactors.

### Phase 2 — Local Development (`dev`)
1. **Create a working branch from `main`:**
   ```bash
   git checkout main && git pull --ff-only
   git checkout -b feat/<slug>   # or fix/<slug>
   ```
   Never develop new features or untested fixes directly on `main`.
2. **Implement ticket-by-ticket (`/implement` + `/tdd`):**
   - Pick an unblocked frontier ticket, state its title, and implement using **TDD (`tdd`)** (red → green → refactor) at the pre-agreed seams.
   - For hard bugs or performance regressions, run **`/diagnosing-bugs`** first (reproduce → isolate → root cause → write failing regression test → fix).
   - For module interface improvements, use **`/codebase-design`**.
   - If schema changes are needed, add a **new sequential SQL file** in `migrations/` (`0005_*.sql`, etc.) — **never edit already-applied migration files**. Test locally with `npm run db:migrate:local`.
3. **Verify locally & run two-axis code review (`/code-review`):**
   - Run the full verification gate:
     ```bash
     npm run check
     ```
     (`typecheck` + `eslint` + `prettier --check` + all Worker/Web Vitest suites + `vite build` on Node.js 26).
   - Run **`/code-review`** against `main` (parallel **Standards** + **Spec** review sub-agents) and resolve blocking findings before promoting to Staging.
   - Commit clean, atomic changes to the feature/fix branch.

### Phase 3 — Staging Promotion & UAT (`staging`)
1. **Apply any new SQL migrations to Staging D1 first:**
   ```bash
   npm run db:migrate:staging
   npx wrangler d1 migrations list thaiphc-d1-portal-db-staging --env staging --remote
   ```
2. **Deploy the branch to Staging:**
   ```bash
   npm run deploy:staging
   ```
3. **Execute Staging UAT on `https://thaiphc-staging.9tk.workers.dev`:**
   - Verify with real Cloudflare Access Email OTP and real read-only ThaiPHC egress.
   - For UI/layout changes, verify responsive viewports (`1440px`, `768px`, `375px`) and zero console errors / zero browser storage PII leaks.
   - Spot-check Staging D1 `audit_logs` and confirm `sync_sessions` count returns to `0` after sync completion.
   - Fix any UAT issues on the branch, re-run `npm run check`, and re-deploy to Staging until UAT passes cleanly.

### Phase 4 — Production Promotion (`production`)
> **Hard Gate:** Production deployment requires **explicit approval** from the responsible Song district operator. Passing tests or Staging UAT alone does **not** authorize deploying to Production.

1. **Merge approved branch to `main` and push:**
   - Merge the UAT-approved branch into `main` (PR or clean merge commit).
   - Confirm clean working tree on `main` and re-run `npm run check`.
2. **Apply any new SQL migrations to Production D1 first (if added in this release):**
   ```bash
   npm run db:migrate:prod
   npx wrangler d1 migrations list thaiphc-portal-db-prod --remote
   ```
3. **Deploy Production Worker from `main`:**
   ```bash
   npm run deploy:prod
   ```
4. **Tag the release (SemVer) and push to GitHub:**
   ```bash
   git tag -a vX.Y.Z -m "Release vX.Y.Z — <short summary>"
   git push origin main --follow-tags
   ```
   - `PATCH` (`v1.0.x`): bugfixes / copy / minor export fixes with no breaking schema change.
   - `MINOR` (`v1.x.0`): backwards-compatible features, new quality rules, new filters, additive migrations.
   - `MAJOR` (`vX.0.0`): breaking API/schema or major architectural changes.
5. **Post-Deploy Production Smoke Check:**
   - Unauthenticated `curl -i https://thaiphc.9tk.workers.dev/api/me` must fail closed (`401 MISSING_ACCESS_JWT` or Cloudflare Access `302`, never `200`).
   - Sign in via Production Email OTP, confirm `PRODUCTION` badge, confirm Gate 0 panel is hidden (`403 GATE0_PROBE_DISABLED`), and verify the changed flow works cleanly.

---

## 3. Hotfix & Emergency Rollback Rules

- **Worker Rollback (fast, zero data loss):**
  ```bash
  npx wrangler deployments list --env=""
  npx wrangler rollback <version-id> --env=""
  ```
  Rolling back Worker code preserves all D1 tables, `osm_profiles`, `quality_defects`, `tracking_notes`, and `audit_logs`.
- **Forward-Only D1 Migrations:** Never drop or destructively alter production columns during a hotfix rollback; keep schema migrations additive and backwards-compatible with the previous Worker version whenever possible.
- **Hotfix Branch Flow:** Branch `fix/<incident-slug>` from `main` → reproduce with regression test (`/diagnosing-bugs` + `/tdd`) → verify on `staging` → merge to `main` → deploy `production` → tag `vX.Y.(Z+1)`.

---

## 4. Security & Secrets Hygiene

- Never commit `.dev.vars`, ThaiPHC credentials, `CF_ACCESS_AUD`, `SYNC_SESSION_ENC_KEY`, JWTs, or unmasked volunteer PII to Git, PR descriptions, tickets, or chat logs.
- Rotate or update secrets strictly via `npx wrangler secret put <KEY> --env=""` (Production) or `--env staging` (Staging).
- Detailed provisioning, Cloudflare Access setup, and UAT checklists live in [docs/deployment-runbook.md](./deployment-runbook.md).
