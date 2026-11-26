-- Cloudflare D1 migration 0004: Internal Tracking Notes table & Volunteer Audit List indexes (Tickets 05 & 06)
-- tracking_notes is strictly internal to Song District Officers and is never overwritten by Manual Sync or sent to ThaiPHC.

CREATE TABLE IF NOT EXISTS tracking_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  osm_id TEXT NOT NULL REFERENCES osm_profiles(osm_id) ON DELETE CASCADE,
  follow_up_status TEXT NOT NULL,
  note_text TEXT NOT NULL,
  author_email TEXT NOT NULL,
  created_at_utc TEXT NOT NULL,
  updated_at_utc TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tracking_notes_osm_updated
  ON tracking_notes (osm_id, updated_at_utc DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_osm_profiles_subdistrict_village
  ON osm_profiles (subdistrict_id, village_no);

CREATE INDEX IF NOT EXISTS idx_osm_profiles_osm_code
  ON osm_profiles (osm_code);

CREATE INDEX IF NOT EXISTS idx_osm_profiles_citizen_id
  ON osm_profiles (citizen_id);
