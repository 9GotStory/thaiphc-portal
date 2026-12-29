# Agent Rules — ThaiPHC Portal (`thaiphc-portal`)

Canonical Layer 2 project rules for the Song District (`Geographic Scope (54 / 5406)`) `Volunteer Profile` data quality audit portal (`9GotStory/thaiphc-portal`), built with React 19 + TypeScript + Tailwind CSS v4 + TanStack Query on Cloudflare Workers (Hono) + Cloudflare D1.

## Domain Documentation

- Read [GLOSSARY.md](./GLOSSARY.md), relevant ADRs under [docs/adr/](./docs/adr/) (`0001`–`0005`), [DESIGN.md](./DESIGN.md), workspace screen specs under [docs/design/](./docs/design/), and [PRODUCT.md](./PRODUCT.md) before planning or editing code.
- Use exact `GLOSSARY.md` vocabulary (`ThaiPHC`, `Geographic Scope (54 / 5406)`, `Volunteer Profile`, `Profile Lookup`, `District Operator`, `Profile View`, `Manual Sync`, `Sync Mode`, `Sync Queue`, `Missing in Source`, `Retired`, `Basic Record`, `Retirement Reason`, `Quality Rule`, `Quality Defect`, `Tracking Note`, `Safe Handoff Export`, `Full Audit Export`) and avoid `_Avoid_` synonyms.
- Flag any conflict with existing ADRs (`0001`–`0005`) explicitly instead of silently overriding them.

## Repository Map

- `src/` — React 19 SPA (`api/`, `components/`, `lib/`, Tailwind CSS v4, TanStack Query, and client-side `.xlsx` export generation via `write-excel-file`).
- `public/` — Files copied into the build unchanged: `_headers`, the security headers that Cloudflare adds to the portal pages.
- `worker/` — Cloudflare Worker Hono API (`app.ts`, `env.ts`, `auth/`, `audit/`, `dashboard/`, `gate0/`, `http/`, `logging/`, `privacy/`, `quality/`, `sync/`, `upstream/`, `volunteers/`).
- `shared/` — Runtime-agnostic API contracts and domain types (`contracts.ts`) and the detection of citizen IDs and bank accounts in free text (`sensitive-numbers.ts`).
- `migrations/` — Forward-only Cloudflare D1 SQL migrations (`0001_*.sql`–`0008_*.sql`).
- `tests/` — Seam 1 Worker + Miniflare D1 suites (`tests/worker/`) and Seam 2 React UI + `PortalApiClient` + `.xlsx` suites (`tests/web/`).
- `.github/` — CI workflow (`workflows/ci.yml`: check gate, dependency audit, secret scan), Dependabot, and the PR template. See [docs/sdlc-workflow.md](./docs/sdlc-workflow.md).
- `docs/` — ADRs ([docs/adr/](./docs/adr/)), workspace screen specs ([docs/design/](./docs/design/)), repository agent metadata ([docs/agents/](./docs/agents/)), read-on-demand execution workflow ([docs/agent-workflow.md](./docs/agent-workflow.md)), SDLC & environment promotion ([docs/sdlc-workflow.md](./docs/sdlc-workflow.md)), and operational runbooks ([docs/deployment-runbook.md](./docs/deployment-runbook.md), [docs/gate0-staging-runbook.md](./docs/gate0-staging-runbook.md)).

## Quick Routing

- **Task-proportional execution & Frontend Design Overlay (Layer 3):** Read [docs/agent-workflow.md](./docs/agent-workflow.md) on demand for the 6-task Proportional Discovery Matrix, Non-Negotiable ThaiPHC Delivery Invariants, impact-driven UI Tier `None / 1 / 2 / 3` selection (skip UI tools on non-UI work; require explicit PO Design Approval before new UI surfaces, major redesigns, or deviations from `DESIGN.md`), Advisory-only Global Design Hooks, Cross-Agent Skill Compatibility, PDPA Artifact Policy, Graceful Degradation, and optional host-level Global Skills bootstrap.
- **Dev → Staging → Production promotion & rollback:** Read [docs/sdlc-workflow.md](./docs/sdlc-workflow.md) (and [docs/deployment-runbook.md](./docs/deployment-runbook.md)) for environment isolation, D1 migrations, Staging UAT sign-off, the Production Go-Live Hard Gate, SemVer release tagging, hotfix flow, and emergency rollback.

## Hard Guardrails

