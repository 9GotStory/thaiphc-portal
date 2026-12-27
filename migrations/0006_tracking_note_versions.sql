-- Cloudflare D1 migration 0006: keep every version of a Tracking Note
-- tracking_notes holds the current version; author_email is whoever saved that version.
-- tracking_note_versions holds every earlier version. Neither is ever purged (ADR-0005).

-- NULL means not known: the note was edited before this migration, which replaced its first author.
ALTER TABLE tracking_notes ADD COLUMN original_author_email TEXT;

UPDATE tracking_notes
SET original_author_email = author_email
WHERE updated_at_utc = created_at_utc;

-- No foreign key, so that removing a note or a Volunteer Profile never removes its earlier versions.
-- The CHECK keeps id -1 out, for the reason given in migration 0005.
CREATE TABLE tracking_note_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT CHECK (id > 0),
  note_id INTEGER NOT NULL,
  osm_id TEXT NOT NULL,
  follow_up_status TEXT NOT NULL,
  note_text TEXT NOT NULL,
  author_email TEXT NOT NULL,
  saved_at_utc TEXT NOT NULL
);

CREATE INDEX idx_tracking_note_versions_note
  ON tracking_note_versions (note_id, id);

-- Triggers, not Worker code, keep the history, so that the Worker version deployed before this
-- migration keeps it too: between the migration and the deployment, and after a rollback.
CREATE TRIGGER tracking_notes_set_original_author
AFTER INSERT ON tracking_notes
WHEN NEW.original_author_email IS NULL AND NEW.updated_at_utc = NEW.created_at_utc
BEGIN
  UPDATE tracking_notes SET original_author_email = NEW.author_email WHERE id = NEW.id;
END;

CREATE TRIGGER tracking_notes_keep_version
AFTER UPDATE OF follow_up_status, note_text, author_email, updated_at_utc ON tracking_notes
BEGIN
  INSERT INTO tracking_note_versions (
    note_id, osm_id, follow_up_status, note_text, author_email, saved_at_utc
  ) VALUES (
    OLD.id, OLD.osm_id, OLD.follow_up_status, OLD.note_text, OLD.author_email, OLD.updated_at_utc
  );
END;

-- The same protection, with the same limit, as audit_logs in migration 0005.
CREATE TRIGGER tracking_note_versions_reject_update
BEFORE UPDATE ON tracking_note_versions
BEGIN
  SELECT RAISE(ABORT, 'tracking_note_versions is append-only: rows cannot be updated');
END;

CREATE TRIGGER tracking_note_versions_reject_delete
BEFORE DELETE ON tracking_note_versions
BEGIN
  SELECT RAISE(ABORT, 'tracking_note_versions is append-only: rows cannot be deleted');
END;

CREATE TRIGGER tracking_note_versions_reject_id_reuse
BEFORE INSERT ON tracking_note_versions
WHEN EXISTS (SELECT 1 FROM tracking_note_versions WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'tracking_note_versions is append-only: an existing id cannot be reused');
END;
