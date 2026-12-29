-- Cloudflare D1 migration 0008: volunteers who retired before the portal knew them
-- A Manual Sync imports them with basic data only. This column marks a profile that holds no more.
-- The Worker version deployed before this migration ignores the column.
ALTER TABLE osm_profiles
  ADD COLUMN is_basic_record INTEGER NOT NULL DEFAULT 0 CHECK (is_basic_record IN (0, 1));

-- Only storing a full profile sets ACTIVE. A trigger, and not only Worker code, removes the mark, so
-- that the earlier Worker version does it too after a rollback.
CREATE TRIGGER osm_profiles_end_basic_record
AFTER UPDATE OF presence_status ON osm_profiles
WHEN NEW.presence_status = 'ACTIVE' AND NEW.is_basic_record = 1
BEGIN
  UPDATE osm_profiles SET is_basic_record = 0 WHERE osm_id = NEW.osm_id;
END;
