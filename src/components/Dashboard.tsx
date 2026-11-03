import React, { useEffect, useState } from 'react';
import { DashboardSummary, Patient, User } from '../types';
import { fetchDashboardSummary, fetchPatients } from '../services/api';
import { GeminiBrainChat } from './GeminiBrainChat';
import { VitalsWaveform } from './VitalsWaveform';
import { Users, AlertTriangle, ShieldAlert, CheckCircle, Activity, ArrowUpRight, TrendingUp, BarChart2, Zap, Sparkles, Sliders, ChevronRight, Layers, Clock, Flame, Brain } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, AreaChart, Area } from 'recharts';

// Animated counter hook for KPI cards
const useAnimatedCounter = (end: number, duration: number = 1200) => {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (end === 0) return;
    let startTime: number | null = null;
    const step = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
      setCount(Math.round(eased * end));
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, [end, duration]);
  return count;
};

const getGreeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
};

interface DashboardProps {
  currentUser?: User | null;
  onSelectPatient: (patientId: string) => void;
  onNavigateTab: (tab: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ currentUser, onSelectPatient, onNavigateTab }) => {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      try {
        const [data, loadedPatients] = await Promise.all([fetchDashboardSummary(), fetchPatients()]);
        if (isMounted) {
          setSummary(data);
          setPatients(loadedPatients);
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Unable to load dashboard records.');
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };
    loadData();
    return () => { isMounted = false; };
  }, []);

  // Fallback summary guard if summary is null
  const activeSummary = summary || {
    total_patients: 0,
    unscored_patients: 0,
    high_risk_patients: 0,
    moderate_risk_patients: 0,
    low_risk_patients: 0,
    active_alerts_count: 0,
    recent_alerts: [],
    model_benchmarks: {
      dataset: 'Model metrics unavailable',
      models: []
    },
    predictions_sparkline: []
  };

  // Animated counters (Must be called unconditionally BEFORE early returns!)
  const animTotal = useAnimatedCounter(activeSummary.total_patients);
  const animHigh = useAnimatedCounter(activeSummary.high_risk_patients);
  const animMod = useAnimatedCounter(activeSummary.moderate_risk_patients);
  const animLow = useAnimatedCounter(activeSummary.low_risk_patients);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center space-y-4 clay-card p-8 border border-cyan-500/40 rounded-3xl">
          <Activity className="w-10 h-10 text-[#00E5FF] animate-spin" />
          <span className="text-xs font-mono font-bold text-cyan-200/80">Loading Clinical Command Center...</span>
          <span className="text-[11px] font-mono text-[#00E5FF]/60">Clinical decision support</span>
        </div>
      </div>
    );
  }
  if (loadError && !summary) {
    return (
      <div role="alert" className="mx-auto max-w-3xl rounded-2xl border border-amber-500/40 bg-amber-950/30 p-6 text-sm text-amber-100">
        Dashboard data could not be loaded: {loadError}
      </div>
    );
  }

  // Risk Donut Chart Data
  const riskDonutData = [
    { name: 'High Risk (>70%)', value: activeSummary.high_risk_patients, color: '#EF4444' },
    { name: 'Moderate Risk (35-70%)', value: activeSummary.moderate_risk_patients, color: '#F59E0B' },
    { name: 'Low Risk (<35%)', value: activeSummary.low_risk_patients, color: '#10B981' }
  ];

  // ML Model Benchmarks Bar Data
  const modelBarData = activeSummary.model_benchmarks.models.map(m => ({
    name: m.name,
    AUROC: m.auroc,
    Sensitivity: m.sensitivity / 100.0
  }));
  const departmentGroups = [...new Set(patients.map((patient) => patient.department || 'Unassigned'))]
    .map((department) => ({
      department,
      patients: patients.filter((patient) => (patient.department || 'Unassigned') === department),
    }));

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      
      {/* ── VERTICAL SECTION 1: WELCOME BANNER & LIVE CONTROL BAR ───────────── */}
      <div className="clay-card p-6 border border-cyan-500/40 relative overflow-hidden backdrop-blur-2xl">
        <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/10 rounded-full filter blur-3xl pointer-events-none -mr-20 -mt-20"></div>
        <div className="absolute bottom-0 left-0 w-64 h-64 bg-purple-500/8 rounded-full filter blur-3xl pointer-events-none -ml-16 -mb-16"></div>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
          <div>
            <div className="flex items-center space-x-2 mb-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[#00E5FF] animate-pulse shadow-[0_0_10px_#00E5FF]" />
              <span className="text-xs font-mono font-bold text-[#00E5FF] uppercase tracking-wider">Configured backend records</span>
              <span className="text-[10px] font-mono text-cyan-300/50 ml-2">•</span>
              <span className="text-[10px] font-mono text-cyan-300/50 ml-1">{new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span>
            </div>
            <h1 className="text-3xl font-extrabold font-header text-white tracking-tight mt-1">
              {getGreeting()}, {currentUser?.name || 'Practitioner'} 👋
            </h1>
            <p className="text-xs text-cyan-200/70 mt-1.5 max-w-xl leading-relaxed">
              Patient records and recorded model outputs from the configured backend. No real-time monitor feed is connected.
            </p>
            <div className="flex items-center space-x-3 mt-3">
              <span className="text-[10px] font-mono px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 font-bold">
                Predictions and SHAP require a trained model artifact
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => onNavigateTab('vitals-entry')}
              className="px-4 py-2.5 clay-btn-primary text-slate-950 font-bold text-xs flex items-center space-x-2 cursor-pointer"
            >
              <Activity className="w-4 h-4" />
              <span>Evaluate Patient Vitals</span>
            </button>

            <button
              onClick={() => onNavigateTab('patients')}
              className="px-4 py-2.5 rounded-xl bg-black/60 border border-cyan-500/30 text-white font-semibold text-xs hover:border-[#00E5FF] transition-all flex items-center space-x-2 cursor-pointer"
            >
              <Users className="w-4 h-4 text-[#00E5FF]" />
              <span>Patient Directory</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── EMERGENCY HIGH RISK CRITICAL BANNER ───────────────────────────────── */}
      {activeSummary.high_risk_patients > 0 && (
        <div className="clay-card p-5 border border-red-500/50 bg-red-950/20 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-alert-pulse">
          <div className="flex items-center space-x-3.5">
            <div className="p-3 rounded-2xl bg-red-500/20 text-red-400 border border-red-500/40 shadow-[0_0_15px_rgba(239,68,68,0.3)]">
              <ShieldAlert className="w-6 h-6 animate-bounce" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xs font-mono font-extrabold text-red-400 uppercase tracking-wider">HIGH MODEL-TIER OUTPUT</span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-red-500/30 text-white font-bold">{activeSummary.high_risk_patients} recorded prediction(s)</span>
              </div>
              <p className="text-xs text-slate-200 mt-1 font-semibold">Experimental model threshold only; review the patient record and use qualified clinical judgment.</p>
            </div>
          </div>

          <button
            onClick={() => onNavigateTab('alerts')}
            className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-all shadow-[0_0_20px_rgba(239,68,68,0.4)] flex items-center space-x-1.5 cursor-pointer"
          >
            <span>Review Alerts</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ── VERTICAL SECTION 2: SEPSIS RISK KPI METRICS ────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        
        {/* Total Patients */}
        <div className="clay-card p-5 border border-cyan-500/40 relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-cyan-200/80 uppercase font-bold tracking-wider">Total Patients</span>
            <div className="p-2.5 rounded-xl bg-cyan-500/20 text-[#00E5FF] shadow-[0_0_15px_rgba(0,229,255,0.3)]">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold font-mono text-white tracking-tight">{animTotal}</span>
            <span className="text-xs text-[#00E5FF] font-mono font-bold">Monitored</span>
          </div>
          <p className="text-[11px] text-cyan-200/60 mt-2 font-sans">Active ICU & Surgical Units</p>
        </div>

        {/* High Risk Patients */}
        <div className="clay-card p-5 border border-red-500/50 bg-red-950/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-red-400 uppercase font-bold tracking-wider">High Risk (&gt;70%)</span>
            <div className="p-2.5 rounded-xl bg-red-500/20 text-red-400 shadow-[0_0_15px_rgba(239,68,68,0.3)]">
              <ShieldAlert className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold font-mono text-red-400 text-shadow-red tracking-tight">{animHigh}</span>
            <span className="text-xs text-red-400 font-mono font-bold">Critical</span>
          </div>
          <p className="text-[11px] text-red-300/60 mt-2 font-sans">Requires Immediate Intervention</p>
        </div>

        {/* Moderate Risk Patients */}
        <div className="clay-card p-5 border border-amber-500/40 bg-amber-950/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-amber-400 uppercase font-bold tracking-wider">Moderate Risk (35-70%)</span>
            <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.3)]">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold font-mono text-amber-400 tracking-tight">{animMod}</span>
            <span className="text-xs text-amber-400 font-mono font-bold">Elevated</span>
          </div>
          <p className="text-[11px] text-amber-300/60 mt-2 font-sans">Hourly Vitals Monitoring</p>
        </div>

        {/* Low Risk Patients */}
        <div className="clay-card p-5 border border-emerald-500/40 bg-emerald-950/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-emerald-400 uppercase font-bold tracking-wider">Low Risk (&lt;35%)</span>
            <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.3)]">
              <CheckCircle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold font-mono text-emerald-400 tracking-tight">{animLow}</span>
            <span className="text-xs text-emerald-400 font-mono font-bold">Stable</span>
          </div>
          <p className="text-[11px] text-emerald-300/60 mt-2 font-sans">Routine Physiological Range</p>
        </div>
      </div>

      {/* ── VERTICAL FEATURE ARCHITECTURE (STACKED FEATURES) ────────────────────── */}
      <div className="space-y-8">

        {/* ── VERTICAL FEATURE 1: PATIENT RISK DISTRIBUTION ───────────────────── */}
        <div className="clay-card p-6 border border-cyan-500/30">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-cyan-500/20">
            <div>
              <div className="flex items-center space-x-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold text-slate-950 bg-[#00E5FF]">FEATURE 01</span>
                <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                  <BarChart2 className="w-5 h-5 text-[#00E5FF]" />
                  <span>Patient Risk Tier Distribution</span>
                </h2>
              </div>
              <p className="text-xs text-cyan-200/70 mt-1">Recorded model score tiers; thresholds are experimental and not clinically validated.</p>
            </div>
            <span className="text-xs font-mono text-cyan-400/80 bg-cyan-500/10 px-3 py-1.5 rounded-xl border border-cyan-500/30 font-semibold self-start md:self-auto">
              Cohort Size: {activeSummary.total_patients} Patients
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">
            
            {/* Donut Chart */}
            <div className="h-64 relative flex items-center justify-center lg:col-span-1">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={riskDonutData}
                    cx="50%"
                    cy="50%"
                    innerRadius={65}
                    outerRadius={90}
                    paddingAngle={6}
                    dataKey="value"
                  >
                    {riskDonutData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} stroke="#060810" strokeWidth={3} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: '#060810', borderColor: '#00E5FF', borderRadius: '12px', fontSize: '12px', color: '#FFF' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                <span className="text-3xl font-extrabold font-mono text-white">{activeSummary.total_patients}</span>
                <span className="text-[10px] font-mono text-cyan-200/60 uppercase">TOTAL COHORT</span>
              </div>
            </div>

            {/* Vertical Detail Breakdown */}
            <div className="lg:col-span-2 space-y-4">
              
              <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-3.5 h-3.5 rounded-full bg-red-500 shadow-[0_0_10px_#EF4444]" />
                  <div>
                    <span className="text-xs font-bold text-white block">High model tier (&gt;70%)</span>
                    <span className="text-[11px] text-red-300/70">Prototype score band; not a clinical classification</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xl font-bold font-mono text-red-400">{activeSummary.high_risk_patients}</span>
                  <span className="text-[11px] text-red-300/60 block">Patients</span>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-3.5 h-3.5 rounded-full bg-amber-500 shadow-[0_0_10px_#F59E0B]" />
                  <div>
                    <span className="text-xs font-bold text-white block">Moderate model tier (35–70%)</span>
                    <span className="text-[11px] text-amber-300/70">Prototype score band; not a monitoring recommendation</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xl font-bold font-mono text-amber-400">{activeSummary.moderate_risk_patients}</span>
                  <span className="text-[11px] text-amber-300/60 block">Patients</span>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-3.5 h-3.5 rounded-full bg-emerald-500 shadow-[0_0_10px_#10B981]" />
                  <div>
                    <span className="text-xs font-bold text-white block">Low Sepsis Risk Tier (&lt;35%)</span>
                    <span className="text-[11px] text-emerald-300/70">Normal physiological parameters within safe range</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xl font-bold font-mono text-emerald-400">{activeSummary.low_risk_patients}</span>
                  <span className="text-[11px] text-emerald-300/60 block">Patients</span>
                </div>
              </div>

              {/* LIVE ECG & SPO2 WAVEFORMS */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                <VitalsWaveform type="ecg" bpm={86} />
                <VitalsWaveform type="spo2" />
              </div>

            </div>

          </div>
        </div>

        {/* ── VERTICAL FEATURE 2: MACHINE LEARNING BENCHMARKS ──────────────────── */}
        <div className="clay-card p-6 border border-purple-500/30">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-purple-500/20">
            <div>
              <div className="flex items-center space-x-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold text-slate-950 bg-purple-400">FEATURE 02</span>
                <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                  <Zap className="w-5 h-5 text-purple-400" />
                  <span>Measured Model Evaluation</span>
                </h2>
              </div>
              <p className="text-xs text-purple-200/70 mt-1">{activeSummary.model_benchmarks.dataset}</p>
            </div>
            <span className="text-xs px-3 py-1.5 rounded-xl bg-purple-500/20 text-purple-300 font-mono font-bold border border-purple-400/40 self-start md:self-auto">
              {modelBarData.length ? 'Trained artifact loaded' : 'No trained artifact'}
            </span>
          </div>

          {modelBarData.length ? <div className="h-64 mb-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={modelBarData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                <XAxis dataKey="name" stroke="#A78BFA" fontSize={12} fontWeight="bold" />
                <YAxis stroke="#A78BFA" fontSize={12} domain={[0, 1]} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#060810', borderColor: '#7B39FC', borderRadius: '12px', fontSize: '12px', color: '#FFF' }}
                />
                <Bar dataKey="AUROC" fill="#00E5FF" radius={[6, 6, 0, 0]} name="AUROC Discrimination" />
                <Bar dataKey="Sensitivity" fill="#7B39FC" radius={[6, 6, 0, 0]} name="Sensitivity" />
              </BarChart>
            </ResponsiveContainer>
          </div> : <p className="py-16 text-center text-sm text-slate-400">Evaluation metrics will appear after training a model with a labeled dataset.</p>}

          <div className="p-4 rounded-2xl bg-black/40 border border-purple-500/30 text-xs text-purple-200/80 flex flex-col md:flex-row md:items-center justify-between gap-3 font-mono">
            <span>Metrics are measured on the uploaded file's stratified row holdout; they are not external or clinical validation.</span>
          </div>
        </div>

        {/* ── VERTICAL FEATURE 3: 24-HOUR ICU RISK TREND ANALYTICS ─────────────── */}
        <div className="clay-card p-6 border border-teal-500/30">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-teal-500/20">
            <div>
              <div className="flex items-center space-x-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold text-slate-950 bg-teal-300">FEATURE 03</span>
                <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                  <TrendingUp className="w-5 h-5 text-teal-300" />
                  <span>24-Hour Sepsis Risk Evaluation Trends</span>
                </h2>
              </div>
              <p className="text-xs text-teal-100/70 mt-1">Counts of recorded evaluations grouped into four-hour buckets over the current day.</p>
            </div>
            <span className="text-xs font-mono text-teal-300/80 bg-teal-500/10 px-3 py-1.5 rounded-xl border border-teal-500/30 font-semibold self-start md:self-auto">
              Current Day · 4-Hour Buckets
            </span>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activeSummary.predictions_sparkline} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="totalGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00E5FF" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#00E5FF" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="highGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#EF4444" stopOpacity={0.5} />
                    <stop offset="95%" stopColor="#EF4444" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="hour" stroke="#94A3B8" fontSize={12} />
                <YAxis stroke="#94A3B8" fontSize={12} />
                <Tooltip contentStyle={{ backgroundColor: '#060810', borderColor: '#00E5FF', borderRadius: '12px', fontSize: '12px' }} />
                <Area type="monotone" dataKey="total" stroke="#00E5FF" strokeWidth={2} fillOpacity={1} fill="url(#totalGrad)" name="Total Evaluations" />
                <Area type="monotone" dataKey="high_risk" stroke="#EF4444" strokeWidth={2} fillOpacity={1} fill="url(#highGrad)" name="High-tier Predictions" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* ── VERTICAL FEATURE 4: REAL-TIME EMERGENCY ALERTS TIMELINE FEED ────── */}
        <div className="clay-card p-6 border border-amber-500/30">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-amber-500/20">
            <div>
              <div className="flex items-center space-x-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold text-slate-950 bg-amber-400">FEATURE 04</span>
                <h2 className="text-lg font-bold text-[#FFFFFF] flex items-center space-x-2">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                  <span>Recorded Clinical Alerts</span>
                </h2>
              </div>
              <p className="text-xs text-amber-200/70 mt-1">Recorded alerts that may require clinician review.</p>
            </div>
            <button
              onClick={() => onNavigateTab('alerts')}
              className="text-xs font-mono font-bold text-[#00E5FF] hover:underline flex items-center space-x-1 self-start md:self-auto cursor-pointer"
            >
              <span>View All System Alerts ({activeSummary.active_alerts_count})</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3">
            {activeSummary.recent_alerts.length === 0 ? (
              <div className="text-center py-10 p-4 rounded-2xl bg-black/30 border border-amber-500/20">
                <CheckCircle className="w-8 h-8 text-emerald-400 mx-auto mb-2 opacity-80" />
                <p className="text-xs text-slate-300 font-semibold">No unacknowledged alerts are recorded.</p>
                <p className="text-[11px] text-cyan-200/60 mt-1">This does not indicate that patients are stable.</p>
              </div>
            ) : (
              activeSummary.recent_alerts.map((alert) => (
                <div
                  key={alert.id}
                  onClick={() => onSelectPatient(alert.patient_id)}
                  className="p-4 rounded-2xl bg-black/50 border border-red-500/40 hover:border-red-400 transition-all cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-3 group"
                >
                  <div className="flex items-start space-x-3">
                    <div className="p-2.5 rounded-xl bg-red-500/20 text-red-400 border border-red-500/40 shadow-[0_0_10px_rgba(239,68,68,0.3)]">
                      <Flame className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-xs text-white">{alert.patient_name}</span>
                        <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-red-500/20 text-red-400 font-bold border border-red-500/30">
                          {alert.patient_code}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1 leading-relaxed">{alert.message}</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end space-x-4 border-t md:border-t-0 border-white/10 pt-2 md:pt-0">
                    <span className="text-[11px] text-cyan-200/60 font-mono flex items-center space-x-1">
                      <Clock className="w-3.5 h-3.5 text-cyan-400" />
                      <span>{new Date(alert.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </span>
                    <span className="text-xs font-bold text-[#00E5FF] group-hover:translate-x-1 transition-transform flex items-center">
                      Evaluate &rarr;
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* ── VERTICAL FEATURE 5: ICU SEPSIS WARD HEATMAP & BED OCCUPANCY ─────────────────── */}
        <div className="clay-card p-6 border border-cyan-500/40">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-cyan-500/20">
            <div>
              <div className="flex items-center space-x-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold text-slate-950 bg-[#00E5FF]">FEATURE 05</span>
                <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                  <Layers className="w-5 h-5 text-[#00E5FF]" />
                  <span>Patient Assignments by Department</span>
                </h2>
              </div>
              <p className="text-xs text-cyan-200/70 mt-1">Patient and bed assignments from stored records. This is not a bed-occupancy or real-time monitoring feed.</p>
            </div>
            <div className="flex items-center space-x-3 text-xs font-mono">
              <span className="flex items-center space-x-1"><span className="w-2.5 h-2.5 rounded bg-red-500 inline-block"></span><span className="text-red-400">High Risk</span></span>
              <span className="flex items-center space-x-1"><span className="w-2.5 h-2.5 rounded bg-amber-500 inline-block"></span><span className="text-amber-300">Moderate</span></span>
              <span className="flex items-center space-x-1"><span className="w-2.5 h-2.5 rounded bg-emerald-500 inline-block"></span><span className="text-emerald-400">Low Risk</span></span>
              <span className="flex items-center space-x-1"><span className="w-2.5 h-2.5 rounded bg-slate-500 inline-block"></span><span className="text-slate-400">Unscored</span></span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {departmentGroups.length > 0 ? departmentGroups.map((unit) => (
              <div key={unit.department} className="p-4 rounded-2xl bg-black/40 border border-cyan-500/20 space-y-3">
                <h3 className="text-xs font-bold text-[#00E5FF] font-mono border-b border-cyan-500/20 pb-2">{unit.department}</h3>
                <div className="grid grid-cols-2 gap-2">
                  {unit.patients.map((patient) => (
                    <div
                      key={patient.id}
                      className={`p-2.5 rounded-xl border text-center font-mono text-xs ${
                        patient.current_risk_tier === 'High' || patient.current_risk_tier === 'Critical'
                          ? 'bg-red-500/20 border-red-500/50 text-red-300'
                          : patient.current_risk_tier === 'Moderate'
                          ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                          : patient.current_risk_tier === 'Low'
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                          : 'bg-slate-700/40 border-slate-600 text-slate-300'
                      }`}
                    >
                      <span className="font-bold block">{patient.bed_number || 'Bed not recorded'}</span>
                      <span className="text-[10px] opacity-80 truncate block">{patient.name}</span>
                      <span className="text-[10px] opacity-80 block">{patient.current_risk_tier || 'Unscored'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )) : (
              <p className="col-span-full rounded-xl border border-cyan-500/20 bg-black/30 px-4 py-8 text-center text-sm text-slate-400">
                No patient assignments are available from the backend.
              </p>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
