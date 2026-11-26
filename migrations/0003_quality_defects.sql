-- Cloudflare D1 migration 0003: Quality Defects table and dashboard/filter indexes (Ticket 04)

CREATE TABLE IF NOT EXISTS quality_defects (
  osm_id TEXT NOT NULL REFERENCES osm_profiles(osm_id) ON DELETE CASCADE,
  rule_code TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('CRITICAL', 'WARNING')),
  section TEXT NOT NULL,
  field_name TEXT NOT NULL,
  defect_reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('OPEN', 'RESOLVED')),
  first_detected_at_utc TEXT NOT NULL,
  last_detected_at_utc TEXT NOT NULL,
  resolved_at_utc TEXT,
  PRIMARY KEY (osm_id, rule_code)
);

CREATE INDEX IF NOT EXISTS idx_quality_defects_status_severity_rule
  ON quality_defects (status, severity, rule_code);

CREATE INDEX IF NOT EXISTS idx_quality_defects_osm_status
  ON quality_defects (osm_id, status);
