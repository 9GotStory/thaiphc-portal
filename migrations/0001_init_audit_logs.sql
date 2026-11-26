-- Initial Cloudflare D1 migration for ThaiPHC D1 Portal (Ticket 01)
-- Append-only operator audit trail; never stores raw passwords, JWTs, citizen IDs, or bank account numbers.

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_email TEXT NOT NULL,
  action_type TEXT NOT NULL CHECK (
    action_type IN (
      'SYNC_START',
      'SYNC_COMPLETE',
      'PII_REVEAL',
      'EXPORT_SAFE',
      'EXPORT_FULL',
      'NOTE_UPSERT',
      'GATE0_PROBE'
    )
  ),
  target_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at_utc TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON audit_logs (created_at_utc DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
  ON audit_logs (actor_email, created_at_utc DESC);
