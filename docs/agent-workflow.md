# Execution Workflow & Frontend Design Overlay — ThaiPHC Portal

Read-on-demand **Layer 3** execution playbook for **Claude Code**, **Codex CLI**, and **Antigravity** working on `9GotStory/thaiphc-portal` (`Geographic Scope (54 / 5406)`). Skills referenced here are **supportive tools, not rigid mandatory ceremony** — scale discovery and design depth proportionally to actual scope, complexity, and risk while keeping ThaiPHC delivery and PDPA invariants intact.

- **Layer 2 Project Rules SSOT:** [AGENTS.md](../AGENTS.md) (imported by [CLAUDE.md](../CLAUDE.md) via `@AGENTS.md`).
- **Operational SDLC & Release Promotion:** [docs/sdlc-workflow.md](./sdlc-workflow.md) (`dev` → `staging` → `production`, UAT sign-off, Production Go-Live Hard Gate, SemVer tagging, and rollback).
- **Issue Tracker & Domain Metadata:** [docs/agents/issue-tracker.md](./agents/issue-tracker.md), [docs/agents/triage-labels.md](./agents/triage-labels.md), [docs/agents/domain.md](./agents/domain.md).

> **Offline Invariant:** Developing, testing, building, and passing `npm run check` on **Node.js 26 (`>=26 <27`)** require **zero** AI agents, **zero** Global Skills, **zero** Cloudflare credentials or `.dev.vars`, and **zero** network access.

---

## 1. Hybrid Proportional Discovery Matrix (6 Task Types)

Select the lightest discovery flow justified by impact, complexity, and risk. All recommended core flows rely strictly on skills active across **Claude Code**, **Codex CLI**, and **Antigravity**.

| Task Type | Scope / Risk Tier | Recommended Flow (Core Cross-Agent Skills) | Explicit Shortcuts Permitted |
| --- | --- | --- | --- |
| **New Project** | Greenfield product / major subsystem | `grill-with-docs` → `domain-modeling` → `to-spec` → `to-tickets` → `tdd` + `implement` → `code-review` → Gate | Skip `domain-modeling` only when no new domain terms or ADRs emerge |
| **New Feature** | Large / high-risk | `grill-with-docs` → `to-spec` → `to-tickets` → `tdd` + `implement` → `code-review` → Gate | Combine spec & tickets in one GitHub Issue for moderate single-PR features |
| **New Feature** | Small / low-risk | Focused `tdd` + `implement` → `code-review` → Gate | **Explicitly skip grilling, formal spec, and ticket slicing** |
| **UI Redesign** | Single or multi-surface | `grill-with-docs` → optional `to-spec`/`to-tickets` → **PO Design Approval** → UI Tier → `code-review` → Gate | Skip `to-spec`/`to-tickets` for single-surface redesigns; **never skip PO Design Approval** |
| **Bug Fix** | Localized or systemic | `diagnosing-bugs` (repro, falsifiable hypotheses, root cause) → failing regression test (`tdd`) → minimal fix → `code-review` → Gate | Skip formal spec/tickets; never skip the failing regression test (`tdd`), Two-Axis `code-review`, or `npm run check` |
| **Refactoring** | Architectural / wide | `codebase-design` → optional expand-and-contract `to-tickets` → behavior-preserving tests → `code-review` → Gate | Use `codebase-design` when reshaping module seams or deepening interfaces |
| **Refactoring** | Minor / localized | Behavior-preserving cleanup with existing Seam 1/2 tests green → `code-review` → Gate | **Explicitly skip `codebase-design`** for minor localized cleanups |
| **Maintenance** | Routine chores / docs / governance | Direct scoped execution → `code-review` → Gate | Skip grilling, specs, tickets, and UI tools unless introducing breaking or architectural change |

- **Gate** always refers to the offline **Verification Gate** (`npm run check` on Node.js 26).
- **Issue Tracking:** Publish specs and vertical-slice tickets as GitHub Issues on `9GotStory/thaiphc-portal` (`--repo 9GotStory/thaiphc-portal`) with native `--parent` / `--blocked-by` edges; implement **One Issue per Session** on a fresh branch from `main` (see [docs/agents/issue-tracker.md](./agents/issue-tracker.md)). `.scratch/` is strictly **Offline Fallback only**.

### Non-Negotiable ThaiPHC Delivery Invariants

Proportional shortcuts scale **discovery ceremony** only — they **never** relax these ThaiPHC engineering and compliance invariants:

