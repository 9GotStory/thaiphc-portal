# SDLC & Environment Promotion Workflow — ThaiPHC Portal

This document defines the mandatory operational **Dev → Staging → Production** environment promotion, UAT sign-off, release tagging, and rollback workflow for **`thaiphc-portal`** (`9GotStory/thaiphc-portal`) on Cloudflare Workers + Cloudflare D1.

- **Agent Execution & Frontend Design Workflow (Layer 3):** See [docs/agent-workflow.md](./agent-workflow.md) for task-proportional discovery, TDD at Seam 1/2, the 3-Tier UI Overlay + Mandatory PO Design Approval Gate, PDPA Artifact Policy, and Two-Axis `/code-review`.
- **Issue Tracking (`9GotStory/thaiphc-portal`):** Active specs and vertical-slice tickets live in GitHub Issues (`--repo 9GotStory/thaiphc-portal`); see [docs/agents/issue-tracker.md](./agents/issue-tracker.md) (`.scratch/` is strictly Offline Fallback only).

---

## 1. Environment Matrix

| Stage | Branch / Ref | Runtime / URL | D1 Database | `APP_ENV` | `GATE0_PROBE_ENABLED` | Auth Mode |
| --- | --- | --- | --- | --- | --- | --- |
| **Dev (Local)** | `feat/<slug>`, `fix/<slug>`, `docs/<slug>`, `chore/<slug>` | `http://localhost:5173` / `wrangler dev` | Local Miniflare D1 (`npm run db:migrate:local`) | `local` | `true` (optional) | Local-dev bypass allowed **only** on loopback + `APP_ENV=local` without Access vars |
| **Staging** | `feat/<slug>`, `fix/<slug>` (UAT candidate) | `https://thaiphc-staging.9tk.workers.dev` (`thaiphc-staging`) | `thaiphc-d1-portal-db-staging` | `staging` | `true` | Cloudflare Access Email OTP (Staging AUD) |
| **Production** | `main` + SemVer tag (`vX.Y.Z`) | `https://thaiphc.9tk.workers.dev` (`thaiphc`) | `thaiphc-portal-db-prod` | `production` | `false` (hard-locked) | Cloudflare Access Email OTP (Production AUD, separate app) |

### Isolation Invariants (Non-Negotiable)

- **Zero Cross-Environment Sharing:** Production and Staging never share a D1 database, Cloudflare Access Application/AUD, or `SYNC_SESSION_ENC_KEY`.
- **Zero Upstream Writes (`ADR-0002`):** ThaiPHC egress is strictly read-only across all environments.
- **Zero Auto-Deletion:** Disappeared volunteers transition to `MISSING_IN_SOURCE`, or to `RETIRED` when ThaiPHC lists them as retired; D1 rows and `tracking_notes` are never dropped on deploy or rollback.
- **Project Isolation (`ADR-0001`):** `thaiphc-portal/` is independent from `thaiphc-data-connector/` (GAS + Google Sheets). Changes here must never alter `thaiphc-data-connector/`.

---

## 2. Environment Promotion Pipeline (`dev` → `staging` → `production`)

Follow [docs/agent-workflow.md](./agent-workflow.md) and [docs/agents/issue-tracker.md](./agents/issue-tracker.md) for task-proportional discovery, GitHub Issue slicing, TDD, UI Tier / PO Design Approval, and Two-Axis `/code-review`. Every candidate change must satisfy the promotion readiness gates below before advancing to Staging and Production:

### Stage 1 — Local Branch, Migrations & Promotion Readiness (`dev`)

1. **Create a fresh working branch from clean `main` (One Issue per Session):**
   ```bash
   git checkout main && git pull --ff-only
   git checkout -b feat/<slug>   # or fix/<slug>, docs/<slug>, chore/<slug>
   ```
   Never develop new features or untested fixes directly on `main`.
2. **Apply forward-only D1 schema migrations locally (when schema changes are included):**
   - Add a **new sequential SQL file** in `migrations/` (`0009_*.sql`, etc.) — **never edit already-applied migration files** (`0001`–`0008`).
   - Test locally against Miniflare D1 with `npm run db:migrate:local`.
3. **Pass the Offline Verification Gate & Two-Axis `/code-review`:**
   - Run the full offline verification gate on **Node.js 26 (`>=26 <27`)**:
     ```bash
     npm run check
     ```
     (`typecheck` + `lint` + `format:check` + Seam 1 Worker/Miniflare D1 & Seam 2 React/`PortalApiClient`/`.xlsx` Vitest suites + `vite build`).
   - Complete **Two-Axis `/code-review`** (Standards + Spec) against `main` per [docs/agent-workflow.md](./agent-workflow.md) and resolve all blocking findings before promoting to Staging or merging.
   - Commit clean, atomic, issue-scoped changes to the working branch.

### Continuous Integration (every pull request and every push to `main`)

[.github/workflows/ci.yml](../.github/workflows/ci.yml) runs three jobs on GitHub Actions. It uses no secrets and no Cloudflare credentials, and it never deploys. It repeats the local gate on a clean machine; it does not replace it.

