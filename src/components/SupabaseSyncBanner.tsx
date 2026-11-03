import React, { useState, useEffect } from 'react';
import { checkSupabaseHealth, SupabaseHealth } from '../services/supabaseClient';
import { syncLocalDataToSupabase, getLocalPatients } from '../services/api';
import { Database, CheckCircle2, AlertTriangle, ExternalLink, Copy, Check, RefreshCw, X, Cloud, HardDrive } from 'lucide-react';

const MIGRATION_SQL = `-- =====================================================
-- SUPABASE DATABASE MIGRATION — SepsisCDSS v2.0 Pro
-- Run this in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/zmasqfxvafyctvsinrfk/sql/new
-- =====================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS users (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL DEFAULT 'demo_hash',
  role TEXT NOT NULL DEFAULT 'doctor' CHECK (role IN ('doctor', 'nurse', 'admin')),
  department TEXT DEFAULT 'ICU / Critical Care',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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

CREATE TABLE IF NOT EXISTS predictions (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  vitals_entry_id UUID NOT NULL REFERENCES vitals_entries(id) ON DELETE CASCADE,
  risk_score REAL NOT NULL,
  risk_tier TEXT NOT NULL CHECK (risk_tier IN ('Low', 'Moderate', 'High')),
  model_used TEXT DEFAULT 'Not specified',
  confidence_score REAL DEFAULT 94.8,
  rf_score REAL,
  xgb_score REAL,
  lgbm_score REAL,
  shap_top_factors JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alerts (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  prediction_id UUID REFERENCES predictions(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  risk_level TEXT NOT NULL DEFAULT 'High',
  acknowledged BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patients_patient_code ON patients(patient_code);
CREATE INDEX IF NOT EXISTS idx_vitals_patient_id ON vitals_entries(patient_id);
CREATE INDEX IF NOT EXISTS idx_predictions_patient_id ON predictions(patient_id);
CREATE INDEX IF NOT EXISTS idx_alerts_patient_id ON alerts(patient_id);

DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE patients; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE vitals_entries; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE predictions; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE alerts; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;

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
`;