- **Single instruction source & Claude adapter contract:** `AGENTS.md` is the canonical single source of truth for Project Rules across **Claude Code**, **Codex CLI**, and **Antigravity**; [CLAUDE.md](./CLAUDE.md) must remain strictly a single-line `@AGENTS.md` import. Whenever `setup-matt-pocock-skills` or rule updates run, they **must edit only `AGENTS.md` and `docs/agents/` — never `CLAUDE.md`**.
- **Global-First / Zero-Bundled Skills invariant:** Rely on host-level Global Skills rather than bundling `.agents/skills/`, `.claude/skills/`, `skills-lock.json`, project hooks, or vendor directories inside the repository.
- **Non-Negotiable ThaiPHC Safety Guardrails:**
  - Never deploy to Production, mutate Production D1, or modify Production secrets without explicit user approval.
  - Never print, log, or commit raw ThaiPHC credentials, `CF_ACCESS_AUD`, `SYNC_SESSION_ENC_KEY`, JWTs, or unmasked PII.
  - Keep `APP_ENV="production"` and `GATE0_PROBE_ENABLED="false"` on the top-level Production environment in [wrangler.jsonc](./wrangler.jsonc).
  - Preserve strictly read-only upstream `ThaiPHC` egress ([ADR-0002](./docs/adr/0002-chunked-manual-sync-and-worker-secrets-auth.md)) and fixed `Geographic Scope (54 / 5406)`.
  - Preserve Cloudflare Access Email OTP authentication, default UI masking, audited `PII_REVEAL` / `EXPORT_SAFE` / `EXPORT_FULL` logging, and dual-mode PDPA export ([ADR-0003](./docs/adr/0003-cloudflare-access-otp-and-dual-mode-pdpa-export.md)).
  - Never modify sibling project `../thaiphc-data-connector/` when working on `thaiphc-portal/` ([ADR-0001](./docs/adr/0001-separate-cloudflare-d1-portal-from-gas-connector.md)).

## Offline Verification Gate (Required)

Run the offline verification gate on **Node.js 26 (`>=26 <27`)** before reporting any task complete:

```bash
npm run check
```

`npm run check` runs:

1. `npm run typecheck` (`tsc -b --noEmit` across `tsconfig.app.json`, `tsconfig.worker.json`, `tsconfig.node.json`)
2. `npm run lint` (`eslint .`)
3. `npm run format:check` (`prettier --check .`)
4. `npm run test` (Vitest **Seam 1** `tests/worker/` — Hono Worker + Miniflare D1, and **Seam 2** `tests/web/` — React UI + `PortalApiClient` + real `.xlsx` generation)
5. `npm run build` (`vite build`)

All checks must pass **100% offline** with zero Cloudflare credentials, `.dev.vars`, AI agents, or Global Skills.

## Multi-Agent & Worktree Safety

- **Local D1 state** lives in `.wrangler/state` inside each git worktree so parallel agents do not collide on database state.
- **Dev server ports:** assign a unique `PORT` when running concurrent Vite or Wrangler dev servers across worktrees.
- **Browser UI checks:** use external `playwright-cli` only (with synthetic `54 / 5406` data); never add `@playwright/test` to `package.json`.
- **One Issue per Session:** implement one ticket per dedicated session on a fresh branch from `main`, verified with Two-Axis `/code-review` (Standards + Spec) against `main`.

## Database & Deployment Rules

- **Forward-only additive SQL migrations:** add new sequential SQL files in `migrations/` (`0009_*.sql`, etc.) and **never edit already-applied migrations**. The only approved exception to "additive" is the one-time `audit_logs` rebuild in [ADR-0005](./docs/adr/0005-audit-log-integrity-boundary.md). Test locally with `npm run db:migrate:local`.
- **Dev → Staging → Production promotion & rollback:** follow [docs/sdlc-workflow.md](./docs/sdlc-workflow.md) and [docs/deployment-runbook.md](./docs/deployment-runbook.md). Deploy to Production **only from clean `main`** after explicit operator Go-Live approval.

## Agent skills

### Issue tracker

Single-repo GitHub Issues on `9GotStory/thaiphc-portal` via `gh` CLI with mandatory Target Repository verification, explicit `--repo 9GotStory/thaiphc-portal`, native `--parent` / `--blocked-by` edges, and `.scratch/` strictly as Offline Fallback only. See [docs/agents/issue-tracker.md](./docs/agents/issue-tracker.md).

### Triage labels

Five canonical Matt Pocock triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`) with remote label safety (no automatic remote creation during bootstrap). See [docs/agents/triage-labels.md](./docs/agents/triage-labels.md).

### Domain docs

Single-context layout ([GLOSSARY.md](./GLOSSARY.md), [docs/adr/](./docs/adr/), [DESIGN.md](./DESIGN.md), [PRODUCT.md](./PRODUCT.md)), exact `GLOSSARY.md` vocabulary usage, and explicit ADR conflict flagging. See [docs/agents/domain.md](./docs/agents/domain.md).
