-- ═══════════════════════════════════════════════════════════════════
--  SafeWatch v2.0 — Migration: admin_settings table
--  Run this in your Supabase SQL editor
-- ═══════════════════════════════════════════════════════════════════

-- Admin settings key-value store (AI mode, system config, etc.)
CREATE TABLE IF NOT EXISTS admin_settings (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key        TEXT UNIQUE NOT NULL,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- RLS: only service role can read/write (backend uses service role key)
ALTER TABLE admin_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role only" ON admin_settings
  USING (false)
  WITH CHECK (false);

-- Seed default AI mode
INSERT INTO admin_settings (key, value) VALUES ('ai_mode_global', 'auto')
ON CONFLICT (key) DO NOTHING;

-- Ensure profiles table has role column
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'caregiver'
  CHECK (role IN ('admin', 'caregiver'));

-- Ensure patients table has age_group column
ALTER TABLE patients ADD COLUMN IF NOT EXISTS age_group TEXT
  CHECK (age_group IN ('under_65', '65_74', '75_84', '85_plus'));

-- Index for faster alert queries
CREATE INDEX IF NOT EXISTS idx_alerts_patient_created ON alerts (patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sensor_data_patient_timestamp ON sensor_data (patient_id, timestamp DESC);

-- Auto-update updated_at on admin_settings
CREATE OR REPLACE FUNCTION update_admin_settings_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS admin_settings_updated_at ON admin_settings;
CREATE TRIGGER admin_settings_updated_at
  BEFORE UPDATE ON admin_settings
  FOR EACH ROW EXECUTE FUNCTION update_admin_settings_timestamp();