export const SupabaseSyncBanner: React.FC = () => {
  const [health, setHealth] = useState<SupabaseHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const checkHealth = async () => {
    setLoading(true);
    try {
      const res = await checkSupabaseHealth();
      setHealth(res);
    } catch (e) {
      console.warn('Check Supabase health error:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const handleCopy = () => {
    navigator.clipboard.writeText(MIGRATION_SQL);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      // Re-verify health first
      const freshHealth = await checkSupabaseHealth();
      setHealth(freshHealth);

      if (!freshHealth.allTablesReady) {
        setSyncResult('⚠️ Tables not detected yet in Supabase. Please paste and run the SQL in your Supabase SQL editor first, then click Verify again.');
        setSyncing(false);
        return;
      }

      const res = await syncLocalDataToSupabase();
      if (res.error) {
        setSyncResult(`Error syncing: ${res.error}`);
      } else {
        setSyncResult(`🎉 Success! Synced ${res.syncedCount} local patient(s) directly to your Supabase Cloud Database.`);
      }
    } catch (err: any) {
      setSyncResult(`Sync error: ${err.message}`);
    } finally {
      setSyncing(false);
    }
  };

  if (!health || dismissed) return null;

  const localCount = getLocalPatients().length;

  return (
    <>
      {/* ── TOP STATUS BAR ── */}
      <div className={`w-full px-4 py-2 text-xs border-b transition-all flex flex-wrap items-center justify-between gap-2 ${
        health.allTablesReady
          ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
          : 'bg-amber-950/50 border-amber-500/40 text-amber-200'
      }`}>
        <div className="flex items-center space-x-2.5">
          {health.allTablesReady ? (
            <>
              <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34D399]" />
              <span className="font-bold flex items-center gap-1.5">
                <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                <span>Supabase Cloud Database Active</span>
                <span className="opacity-70 font-mono text-[11px]">({health.projectId})</span>
              </span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 animate-bounce" />
              <div>
                <span className="font-extrabold text-amber-300">Action Required:</span>{' '}
                <span>Supabase connected ({health.projectId}), but database tables are missing in cloud schema.</span>{' '}
                <span className="text-amber-400 font-semibold inline-flex items-center gap-1 ml-1">
                  <HardDrive className="w-3 h-3 inline" />
                  ({localCount} patient{localCount === 1 ? '' : 's'} safely saved locally)
                </span>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center space-x-2">
          {!health.allTablesReady && (
            <button
              onClick={() => setShowModal(true)}
              className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-[11px] shadow-sm hover:brightness-110 flex items-center space-x-1 cursor-pointer transition-all"
            >
              <Database className="w-3.5 h-3.5" />
              <span>1-Click Table Setup & Sync</span>
            </button>
          )}

          <button
            onClick={() => setShowModal(true)}
            className="px-2 py-1 rounded bg-black/40 hover:bg-black/60 text-[11px] border border-white/10 text-slate-300 hover:text-white transition-all cursor-pointer"
          >
            Details
          </button>

          <button
            onClick={() => setDismissed(true)}
            className="p-1 text-slate-400 hover:text-white transition-colors"
            title="Dismiss banner"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ── MODAL: SUPABASE 1-CLICK TABLE SETUP & DIAGNOSTIC ── */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
          <div className="relative w-full max-w-2xl bg-[#0B0F19] border border-cyan-500/30 rounded-2xl shadow-2xl p-6 text-slate-200 max-h-[90vh] overflow-y-auto">
            
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-4 border-b border-cyan-500/20">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center shadow-[0_0_15px_rgba(0,229,255,0.2)]">
                  <Database className="w-5 h-5 text-[#00E5FF]" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white font-header">Supabase Cloud Database Status & Setup</h3>
                  <p className="text-xs text-slate-400">Project ID: <span className="font-mono text-cyan-300">{health.projectId}</span></p>
                </div>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Table Diagnostics */}
            <div className="my-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Cloud Schema Verification:</span>
                <button
                  onClick={checkHealth}
                  disabled={loading}
                  className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center space-x-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                  <span>Recheck Status</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {health.tables.map((t) => (
                  <div
                    key={t.name}
                    className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                      t.exists
                        ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300'
                        : 'bg-red-950/20 border-red-500/30 text-red-300'
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-semibold">{t.name}</span>
                    </div>
                    {t.exists ? (
                      <span className="flex items-center space-x-1 text-emerald-400 font-bold text-[11px]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Ready</span>
                      </span>
                    ) : (
                      <span className="flex items-center space-x-1 text-red-400 font-bold text-[11px]">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Missing</span>
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Step-by-Step Fix Guide */}
            {!health.allTablesReady && (
              <div className="p-4 rounded-xl bg-cyan-950/20 border border-cyan-500/30 space-y-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-extrabold text-white uppercase tracking-wider flex items-center gap-1.5">
                    <span>⚡ How to Activate Cloud Storage (30 Seconds):</span>
                  </h4>
                  <p className="text-xs text-slate-300">
                    Your Supabase keys are configured, but PostgreSQL requires creating the tables once. Follow these 2 quick steps:
                  </p>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-start space-x-2.5">
                    <span className="w-5 h-5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 font-bold flex items-center justify-center shrink-0 text-[11px]">1</span>
                    <div className="flex-1 flex items-center justify-between gap-2">
                      <span className="text-slate-200">Copy the full SQL table migration script:</span>
                      <button
                        onClick={handleCopy}
                        className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center space-x-1.5 shrink-0 transition-all cursor-pointer shadow-[0_0_12px_rgba(0,229,255,0.3)]"
                      >
                        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copied ? 'Copied to Clipboard!' : 'Copy SQL Script'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-start space-x-2.5">
                    <span className="w-5 h-5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 font-bold flex items-center justify-center shrink-0 text-[11px]">2</span>
                    <div className="flex-1 flex items-center justify-between gap-2">
                      <span className="text-slate-200">Open your Supabase SQL Editor and click <strong className="text-cyan-300">Run</strong>:</span>
                      <a
                        href={health.sqlEditorUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/20 text-white font-bold text-xs flex items-center space-x-1.5 shrink-0 transition-all"
                      >
                        <span>Open SQL Editor</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>

                {/* Live Verification & Auto-Sync Button */}
                <div className="pt-2 border-t border-cyan-500/20 flex flex-col sm:flex-row items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">
                    After clicking <strong>Run</strong> in Supabase, verify here:
                  </span>
                  <button
                    onClick={handleSync}
                    disabled={syncing}
                    className="w-full sm:w-auto px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-extrabold text-xs flex items-center justify-center space-x-2 hover:brightness-110 shadow-[0_0_15px_rgba(16,185,129,0.3)] cursor-pointer transition-all disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    <span>{syncing ? 'Verifying & Syncing...' : 'Verify & Sync Cloud Database'}</span>
                  </button>
                </div>

                {syncResult && (
                  <div className={`p-3 rounded-xl text-xs font-semibold ${
                    syncResult.startsWith('🎉') ? 'bg-emerald-950/40 border border-emerald-500/40 text-emerald-300' : 'bg-amber-950/40 border border-amber-500/40 text-amber-300'
                  }`}>
                    {syncResult}
                  </div>
                )}
              </div>
            )}

            {health.allTablesReady && (
              <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/30 text-xs space-y-3">
                <div className="flex items-center space-x-2 text-emerald-300 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>All 5 Clinical Database Tables are Live & Receiving Data in Real-Time!</span>
                </div>
                <p className="text-slate-300 text-[11px]">
                  Every new patient, vitals assessment, risk prediction, and clinical alert is now automatically synchronized with your Supabase cloud PostgreSQL database.
                </p>
                <div className="pt-2">
                  <button
                    onClick={handleSync}
                    disabled={syncing}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                    <span>{syncing ? 'Syncing...' : 'Upload Any Unsynced Local Patients to Cloud'}</span>
                  </button>
                </div>
                {syncResult && (
                  <div className="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs font-semibold">
                    {syncResult}
                  </div>
                )}
              </div>
            )}

            {/* Close Button */}
            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold transition-all cursor-pointer"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}
    </>
  );
};
