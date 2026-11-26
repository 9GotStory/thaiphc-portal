---
status: accepted
---

# Cloudflare Access Email OTP and Dual-Mode PDPA Export

Portal access for Song district officers (`District Operator`) is enforced at the edge via Cloudflare Access (Zero Trust Free Plan, Email One-Time PIN for up to 50 whitelisted users without requiring Cloudflare accounts), verified cryptographically by the Worker via `Cf-Access-Jwt-Assertion`, paired with default UI masking and two distinct client-side Excel export modes (`Safe Handoff Export` vs `Full Audit Export`).

## Considered Options

- **Custom username/password authentication in D1:** Rejected for V1 to avoid building and maintaining password hashing, reset flows, brute-force protection, and session management when Cloudflare Access provides edge-level email OTP authentication for free up to 50 users.
- **Single unmasked export mode:** Rejected because district officers routinely share defect lists with subdistrict health facilities (รพ.สต.) via email or messaging apps; exporting raw citizen IDs, bank account numbers, and family records in handoff files creates unnecessary PDPA exposure.

## Consequences

- There is no local `users` password table or custom login UI in `thaiphc-d1-portal/`; officer identity is derived from verified Cloudflare Access JWT claims (with a strictly local-dev-only mock identity flag disabled in production) and recorded in `audit_logs` on sync, PII reveal, and export actions.
- All `District Operator` emails admitted by the Cloudflare Access policy receive equal permissions inside the portal.
- Client-side `.xlsx` generation keeps Workers CPU well under the 10 ms Free Plan limit while guaranteeing officers can choose `Safe Handoff Export` for รพ.สต. coordination or `Full Audit Export` for internal district auditing.
