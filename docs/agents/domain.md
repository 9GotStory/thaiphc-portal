# Domain Docs

How engineering skills consume `9GotStory/thaiphc-portal` domain, architectural, product, and design documentation before exploring or editing code. This repository uses a **single-context** layout centered on Song District (`Geographic Scope (54 / 5406)`).

## Before exploring, read these

- **[GLOSSARY.md](../../GLOSSARY.md)** at the repo root — authoritative ThaiPHC public-health domain vocabulary (kept strictly scoped to domain terms, never mixed with agent-governance terminology).
- **[docs/adr/](../adr/)** — Architecture Decision Records (`0001`–`0005`); read every ADR touching the area you are about to work in.
- **[DESIGN.md](../../DESIGN.md)** — project-level visual, typography, color, layout, and interaction design system (required for UI work).
- **[PRODUCT.md](../../PRODUCT.md)** — product purpose, users (`District Operator`, downstream `รพ.สต.` recipients), capabilities, and compliance constraints.

## File structure

Single-context layout for `thaiphc-portal`:

```text
/
├── GLOSSARY.md
├── DESIGN.md
├── PRODUCT.md
├── docs/
│   └── adr/
│       ├── 0001-separate-cloudflare-d1-portal-from-gas-connector.md
│       ├── 0002-chunked-manual-sync-and-worker-secrets-auth.md
│       ├── 0003-cloudflare-access-otp-and-dual-mode-pdpa-export.md
│       ├── 0004-global-first-multi-agent-and-frontend-design-baseline.md
│       └── 0005-audit-log-integrity-boundary.md
├── shared/
├── src/
└── worker/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, PR body, design proposal, hypothesis, code comment, or test name), use the exact term defined in [GLOSSARY.md](../../GLOSSARY.md) and avoid synonyms listed under `_Avoid_`:

- `ThaiPHC`
- `Geographic Scope (54 / 5406)`
- `Volunteer Profile`
- `Profile Lookup`
- `District Operator`
- `Profile View`
- `Manual Sync`
- `Sync Mode` (`Incremental Sync`, `Subdistrict Refresh`, `Full Refresh`)
- `Sync Queue`
- `Missing in Source`
- `Retired`
- `Basic Record`
- `Retirement Reason`
- `Quality Rule` (`Critical`, `Warning`)
- `Quality Defect`
- `Tracking Note`
- `Safe Handoff Export`
- `Full Audit Export`

If a domain concept is not in `GLOSSARY.md` yet, either reconsider whether you are inventing unofficial wording or flag the genuine domain gap for `/domain-modeling`.

## Flag ADR conflicts

If your proposal or output contradicts an existing ADR (`0001`–`0005`), surface the conflict explicitly instead of silently overriding it:

> _Contradicts ADR-0002 (read-only two-phase chunked Manual Sync with Worker Secrets), but worth reopening because..._