1. **TDD at Pre-Agreed Seams (`ADR-0004`):** Implement behavior and bug fixes test-first at the highest offline seams:
   - **Seam 1 (Backend):** `tests/worker/` — Hono Worker + real Miniflare D1 migrations + mocked upstream `fetch`.
   - **Seam 2 (Frontend):** `tests/web/` — React UI + `PortalApiClient` mock + real client-side `.xlsx` generation (`write-excel-file` verified with `exceljs`).
2. **Offline Verification Gate:** `npm run check` (`typecheck` + `lint` + `format:check` + Seam 1 & Seam 2 Vitest suites + `vite build`) must exit `0` **100% offline** on Node.js 26 (`>=26 <27`).
3. **Two-Axis `/code-review` (Standards + Spec) against `main`:** Verify changes against both repository standards (`AGENTS.md`, `GLOSSARY.md`, `ADR-0001`–`0005`, `DESIGN.md`, `PRODUCT.md`) and the originating GitHub Issue acceptance criteria before merging.
4. **Synthetic-Data-Only Browser QA:** All `playwright-cli` and local UI verification sessions MUST run solely against synthetic `Geographic Scope (54 / 5406)` data — never live `ThaiPHC` volunteer records.
5. **Forward-Only Additive `migrations/`:** Add new sequential SQL files (`0005_*.sql`, etc.), **never edit already-applied migrations** (`0001`–`0004`), and verify locally with `npm run db:migrate:local`.
6. **Zero Unmasked PII & Core Safety Boundaries:** Never print, log, or commit raw ThaiPHC credentials, `CF_ACCESS_AUD`, `SYNC_SESSION_ENC_KEY`, JWTs, or unmasked citizen IDs/bank accounts; preserve read-only upstream `ThaiPHC` egress (`ADR-0002`), fixed `Geographic Scope (54 / 5406)`, `Missing in Source` preservation, Cloudflare Access Email OTP + dual-mode PDPA export (`ADR-0003`), sibling isolation from `../thaiphc-data-connector/` (`ADR-0001`), and Production locks (`APP_ENV="production"`, `GATE0_PROBE_ENABLED="false"` in `wrangler.jsonc`).

---

## 2. Impact-Driven 3-Tier Frontend Design Overlay

Frontend design rigor is **decoupled from task type**. Select **None / Tier 1 / Tier 2 / Tier 3** strictly by **UI impact, complexity, and risk** — never by task label alone (for example, a backend-only **New Feature** uses **None**, while a visual **Bug Fix** uses **Tier 1**).

| UI Tier | When to Select | Required Frontend Tools & Sequence |
| --- | --- | --- |
| **None** | Backend, Worker, D1 `migrations/`, `shared/`, docs, governance, or non-UI tasks | **Skip all frontend design skills completely.** |
| **Tier 1** | Low-impact or localized UI tweak (copy, spacing, state fix, single control) | Read [DESIGN.md](../DESIGN.md) → `impeccable` (scoped polish/fix) → targeted real-browser verification with `playwright-cli` (synthetic `54 / 5406` data). |
| **Tier 2** | Moderate-impact UI (new UI surface, component flow, or multi-state workspace change) | Read [DESIGN.md](../DESIGN.md), [PRODUCT.md](../PRODUCT.md), and workspace screen specs under [docs/design/](./design/) → **Mandatory PO Design Approval Gate** (before implementing any new UI surface or deviation from `DESIGN.md`/screen specs) → implement & craft (`impeccable`) → static audit (`web-design-guidelines`) → responsive desktop/tablet/mobile browser check (`1440px`, `768px`, `375px`) with `playwright-cli` (synthetic `54 / 5406` data). |
| **Tier 3** | High-impact UI (major multi-surface redesign or new visual direction) | `frontend-design` (creative direction) → `impeccable` (visual system & Open `DESIGN.md` Spec proposal) → **Mandatory PO Design Approval Gate** → implement → static audit (`web-design-guidelines`) → full-flow responsive desktop/tablet/mobile browser check (`1440px`, `768px`, `375px`) with `playwright-cli` (synthetic `54 / 5406` data). |

### Frontend Verification Checklist (Tier 1–3)

- **4-Tool Matrix:** Use `impeccable` (primary visual craft), `frontend-design` (Tier 3 creative direction), `web-design-guidelines` (static WCAG 2.1 AA / web standards audit), and external `playwright-cli` (real-browser DOM/layout verification; never add `@playwright/test` to `package.json`).
- **Responsive Viewports (Tier 2–3):** Verify zero horizontal overflow, zero Thai diacritic clipping (`≥12px` / `≥1.45` line-height), and intact touch targets (`min-h-11` / `44px`) across **desktop (`1440px`)**, **tablet (`768px`)**, and **mobile (`375px`)**.
- **PDPA Browser Hygiene:** Confirm zero console errors, zero unmasked PII before `PII_REVEAL`, and zero PII or tokens stored in `localStorage`, `sessionStorage`, URL parameters, or portal cookies.

