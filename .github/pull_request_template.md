## Summary

<!-- Briefly describe what changed and why. Use exact GLOSSARY.md terminology. -->

-

## Linked Issue

<!-- Replace <n> with the GitHub Issue number on 9GotStory/thaiphc-portal. -->

- Closes #<n>

<!-- - Part of #<epic> -->

## Verification

### Required Offline & Secret Hygiene Gates

- [ ] `npm run check` passed 100% offline on Node.js 26 (`typecheck`, `lint`, `format:check`, Seam 1 & Seam 2 Vitest suites, `vite build`)
- [ ] `gitleaks git --redact=100` and `gitleaks dir --redact=100` exited `0` with `0` findings
- [ ] If D1 schema changed: forward-only additive migration added under `migrations/` (existing `0001`–`0006` untouched) and verified via `npm run db:migrate:local`

### UI & PDPA Governance (Check Applicable Tier)

- **UI Tier (`docs/agent-workflow.md`):** `None` / `Tier 1` / `Tier 2` / `Tier 3`
- [ ] PO Design Approval obtained before introducing any new UI surface, major redesign, or deviation from `DESIGN.md` / `docs/design/` (or N/A)
- [ ] Real-browser verification via external `playwright-cli` run solely against synthetic `Geographic Scope (54 / 5406)` data (`1440px` / `768px` / `375px` for Tier 2–3) (or N/A)
- [ ] PDPA Artifact Policy verified: zero screenshots, `.xlsx`/`.csv` exports, D1 dumps, `.dev.vars`, raw credentials, tokens, or unmasked PII attached to this PR or committed in Git

## Two-Axis Code Review Summary (vs `main`)

- **Standards (`AGENTS.md`, `GLOSSARY.md`, `ADR-0001`–`0005`, `DESIGN.md`, `PRODUCT.md`):** <!-- Pass / findings resolved -->
- **Spec (originating issue acceptance criteria):** <!-- Pass / findings resolved -->

## Rollback & Blast Radius

- **Blast Radius:** <!-- e.g., Docs/governance only, Worker API, React SPA, or D1 schema -->
- **Rollback Plan:** <!-- e.g., Standard `git revert` of this PR commit; see `docs/sdlc-workflow.md` for Staging/Production rollback if deployed -->
- **Safety Boundaries Preserved:** Read-only `ThaiPHC` egress (`ADR-0002`), fixed `Geographic Scope (54 / 5406)`, Cloudflare Access Email OTP + dual-mode PDPA export (`ADR-0003`), sibling isolation from `../thaiphc-data-connector/` (`ADR-0001`), and Production locks (`APP_ENV="production"`, `GATE0_PROBE_ENABLED="false"`).
