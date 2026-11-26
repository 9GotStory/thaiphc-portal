---
status: accepted
---

# Separate Cloudflare Workers + D1 Portal from GAS Sheet Connector

We are building the six-section `Volunteer Profile` data quality audit portal as a separate project (`thaiphc-d1-portal/`) hosted on Cloudflare Workers (Static Assets) and Cloudflare D1, while keeping the existing `thaiphc-data-connector/` (Google Apps Script + Google Sheets, governed by its own ADR-0001) intact and untouched.

## Considered Options

- **Extend `thaiphc-data-connector/` on GAS + Google Sheets:** Rejected because `Volunteer Profile` records are deeply relational (1-to-many children, positions, skills, club positions, trainings, e-learning courses) across ~1,571 volunteers requiring per-volunteer detail fetches that routinely exceed GAS's 6-minute execution limit and degrade spreadsheet usability for multi-officer quality filtering and auto-resolving defect tracking.
- **Monorepo inside `thaiphc-data-connector/` superseding its ADR-0001:** Rejected because the GAS Sheet connector has already passed UAT, serves a distinct Google Sheets workflow, and has incompatible build/runtime/deployment tooling (`clasp` single-file `HtmlService` bundle vs Wrangler + D1 migrations).
- **Separate Cloudflare Workers + D1 project (`thaiphc-d1-portal/`):** Chosen so relational SQL storage, sub-second defect aggregation, client-side Excel generation, and zero-pause Free Plan hosting can evolve cleanly with their own `GLOSSARY.md` and ADRs.

## Consequences

- `thaiphc-data-connector/` remains a self-contained GAS + Google Sheets tool with zero regression risk.
- `thaiphc-d1-portal/` owns its own D1 schema migrations, Hono Worker API, React SPA, `GLOSSARY.md`, and `docs/adr/`.
- Extended Report Datasets (`volunteer-gender`, `volunteer-family`, `resigned-volunteers`, `volunteer-tenure`) remain in `thaiphc-data-connector/` for V1 and may optionally be added to `thaiphc-d1-portal/` in a later phase.
