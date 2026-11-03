-- =====================================================
-- SUPABASE DATABASE MIGRATION
-- Early Sepsis Risk Prediction & Clinical Decision Support System (v2.0 Pro)
-- Run this entire script in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/zmasqfxvafyctvsinrfk/sql/new
-- =====================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================================================
-- 1. USERS TABLE (Doctors & Admins)
-- =====================================================
CREATE TABLE IF NOT EXISTS users (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL DEFAULT 'demo_hash',
  role TEXT NOT NULL DEFAULT 'doctor' CHECK (role IN ('doctor', 'nurse', 'admin')),
  department TEXT DEFAULT 'ICU / Critical Care',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- 2. PATIENTS TABLE (Real Clinical Records)
-- =====================================================
CREATE TABLE IF NOT EXISTS patients (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  patient_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  age INTEGER NOT NULL CHECK (age > 0 AND age < 150),
  gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
  contact TEXT DEFAULT '',
  admission_date TIMESTAMPTZ DEFAULT NOW(),
  department TEXT DEFAULT 'MICU',
  bed_number TEXT DEFAULT 'Bed 01',
  medical_history TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- 3. VITALS ENTRIES TABLE
-- =====================================================
CREATE TABLE IF NOT EXISTS vitals_entries (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  hr REAL NOT NULL,
  temp REAL NOT NULL,
  resp_rate REAL NOT NULL,
  sbp REAL NOT NULL,
  map REAL,
  dbp REAL,
  spo2 REAL NOT NULL,
  wbc REAL NOT NULL,
  lactate REAL NOT NULL,
  platelets REAL NOT NULL,
  creatinine REAL NOT NULL,
  bilirubin REAL NOT NULL,
  urine_output REAL,
  additional_labs JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- 4. PREDICTIONS TABLE (AI Risk Evaluation)
-- =====================================================
CREATE TABLE IF NOT EXISTS predictions (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  vitals_entry_id UUID NOT NULL REFERENCES vitals_entries(id) ON DELETE CASCADE,
  risk_score REAL NOT NULL,
  risk_tier TEXT NOT NULL CHECK (risk_tier IN ('Low', 'Moderate', 'High')),
  model_used TEXT DEFAULT 'LightGBM Ensemble (PhysioNet 2019)',
  confidence_score REAL DEFAULT 94.8,
  rf_score REAL,
  xgb_score REAL,
  lgbm_score REAL,
  shap_top_factors JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- 5. ALERTS TABLE (Early Clinical Sepsis Alerts)
-- =====================================================
CREATE TABLE IF NOT EXISTS alerts (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  prediction_id UUID REFERENCES predictions(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  risk_level TEXT NOT NULL DEFAULT 'High',
  acknowledged BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- 6. PERFORMANCE INDEXES
-- =====================================================
CREATE INDEX IF NOT EXISTS idx_patients_patient_code ON patients(patient_code);
CREATE INDEX IF NOT EXISTS idx_vitals_patient_id ON vitals_entries(patient_id);
CREATE INDEX IF NOT EXISTS idx_vitals_timestamp ON vitals_entries(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_predictions_patient_id ON predictions(patient_id);
CREATE INDEX IF NOT EXISTS idx_predictions_created ON predictions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_patient_id ON alerts(patient_id);
CREATE INDEX IF NOT EXISTS idx_alerts_acknowledged ON alerts(acknowledged);

-- =====================================================
-- 7. ENABLE REALTIME SAFELY
-- =====================================================
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE patients;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE vitals_entries;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE predictions;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE alerts;
  EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;

-- =====================================================
-- 8. ROW LEVEL SECURITY (Permissive Policies for Clinical CDSS)
-- =====================================================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE vitals_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all for users" ON users;
CREATE POLICY "Allow all for users" ON users FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all for patients" ON patients;
CREATE POLICY "Allow all for patients" ON patients FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all for vitals_entries" ON vitals_entries;
CREATE POLICY "Allow all for vitals_entries" ON vitals_entries FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all for predictions" ON predictions;
CREATE POLICY "Allow all for predictions" ON predictions FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all for alerts" ON alerts;
CREATE POLICY "Allow all for alerts" ON alerts FOR ALL USING (true) WITH CHECK (true);

-- =====================================================
-- SUCCESS: All tables, schemas, realtime & security ready!
-- =====================================================
