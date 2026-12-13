---
status: accepted
---

# Adopt Global-First Multi-Agent and Frontend Design Baseline

We adopt the canonical **Global-First Multi-Agent & Frontend Design Baseline** across `9GotStory/thaiphc-portal` using the **Lean Starter-Template Model**, aligned with `9GotStory/fedora-handbook` v1.3.1 (`d23232d`), `9GotStory/react-cf-d1-starter-template` (`bd288a5` / `3dea671` / `ADR-0003`), and `9GotStory/care-map-platform` (`de4098a` / `9GotStory/care-map#91` / `ADR-0042` as an existing-project adaptation reference). Governance is organized into three layers — host-level Global Rules/Skills (Layer 1), a single canonical repository [AGENTS.md](../../AGENTS.md) with a strictly single-line [CLAUDE.md](../../CLAUDE.md) (`@AGENTS.md`) adapter plus [docs/agents/](../agents/) metadata (Layer 2), and a read-on-demand execution workflow (`docs/agent-workflow.md`, separated from [docs/sdlc-workflow.md](../sdlc-workflow.md), Layer 3) — while preserving all ThaiPHC Portal application code, runtime contracts, and domain/security invariants unchanged.

## Considered Options

- **Lean Starter-Template Model with Global-First Skills (Selected):** Keeps agent skills strictly global on developer workstations (zero repository-bundled `.agents/skills/`, `.claude/skills/`, `skills-lock.json`, project hooks such as `.claude/settings.json`, custom workflow validator scripts, or architecture fitness harnesses). Eliminates cross-agent shadowing and rule drift across **Claude Code**, **Codex CLI**, and **Antigravity**, preserves a 100% offline engineering workflow, and avoids adding maintenance burden to a mature production Cloudflare Workers + D1 portal.
- **Full Care-Map Enforcement Harness (Project Hooks + PR Gate Scripts):** Adds repository-level `.claude/settings.json` hooks, `scripts/workflow/pr-gate*.ts`, and custom architecture fitness scripts. Rejected as over-engineered for a single-district portal with an established offline `npm run check` gate and Two-Axis `/code-review` discipline.
- **Keep Bundled/Ad-Hoc Docs, Tracked `.impeccable/`, and `.scratch/` Primary Tracking:** Preserves status quo but leaves `AGENTS.md` without a `CLAUDE.md` adapter, duplicates rigid workflow ceremony inside `docs/sdlc-workflow.md`, allows `.impeccable/design.json` and legacy `design-system/thaiphc-d1-portal/MASTER.md` (`ui-ux-pro-max`) to drift against `DESIGN.md`, and keeps active work untracked in `.scratch/` instead of GitHub Issues.

## Consequences

### ThaiPHC Preservations (Non-Negotiable)

- **Tooling & Offline Verification Gate:** `npm` and `npm run check` on Node.js 26 (`>=26 <27`) remain the mandatory 100% offline verification gate (`typecheck`, `lint`, `format:check`, `test`, `build`) with zero Cloudflare credentials, `.dev.vars`, AI agents, or Global Skills required; `thaiphc-portal` does not switch to `pnpm`.
- **Testing Seams & Review Discipline:** TDD at **Seam 1** (`tests/worker/`, Hono Worker + Miniflare D1) and **Seam 2** (`tests/web/`, React UI + `PortalApiClient` + real `.xlsx` generation) plus Two-Axis `/code-review` (Standards + Spec) against `main` remain mandatory.
- **Existing ADRs Intact:** Governance is amended strictly by reference without modifying [ADR-0001](./0001-separate-cloudflare-d1-portal-from-gas-connector.md) (sibling isolation from `../thaiphc-data-connector/`), [ADR-0002](./0002-chunked-manual-sync-and-worker-secrets-auth.md) (read-only two-phase chunked `Manual Sync` with Worker Secrets), or [ADR-0003](./0003-cloudflare-access-otp-and-dual-mode-pdpa-export.md) (Cloudflare Access Email OTP, default UI masking, immutable `audit_logs`, and dual-mode PDPA export).
- **Operational & Security Controls:** Dev → Staging → Production promotion, Staging UAT sign-off, the Production Go-Live Hard Gate, forward-only additive SQL `migrations/`, rollback procedures, fixed `Geographic Scope (54 / 5406)`, `Missing in Source` zero-auto-delete, and `wrangler.jsonc` locks (`APP_ENV="production"`, `GATE0_PROBE_ENABLED="false"`) remain unchanged.
- **Product, Design & Domain Authority:** Committed [PRODUCT.md](../../PRODUCT.md) and [DESIGN.md](../../DESIGN.md) remain the sole committed product and design SSOT; [GLOSSARY.md](../../GLOSSARY.md) remains strictly scoped to ThaiPHC public-health domain vocabulary rather than agent-governance terms.

### Phased Governance Alignment (Tracked under GitHub Issue `#3`)

- **Canonical Layer 2 SSOT & Metadata (Slice 1):** `AGENTS.md` is the sole Project Rules SSOT; `CLAUDE.md` remains strictly `@AGENTS.md` (setup skills and rule updates must never edit `CLAUDE.md`); `docs/agents/{issue-tracker,triage-labels,domain}.md` target single-repo GitHub Issues on `9GotStory/thaiphc-portal` with mandatory Target Repository verification and `--repo 9GotStory/thaiphc-portal`.
- **Layer 3 Workflow & SDLC Separation (Slice 2):** Read-on-demand `docs/agent-workflow.md` owns proportional discovery, the 3-Tier UI overlay (`impeccable`, `frontend-design`, `web-design-guidelines`, `playwright-cli`) with Mandatory PO Design Approval Gate, Advisory-only Global Design Hooks, Graceful Degradation, PDPA Artifact Policy, and optional Global Skills bootstrap; `docs/sdlc-workflow.md` owns Dev → Staging → Production promotion, UAT, release, and rollback without duplicating agent steps.
- **Artifact Hygiene, Legacy Retirement & Secret Scanning (Slice 3):**
  - **`.impeccable/` retirement:** Tracked `.impeccable/` files (`config.json`, `design.json`, `live/config.json`) are untracked and `.impeccable/` is ignored uniformly across `.gitignore`, `.prettierignore`, and `eslint.config.js`.
  - **Legacy `design-system/` retirement & `docs/design/` relocation:** Legacy `design-system/thaiphc-d1-portal/MASTER.md` (superseded by `DESIGN.md`, including legacy `ui-ux-pro-max` references) is retired, and the three active screen specs (`quality-dashboard.md`, `volunteer-audit.md`, `manual-sync.md`) are relocated to `docs/design/`.
  - **`.scratch/` Offline Fallback & Archive `#2`:** `.scratch/` is demoted strictly to Offline Fallback only and ignored across Git, Prettier, and ESLint; historical `v1.1.0`–`v1.2.0` `.scratch/frontend-redesign/` specs and slices remain preserved in closed GitHub archival issue `#2`.
  - **Scoped `.gitleaksignore`:** A minimal `.gitleaksignore` covers solely the 10 known deterministic synthetic `TEST_SYNC_ENC_KEY` fingerprints in `tests/worker/*.test.ts` (without modifying test or application code) so `gitleaks --redact=100` exits cleanly with zero findings.
