-- Cloudflare D1 migration 0007: volunteers who retired (พ้นสภาพ) in ThaiPHC
-- osm_profiles.presence_status allows only two values, and changing its CHECK would need a rebuild.
-- A retired volunteer therefore stays MISSING_IN_SOURCE there, with an open row in this table.
-- The Worker version deployed before this migration shows them as Missing in Source, as it always did.

-- One row per retirement. An open row (ended_at_utc IS NULL) means retired now; a closed row is history.
-- No foreign key, so that removing a Volunteer Profile never removes its history.
-- The CHECK keeps id -1 out, for the reason given in migration 0005.
CREATE TABLE volunteer_retirements (
  id INTEGER PRIMARY KEY AUTOINCREMENT CHECK (id > 0),
  osm_id TEXT NOT NULL,
  detected_run_id TEXT NOT NULL,
  detected_at_utc TEXT NOT NULL,
  -- ThaiPHC's own time of its last change to the record. ThaiPHC gives no retirement date.
  source_updated_at TEXT,
  ended_at_utc TEXT
);

CREATE UNIQUE INDEX idx_volunteer_retirements_one_open
  ON volunteer_retirements (osm_id)
  WHERE ended_at_utc IS NULL;

-- The Worker closes the retirement when ThaiPHC lists the volunteer as active again. This trigger does
-- it too, for the earlier Worker version after a rollback.
CREATE TRIGGER osm_profiles_end_retirement
AFTER UPDATE OF presence_status ON osm_profiles
WHEN NEW.presence_status = 'ACTIVE'
BEGIN
  UPDATE volunteer_retirements
  SET ended_at_utc = COALESCE(NEW.detail_synced_at_utc, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  WHERE osm_id = NEW.osm_id AND ended_at_utc IS NULL;
END;

-- The reason that an operator recorded. ThaiPHC does not return one. The row with the highest id is
-- the current reason; the earlier rows are its history. The code defines the allowed reason codes.
CREATE TABLE retirement_reasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT CHECK (id > 0),
  retirement_id INTEGER NOT NULL,
  reason_code TEXT NOT NULL,
  recorded_by_email TEXT NOT NULL,
  recorded_at_utc TEXT NOT NULL
);

CREATE INDEX idx_retirement_reasons_retirement
  ON retirement_reasons (retirement_id, id);

-- The same protection, with the same limit, as audit_logs in migration 0005.
CREATE TRIGGER retirement_reasons_reject_update
BEFORE UPDATE ON retirement_reasons
BEGIN
  SELECT RAISE(ABORT, 'retirement_reasons is append-only: rows cannot be updated');
END;

CREATE TRIGGER retirement_reasons_reject_delete
BEFORE DELETE ON retirement_reasons
BEGIN
  SELECT RAISE(ABORT, 'retirement_reasons is append-only: rows cannot be deleted');
END;

CREATE TRIGGER retirement_reasons_reject_id_reuse
BEFORE INSERT ON retirement_reasons
WHEN EXISTS (SELECT 1 FROM retirement_reasons WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'retirement_reasons is append-only: an existing id cannot be reused');
END;

ALTER TABLE sync_runs ADD COLUMN retired_count INTEGER NOT NULL DEFAULT 0;
