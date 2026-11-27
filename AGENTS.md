# Agent Rules — ThaiPHC Portal (`thaiphc-portal`)

## Domain Documentation

- Read [GLOSSARY.md](./GLOSSARY.md) and relevant ADRs under [docs/adr/](./docs/adr/) before planning or editing code.
- Use exact glossary vocabulary (`Volunteer Profile`, `Profile Lookup`, `District Operator`, `Manual Sync`, `Quality Rule`, `Quality Defect`, `Tracking Note`, `Missing in Source`, `Safe Handoff Export`, `Full Audit Export`).
- Flag any conflict with existing ADRs (`0001`–`0003`) explicitly instead of silently overriding them.

## SDLC & Matt Pocock Skills Workflow

Follow [docs/sdlc-workflow.md](./docs/sdlc-workflow.md) for all changes across **dev → staging → production**:

1. **Plan & Spec:** `/grill-with-docs` (`grilling` + `domain-modeling`) → `/to-spec` → `/to-tickets` (vertical tracer-bullet slices in `.scratch/<feature>/`).
2. **Build (`dev`):** Branch from `main` (`feat/<slug>` or `fix/<slug>`). Implement via `/implement` + `/tdd` at Seam 1 (Worker + Miniflare D1) and Seam 2 (React UI + `PortalApiClient`). Use `/diagnosing-bugs` for hard bugs. Never edit already-applied SQL migrations in `migrations/`.
3. **Verify & Review:** Run `npm run check` (Node.js 26) and `/code-review` (Standards + Spec) against `main` before promoting.
4. **Promote (`staging`):** Apply migrations (`npm run db:migrate:staging`) then deploy (`npm run deploy:staging`) to `https://thaiphc-staging.9tk.workers.dev` for UAT.
5. **Release (`production`):** **STOP until explicit operator Go-Live approval.** Deploy to `https://thaiphc.9tk.workers.dev` **only from clean `main`** (`npm run db:migrate:prod` if needed → `npm run deploy:prod` → SemVer tag `vX.Y.Z` → push `main` and tags).

## Non-Negotiable Safety Guardrails

- Never deploy to Production, mutate Production D1, or modify Production secrets without explicit user approval.
- Never print, log, or commit raw ThaiPHC credentials, `CF_ACCESS_AUD`, `SYNC_SESSION_ENC_KEY`, JWTs, or unmasked PII.
- Keep `APP_ENV="production"` and `GATE0_PROBE_ENABLED="false"` on the top-level Production environment in [wrangler.jsonc](./wrangler.jsonc).
- Never modify sibling project `../thaiphc-data-connector/` when working on `thaiphc-portal/`.
- Operational runbook: [docs/deployment-runbook.md](./docs/deployment-runbook.md).
