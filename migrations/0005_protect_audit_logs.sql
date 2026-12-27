-- Cloudflare D1 migration 0005: one-time rebuild of audit_logs (ADR-0005)
-- The approved exception to the additive-migration rule. Back up first: docs/deployment-runbook.md, Section 3.6.
-- Every row and id is kept. The code defines the allowed action types (AuditActionType), not the database.

-- The CHECK keeps id -1 out: SQLite gives a BEFORE INSERT trigger the id -1 when a row names none,
-- so a stored -1 would make the insert trigger below refuse every later row.
CREATE TABLE audit_logs_rebuilt (
  id INTEGER PRIMARY KEY AUTOINCREMENT CHECK (id > 0),
  actor_email TEXT NOT NULL,
  action_type TEXT NOT NULL,
  target_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at_utc TEXT NOT NULL
);

INSERT INTO audit_logs_rebuilt (id, actor_email, action_type, target_id, metadata_json, created_at_utc)
SELECT id, actor_email, action_type, target_id, metadata_json, created_at_utc
FROM audit_logs
ORDER BY id;

-- Carry the id counter over, so that the id of a row deleted earlier is not used again.
UPDATE sqlite_sequence
SET seq = (SELECT seq FROM sqlite_sequence WHERE name = 'audit_logs')
WHERE name = 'audit_logs_rebuilt';

DROP TABLE audit_logs;

ALTER TABLE audit_logs_rebuilt RENAME TO audit_logs;

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON audit_logs (created_at_utc DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
  ON audit_logs (actor_email, created_at_utc DESC);

-- These guard against application bugs and operator mistakes. A Cloudflare account administrator can drop them.
CREATE TRIGGER audit_logs_reject_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only: rows cannot be updated');
END;

CREATE TRIGGER audit_logs_reject_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only: rows cannot be deleted');
END;

-- INSERT OR REPLACE overwrites a row without firing the two triggers above.
CREATE TRIGGER audit_logs_reject_id_reuse
BEFORE INSERT ON audit_logs
WHEN EXISTS (SELECT 1 FROM audit_logs WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only: an existing id cannot be reused');
END;
