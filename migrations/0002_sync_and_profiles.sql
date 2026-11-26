-- Cloudflare D1 migration 0002: 11 Profile Lookups, 6-Section Volunteer Profiles, and Chunked Manual Sync tables (Ticket 02)
-- All leading-zero identifiers (citizen_id, phone, postal_code, bank_account_number, village_no, village_code, osm_code) are stored strictly as TEXT.

-- ============================================================================
-- 1. Profile Lookup Catalogs (11 Tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS lookup_subdistricts (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  name_en TEXT,
  postal_code TEXT,
  label TEXT,
  district_code TEXT,
  district_name_th TEXT,
  district_name_en TEXT,
  province_code TEXT,
  province_name_th TEXT,
  province_name_en TEXT,
  synced_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lookup_villages (
  code TEXT PRIMARY KEY,
  village_code_8digit TEXT,
  name_th TEXT NOT NULL,
  name_en TEXT,
  village_no TEXT,
  metro_status TEXT,
  label TEXT,
  subdistrict_code TEXT,
  subdistrict_name_th TEXT,
  subdistrict_name_en TEXT,
  district_code TEXT,
  district_name_th TEXT,
  district_name_en TEXT,
  province_code TEXT,
  province_name_th TEXT,
  province_name_en TEXT,
  health_service_code TEXT,
  health_service_name_th TEXT,
  health_service_name_en TEXT,
  synced_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lookup_health_services (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  name_en TEXT,
  legacy_5digit_code TEXT,
  legacy_9digit_code TEXT,
  village_no TEXT,
  subdistrict_code TEXT,
  subdistrict_name_th TEXT,
  district_code TEXT,
  province_code TEXT,
  health_service_type_id TEXT,
  health_service_type_name_th TEXT,
  service_areas_json TEXT NOT NULL DEFAULT '[]',
  synced_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lookup_prefixes (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  name_en TEXT,
  label TEXT,
  raw_json TEXT NOT NULL DEFAULT '{}',
  synced_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lookup_occupations (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  name_en TEXT,
  label TEXT,
  raw_json TEXT NOT NULL DEFAULT '{}',
  synced_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lookup_education_levels (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  name_en TEXT,
  label TEXT,
  raw_json TEXT NOT NULL DEFAULT '{}',
  synced_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lookup_banks (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  name_en TEXT,
  label TEXT,
  raw_json TEXT NOT NULL DEFAULT '{}',
  synced_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lookup_official_positions (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  name_en TEXT,
  label TEXT,
  raw_json TEXT NOT NULL DEFAULT '{}',
  synced_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lookup_special_skills (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  name_en TEXT,
  label TEXT,
  raw_json TEXT NOT NULL DEFAULT '{}',
  synced_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lookup_club_positions (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  name_en TEXT,
  label TEXT,
  raw_json TEXT NOT NULL DEFAULT '{}',
  synced_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lookup_training_courses (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  name_en TEXT,
  label TEXT,
  raw_json TEXT NOT NULL DEFAULT '{}',
  synced_at_utc TEXT NOT NULL
);

-- ============================================================================
-- 2. Six-Section Relational Volunteer Profile Tables (8 Tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS osm_profiles (
  osm_id TEXT PRIMARY KEY,
  osm_code TEXT,
  citizen_id TEXT,
  prefix_id TEXT,
  first_name TEXT,
  last_name TEXT,
  full_name TEXT,
  phone TEXT,
  email TEXT,
  profile_image TEXT,
  gender TEXT,
  osm_year TEXT,
  osm_registered_date TEXT,
  birth_date TEXT,
  marital_status TEXT,
  number_of_children INTEGER,
  occupation_id TEXT,
  education_id TEXT,
  blood_type TEXT,
  health_service_id TEXT,
  bank_id TEXT,
  bank_account_number TEXT,
  volunteer_status TEXT,
  is_smartphone_owner INTEGER,
  address_number TEXT,
  alley TEXT,
  street TEXT,
  village_no TEXT,
  village_name TEXT,
  village_code TEXT,
  province_id TEXT,
  district_id TEXT,
  subdistrict_id TEXT,
  postal_code TEXT,
  is_active INTEGER,
  approval_status TEXT,
  osm_status TEXT,
  osm_showbbody TEXT,
  new_registration_allowance_status TEXT,
  source_created_at TEXT,
  source_updated_at TEXT,
  approval_date TEXT,
  created_by_json TEXT,
  updated_by_json TEXT,
  approved_by_json TEXT,
  elearning_meta_json TEXT,
  presence_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (
    presence_status IN ('ACTIVE', 'MISSING_IN_SOURCE')
  ),
  last_seen_run_id TEXT,
  detail_synced_at_utc TEXT,
  unexpected_fields_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS osm_spouses (
  osm_id TEXT PRIMARY KEY REFERENCES osm_profiles(osm_id) ON DELETE CASCADE,
  citizen_id TEXT,
  prefix_id TEXT,
  first_name TEXT,
  last_name TEXT,
  phone TEXT,
  gender TEXT,
  birth_date TEXT,
  occupation_id TEXT,
  education_id TEXT,
  blood_type TEXT,
  is_same_address INTEGER,
  address_number TEXT,
  alley TEXT,
  street TEXT,
  village_no TEXT,
  village_name TEXT,
  province_id TEXT,
  district_id TEXT,
  subdistrict_id TEXT,
  postal_code TEXT
);

CREATE TABLE IF NOT EXISTS osm_children (
  osm_id TEXT NOT NULL REFERENCES osm_profiles(osm_id) ON DELETE CASCADE,
  order_of_children INTEGER NOT NULL,
  citizen_id TEXT,
  prefix_id TEXT,
  first_name TEXT,
  last_name TEXT,
  phone TEXT,
  gender TEXT,
  birth_date TEXT,
  occupation_id TEXT,
  education_id TEXT,
  blood_type TEXT,
  is_same_address INTEGER,
  address_number TEXT,
  alley TEXT,
  street TEXT,
  village_no TEXT,
  village_name TEXT,
  province_id TEXT,
  district_id TEXT,
  subdistrict_id TEXT,
  postal_code TEXT,
  PRIMARY KEY (osm_id, order_of_children)
);

CREATE TABLE IF NOT EXISTS osm_official_positions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  osm_id TEXT NOT NULL REFERENCES osm_profiles(osm_id) ON DELETE CASCADE,
  position_id TEXT,
  custom_title TEXT,
  record_id TEXT,
  name_th TEXT,
  legacy_code TEXT
);

CREATE TABLE IF NOT EXISTS osm_special_skills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  osm_id TEXT NOT NULL REFERENCES osm_profiles(osm_id) ON DELETE CASCADE,
  skill_id TEXT,
  custom_skill TEXT
);

CREATE TABLE IF NOT EXISTS osm_club_positions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  osm_id TEXT NOT NULL REFERENCES osm_profiles(osm_id) ON DELETE CASCADE,
  club_position_id TEXT,
  appointed_level TEXT,
  term_start_year TEXT,
  term_end_year TEXT,
  appointed_date TEXT,
  image_path TEXT,
  certificate_path TEXT
);

CREATE TABLE IF NOT EXISTS osm_trainings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  osm_id TEXT NOT NULL REFERENCES osm_profiles(osm_id) ON DELETE CASCADE,
  record_id TEXT,
  course_id TEXT,
  course_name_th TEXT,
  legacy_code TEXT,
  trained_year TEXT,
  topic TEXT,
  channel TEXT,
  elearning_course_key TEXT
);

CREATE TABLE IF NOT EXISTS osm_elearning_courses (
  osm_id TEXT NOT NULL REFERENCES osm_profiles(osm_id) ON DELETE CASCADE,
  course_key TEXT NOT NULL,
  label TEXT,
  note TEXT,
  selectable_until TEXT,
  curriculum_id TEXT,
  completed INTEGER,
  completed_at TEXT,
  completed_lessons INTEGER,
  total_lessons INTEGER,
  PRIMARY KEY (osm_id, course_key)
);

-- ============================================================================
-- 3. Manual Sync Operations & Ephemeral Encrypted Sessions (3 Tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS sync_runs (
  run_id TEXT PRIMARY KEY,
  sync_mode TEXT NOT NULL CHECK (
    sync_mode IN ('INCREMENTAL', 'SUBDISTRICT_REFRESH', 'FULL_REFRESH')
  ),
  target_subdistrict_code TEXT,
  status TEXT NOT NULL CHECK (
    status IN ('RUNNING', 'PAUSED', 'COMPLETED', 'FAILED')
  ),
  started_by_email TEXT NOT NULL,
  total_in_source INTEGER NOT NULL DEFAULT 0,
  unchanged_count INTEGER NOT NULL DEFAULT 0,
  total_queued INTEGER NOT NULL DEFAULT 0,
  processed_count INTEGER NOT NULL DEFAULT 0,
  succeeded_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  missing_in_source_count INTEGER NOT NULL DEFAULT 0,
  unexpected_fields_json TEXT NOT NULL DEFAULT '[]',
  started_at_utc TEXT NOT NULL,
  heartbeat_at_utc TEXT NOT NULL,
  finished_at_utc TEXT,
  error_summary TEXT
);

CREATE TABLE IF NOT EXISTS sync_queue (
  run_id TEXT NOT NULL REFERENCES sync_runs(run_id) ON DELETE CASCADE,
  osm_id TEXT NOT NULL,
  assignment_updated_at TEXT,
  status TEXT NOT NULL CHECK (
    status IN ('PENDING', 'DONE', 'FAILED')
  ),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error_code TEXT,
  processed_at_utc TEXT,
  PRIMARY KEY (run_id, osm_id)
);

CREATE TABLE IF NOT EXISTS sync_sessions (
  run_id TEXT PRIMARY KEY REFERENCES sync_runs(run_id) ON DELETE CASCADE,
  encrypted_payload TEXT NOT NULL,
  iv_b64 TEXT NOT NULL,
  access_token_expires_at_utc TEXT NOT NULL,
  created_at_utc TEXT NOT NULL,
  updated_at_utc TEXT NOT NULL
);

-- ============================================================================
-- 4. Supporting Composite Indexes
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_osm_profiles_geo_presence
  ON osm_profiles (subdistrict_id, health_service_id, presence_status);

CREATE INDEX IF NOT EXISTS idx_osm_profiles_presence
  ON osm_profiles (presence_status);

CREATE INDEX IF NOT EXISTS idx_osm_official_positions_osm_id
  ON osm_official_positions (osm_id);

CREATE INDEX IF NOT EXISTS idx_osm_special_skills_osm_id
  ON osm_special_skills (osm_id);

CREATE INDEX IF NOT EXISTS idx_osm_club_positions_osm_id
  ON osm_club_positions (osm_id);

CREATE INDEX IF NOT EXISTS idx_osm_trainings_osm_id
  ON osm_trainings (osm_id);

CREATE INDEX IF NOT EXISTS idx_lookup_villages_subdistrict
  ON lookup_villages (subdistrict_code, village_no);

CREATE INDEX IF NOT EXISTS idx_sync_queue_run_status
  ON sync_queue (run_id, status);

CREATE INDEX IF NOT EXISTS idx_sync_runs_status_heartbeat
  ON sync_runs (status, heartbeat_at_utc DESC);

CREATE INDEX IF NOT EXISTS idx_sync_runs_started_at
  ON sync_runs (started_at_utc DESC);

-- Atomic DB-level Single Active Sync Lock: guarantees at most one RUNNING sync at any instant
CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_runs_single_running_lock
  ON sync_runs (status)
  WHERE status = 'RUNNING';
