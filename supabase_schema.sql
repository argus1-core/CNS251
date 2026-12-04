-- ============================================================
-- CN251 Live Class Platform - Supabase Database Schema
-- Ku shub koodhkan Supabase -> SQL Editor -> Run
-- ============================================================

-- 1. App Settings (Xiridda App-ka, Waqtiga Live-ka, Admin PIN)
CREATE TABLE IF NOT EXISTS app_settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  app_name TEXT NOT NULL DEFAULT 'Fasalka Live (CN251)',
  is_maintenance BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_message TEXT NOT NULL DEFAULT 'App-ka hadda waa la cusboonaysiinayaa. Fadlan dib u soo noqo waxyar kadib.',
  default_max_minutes INTEGER NOT NULL DEFAULT 60,
  admin_pin TEXT NOT NULL DEFAULT '9999',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Insert default settings row if not exists
INSERT INTO app_settings (id, app_name, is_maintenance, maintenance_message, default_max_minutes, admin_pin)
VALUES (1, 'Fasalka Live (CN251)', FALSE, 'App-ka hadda waa la cusboonaysiinayaa. Fadlan dib u soo noqo waxyar kadib.', 60, '9999')
ON CONFLICT (id) DO NOTHING;

-- 2. Teachers (4 Macalin oo bilow ah + kuwo cusub oo Admin-ku dari karo)
CREATE TABLE IF NOT EXISTS teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  pin TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Insert 4 default teachers (Admin-ku wuu beddeli karaa magacyada iyo PIN-yada dashboard-ka dhexdiisa)
INSERT INTO teachers (name, subject, pin, is_active) VALUES
  ('Macalin Axmed', 'Xisaabta (Mathematics)', '1111', TRUE),
  ('Macalin Xasan', 'Sayniska & Fiisigiska', '2222', TRUE),
  ('Macalimad Fartuun', 'Kumbuyuutarka (IT & Coding)', '3333', TRUE),
  ('Macalin Cabdi', 'Ingiriisiga & Luqadaha', '4444', TRUE)
ON CONFLICT (pin) DO NOTHING;

-- 3. Meetings (Kulamada Live-ka ah iyo Taariikhda Casharada)
CREATE TABLE IF NOT EXISTS meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  teacher_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  title TEXT NOT NULL,
  is_live BOOLEAN NOT NULL DEFAULT TRUE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  duration_minutes INTEGER NOT NULL DEFAULT 0,
  max_duration_minutes INTEGER NOT NULL DEFAULT 60,
  current_viewers INTEGER NOT NULL DEFAULT 0,
  peak_viewers INTEGER NOT NULL DEFAULT 0
);

-- 4. Announcements (Ogeysiisyada Admin-ku soo qoro sida fasaxa, midterm-ka, iwm)
CREATE TABLE IF NOT EXISTS announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO announcements (title, message, is_active) VALUES
  ('Ku soo dhowow Fasalka Live!', 'Casharada dib u eegista waxaa la galaa habeen kasta. Fadlan ku biir macalinka live-ka ah marka uu soo galo.', TRUE);

-- ============================================================
-- Enable Realtime for all tables (Si ardayda & macalimiintu isla markiiba u arkaan isbeddelka)
-- ============================================================
ALTER PUBLICATION supabase_realtime ADD TABLE app_settings;
ALTER PUBLICATION supabase_realtime ADD TABLE teachers;
ALTER PUBLICATION supabase_realtime ADD TABLE meetings;
ALTER PUBLICATION supabase_realtime ADD TABLE announcements;

-- ============================================================
-- Row Level Security (RLS) - Fudud oo la xiriira Web App-ka
-- ============================================================
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read/write app_settings" ON app_settings FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow public read/write teachers" ON teachers FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow public read/write meetings" ON meetings FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow public read/write announcements" ON announcements FOR ALL USING (true) WITH CHECK (true);

-- Grant table permissions to anon & authenticated roles
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE app_settings, teachers, meetings, announcements TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
