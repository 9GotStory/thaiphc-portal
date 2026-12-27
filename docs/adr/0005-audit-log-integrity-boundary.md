---
status: accepted
---

# Audit Log Integrity Boundary and One-Time Table Rebuild

`audit_logs` is described as append-only and immutable, but nothing enforces it, and its `CHECK` constraint accepts only the seven action types known at migration `0001`. We will rebuild the table once so it can record new events such as `Profile View`, and add D1 triggers that reject `UPDATE` and `DELETE`. "Immutable" therefore means protected against application bugs and operator mistakes, **not** against a Cloudflare account administrator, who can still drop the triggers.

This records an agreed decision. It is not implemented until the corresponding migration ships.

## Considered Options

- **Copying audit events outside this Cloudflare account:** Deferred. It is the only option here that protects the log from an account administrator, but it needs a second system to run. Revisit if the log must serve as evidence about administrators themselves.
- **A second table for access events:** Rejected. It needs no rebuild, but splits "who did what to this Volunteer Profile" across two places.
- **Keeping the `CHECK` list in the rebuilt table:** Rejected. SQLite cannot alter a `CHECK` in place, so every new action type would need another rebuild. The allowed types are enforced in code instead.
- **A fixed retention period now:** Deferred. Deletion triggers also block age-based purging, the data is small, and no required period has been identified.

## Consequences

- **Approved exception to the additive-migration rule:** `AGENTS.md` requires forward-only additive migrations. The Product Owner approved one rebuild (create, copy, swap) of `audit_logs` in a new migration. Existing rows are preserved, D1 is backed up first, and migrations `0001`–`0004` stay untouched. This is not a precedent for other tables.
- Adding an action type is a code change only; the database no longer rejects an unknown type.
- No audit row or earlier Tracking Note version is purged. Retention is reviewed yearly; introducing a purge means changing the triggers through a migration and superseding this ADR.
- Administrators read the log with documented D1 queries. There is no audit screen in the portal.