| Job | Fails when |
| --- | --- |
| **Check gate** | `npm ci` or `npm run check` fails on the Node.js version in `package.json` |
| **Dependency audit** | A **high** or **critical** advisory has a fix that `npm audit fix` can apply, or no audit report is returned |
| **Secret scan** | `gitleaks` finds a secret in any commit reachable from the checked-out one, or in the files |

- **Why the audit does not fail on everything:** a run that fails on an advisory with no compatible fix would block all work, including unrelated fixes. Those advisories, and all moderate and low ones, appear as warnings on the run. If a warning concerns a production dependency (`npm audit --omit=dev`), open an issue for it.
- **Never use `npm audit fix --force`:** it downgrades ExcelJS to `1.7.0`.
- **After changing dependencies, run `npm ci` before `npm run check`:** `tsc -b` keeps its cache in `node_modules/.tmp`, and can pass on the old types until `npm ci` clears it.
- **`write-excel-file` is pinned to one exact version:** it writes the exports, and its patch releases have changed the types and the cell output. Update it on its own, and compare every cell of the exported workbooks before and after.
- **Dependabot** ([.github/dependabot.yml](../.github/dependabot.yml)) opens weekly pull requests for npm and GitHub Actions. It does not update the `gitleaks` version in the workflow; change the version and checksum there together.
- **Required before merge:** the Product Owner turns this on in the repository settings. Until then a failing run is shown but does not stop a merge.

### Stage 2 — Staging Promotion & UAT (`staging`)

*(Governance/documentation-only changes do not require Staging or Production deployment unless explicitly requested by the operator.)*

1. **Apply any new SQL migrations to Staging D1 first** (before `0005_protect_audit_logs.sql`, take the backup in [Runbook Section 3.6](./deployment-runbook.md)):
   ```bash
   npm run db:migrate:staging
   npx wrangler d1 migrations list thaiphc-d1-portal-db-staging --env staging --remote
   ```
2. **Deploy the branch to Staging** (`SYNC_SESSION_ENC_KEY` must be a valid 32-byte Base64 key first, see [Runbook Section 3.4](./deployment-runbook.md)):
   ```bash
   npm run deploy:staging
   ```
3. **Execute Staging UAT on `https://thaiphc-staging.9tk.workers.dev`:**
   - Verify with real Cloudflare Access Email OTP and real read-only ThaiPHC egress.
   - For UI/layout changes, verify responsive viewports (`1440px`, `768px`, `375px`) and zero console errors / zero browser storage PII leaks.
   - Spot-check Staging D1 `audit_logs` and confirm `sync_sessions` count returns to `0` after sync completion.
   - Fix any UAT issues on the branch, re-run `npm run check`, and re-deploy to Staging until UAT passes cleanly.

### Stage 3 — Production Promotion (`production`)

> **Hard Gate:** Production deployment requires **explicit approval** from the responsible Song district operator. Passing tests or Staging UAT alone does **not** authorize deploying to Production.

1. **Merge approved branch to `main` and push:**
   - Merge the UAT-approved branch into `main` (PR or clean merge commit).
   - Confirm clean working tree on `main` and re-run `npm run check`.
2. **Apply any new SQL migrations to Production D1 first (if added in this release).** Before `0005_protect_audit_logs.sql`, take the backup in [Runbook Section 3.6](./deployment-runbook.md):
   ```bash
   npm run db:migrate:prod
   npx wrangler d1 migrations list thaiphc-portal-db-prod --remote
   ```
3. **Deploy Production Worker from `main`** (`SYNC_SESSION_ENC_KEY` must be a valid 32-byte Base64 key first, see [Runbook Section 3.4](./deployment-runbook.md); changing it needs explicit approval):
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
  Rolling back Worker code preserves all D1 tables, `osm_profiles`, `quality_defects`, `tracking_notes`, and `audit_logs`. Pause a `RUNNING` `Manual Sync` first; [Runbook Section 6](./deployment-runbook.md) explains why and what to do about secrets.
- **Forward-Only D1 Migrations:** Never drop or destructively alter production columns during a hotfix rollback; keep schema migrations additive and backwards-compatible with the previous Worker version whenever possible.
- **Hotfix Branch Flow:** Branch `fix/<incident-slug>` from `main` → reproduce with a failing regression test per [docs/agent-workflow.md](./agent-workflow.md) → pass `npm run check` → verify on `staging` → merge to `main` → obtain explicit Production approval → deploy `production` → tag `vX.Y.(Z+1)`.

---

## 4. Security & Secrets Hygiene

- Never commit `.dev.vars`, ThaiPHC credentials, `CF_ACCESS_AUD`, `SYNC_SESSION_ENC_KEY`, JWTs, or unmasked volunteer PII to Git, PR descriptions, tickets, or chat logs.
- Rotate or update secrets strictly via `npx wrangler secret put <KEY> --env=""` (Production) or `--env staging` (Staging).
- Detailed provisioning, Cloudflare Access setup, and UAT checklists live in [docs/deployment-runbook.md](./deployment-runbook.md).