---

## 3. Cross-Cutting Policies

### Mandatory PO Design Approval Gate

Before writing implementation code for any **new UI surface**, **major UI redesign**, or **deviation from [DESIGN.md](../DESIGN.md) or committed workspace screen specs**, present the proposed visual direction, layout structure, interaction flow, and `DESIGN.md` token/rule changes to the Product Owner and obtain **explicit approval first**.

### Advisory-Only Global Design Hooks

Host-level Global Design Hooks (for example, Impeccable hooks installed in a developer's global agent environment) are **advisory aids only**:

- Never treat a Global Design Hook as a quality gate.
- Never substitute a hook for `npm run check` or Two-Axis `/code-review`.
- Never duplicate or commit project-level hook configs (such as `.claude/settings.json`) inside `thaiphc-portal` (`ADR-0004` Lean Starter-Template Model).

### Cross-Agent Skill Compatibility Matrix

Shared workflows rely strictly on **Core skills active across Claude Code, Codex CLI, and Antigravity**:

| Compatibility Tier | Skills | Shared Workflow Policy |
| --- | --- | --- |
| **Core — Engineering** *(all 3 agents)* | `grill-with-docs`, `grilling`, `domain-modeling`, `to-spec`, `to-tickets`, `triage`, `codebase-design`, `tdd`, `implement`, `diagnosing-bugs`, `code-review`, `pr`, `prototype`, `research`, `retro`, `wizard`, `writing-for-agents`, `setup-matt-pocock-skills` | Safe to invoke across Claude Code, Codex CLI, and Antigravity. |
| **Core — Frontend 4-Tool Matrix** *(all 3 agents)* | `impeccable`, `frontend-design`, `web-design-guidelines`, `playwright-cli` | Apply proportionally via Section 2 (`None / Tier 1 / Tier 2 / Tier 3`). |
| **Core — Developer Utilities** *(all 3 agents)* | `gh`, `find-docs` | Safe for GitHub Issues/PRs (`--repo 9GotStory/thaiphc-portal`) and library docs. |
| **Agent-Optional** *(disabled or unavailable on one or more agents)* | `grill-me`, `improve-codebase-architecture`, `implement-spec`, `wayfinder`, `handoff`, `ask-matt`, `teach`, `to-questionnaire`, `wait-what`, `find-skills` | **Never assumed by shared workflows.** Use cross-agent core equivalents (`grill-with-docs`, `codebase-design`, `implement`) instead. |

---

## 4. ThaiPHC Artifact & PDPA Policy

### Product, Design & Screen Spec Authority

- **Committed SSOT:** Honor committed [DESIGN.md](../DESIGN.md) ("The Clinical Ledger") and [PRODUCT.md](../PRODUCT.md) alongside [GLOSSARY.md](../GLOSSARY.md) and [docs/adr/](./adr/). Never silently overwrite existing design tokens, weaken accessibility/PDPA rules, or fabricate unconfirmed product/brand context (for example, no official MOPH or สสอ.สอง graphic emblem asset is committed — never invent one).
- **Workspace Screen Specs:** Consult the active workspace screen specs under [docs/design/](./design/) ([quality-dashboard.md](./design/quality-dashboard.md), [volunteer-audit.md](./design/volunteer-audit.md), [manual-sync.md](./design/manual-sync.md)) before modifying a workspace and obtain PO approval before deviating from them.
- **`.impeccable/` Runtime Artifacts:** The entire `.impeccable/` directory must remain ignored across Git (`.gitignore`), Prettier (`.prettierignore`), and ESLint (`eslint.config.js`). Do not commit `.impeccable/` runtime artifacts or enable shared Impeccable Live Mode config in Git unless explicitly approved via an ADR (`ADR-0004`).

### PDPA Artifact Policy (Non-Negotiable)

- **Zero Sensitive Artifacts in Git or Issues:** Never commit or attach browser screenshots (`.png`, `.jpg`, `.jpeg`, `.webp`), exported `.xlsx` or `.csv` files, D1 SQLite database dumps, `.dev.vars`, or live `ThaiPHC` API responses to the repository, PRs, or GitHub Issues.
- **Synthetic Data Only for Local & Browser QA:** Every `playwright-cli` session, local Miniflare D1 seed, and manual UI inspection MUST use synthetic `Geographic Scope (54 / 5406)` fixtures — never real Song district volunteer data.
- **Runtime PDPA Boundaries (`ADR-0003`):** Keep `citizen_id` and `bank_account_number` masked by default, audit every `PII_REVEAL`, `EXPORT_SAFE`, and `EXPORT_FULL`, keep `cache: "no-store"` on PII reveal/export requests, and strictly isolate `Safe Handoff Export` (for `รพ.สต.`) from `Full Audit Export` (internal สสอ. only).

---

## 5. Graceful Degradation Contract

When running on a workstation or agent where a referenced skill is missing, unavailable, disabled, or restricted:

1. **State the gap honestly** before proceeding (explicitly name the unavailable or disabled skill).
2. **Never claim or imply** that the missing skill was executed.
3. **Follow the manual equivalent** matching the same engineering rigor without weakening any verification or ThaiPHC safety gate:
   - Missing `grill-with-docs` → ask structured clarifying questions grounded in `GLOSSARY.md`, `PRODUCT.md`, `DESIGN.md`, and `docs/adr/`.
   - Missing `tdd` → write failing Seam 1 (`tests/worker/`) or Seam 2 (`tests/web/`) tests first, implement minimal passing code, then refactor.
   - Missing `code-review` → perform a structured Two-Axis manual review (**Standards** vs **Spec**) against `main` (using parallel sub-agents if available).
   - Missing `web-design-guidelines` / `playwright-cli` → perform a manual WCAG 2.1 AA, Thai diacritic floor, PDPA storage, and responsive layout review against `DESIGN.md` and state the browser verification limitation honestly.
   - **Always pass `npm run check` 100% offline on Node.js 26** and preserve all ThaiPHC PDPA, read-only upstream, and Production approval guardrails.

---

## 6. Optional Global Skills Bootstrap Guide (Manual, Opt-In)

This guide is **100% optional and manual**. Installing Global Skills happens strictly at the **host level** on a developer workstation — never bundled inside `thaiphc-portal`, and never run automatically during clone, `npm install`, or `npm run check`.

### Verified Upstream Sources & Pinned Baseline

Aligned with **Fedora Workstation Handbook v1.3.1 (`d23232d`)** and the canonical starter template **`9GotStory/react-cf-d1-starter-template` (`bd288a5` / Governance `3dea671` / `ADR-0003`)**, building on the verified Global Frontend Design Baseline (6 Dec 2026):

| Skill Pack / Tool | Verified Upstream Source | Pinned Version / Commit | Scope |
| --- | --- | --- | --- |
| **Matt Pocock Skills** | `https://github.com/mattpocock/skills` | `bbadaa631c37af594e5a05c9cefacd9956136b18` | Core engineering & productivity skills (`grill-with-docs`, `tdd`, `implement`, `code-review`, etc.) |
| **Impeccable** | `https://github.com/pbakaus/impeccable` | `v4.13.1` (`2c8eadfe116fd49e53ac8bc7e0b90495758335e5`) | Primary frontend design execution, critique, polish, and `DESIGN.md` craft |
| **Frontend Design** | `https://github.com/anthropics/skills` | `c82f95bc9d46711013adb11f692bcd915f559ce0` | Greenfield / Tier 3 creative direction (`skills/frontend-design/SKILL.md`) |
| **Web Design Guidelines** | `https://github.com/vercel-labs/agent-skills` | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | Static web interface & accessibility audit (`skills/web-design-guidelines/SKILL.md`) |
| **Playwright CLI** | `@playwright/cli` (npm) | `0.1.25` | External real-browser DOM, layout, and flow verification (synthetic `54 / 5406` data only) |
| **GitHub CLI Skill** | `https://github.com/cli/cli` | `529111a21612ff1e29dc45e567a157df24e0e243` | Structured `gh` CLI patterns (`skills/gh/SKILL.md`) |

### Manual Opt-In Steps (Host Level Only)

1. Install desired Global Skills into your workstation's host-level skills root (for example `~/.agents/skills/` linked into Claude Code, Codex CLI, and Antigravity), pinned to the verified commits/versions above.
2. Install `@playwright/cli@0.1.25` globally if you run Tier 1–3 real-browser checks against `npm run dev` + `npm run dev:worker` with synthetic `Geographic Scope (54 / 5406)` data (do **not** add `@playwright/test` to `package.json`).
3. Keep `thaiphc-portal` free of bundled `.agents/skills/`, `.claude/skills/`, `skills-lock.json`, project hooks, and vendor directories — agents automatically load Layer 2 project rules from [AGENTS.md](../AGENTS.md) (and [CLAUDE.md](../CLAUDE.md) via `@AGENTS.md`) and consult this Layer 3 playbook on demand.
