import React, { useState, useEffect } from 'react';
import { User, Patient } from '../types';
import { getLocalPatients, fetchAlerts, acknowledgeAlert } from '../services/api';
import {
  HeartPulse, Activity, AlertTriangle, CheckCircle2, Clock, Users,
  Droplet, Syringe, TestTube, Heart, ArrowRight, ShieldAlert,
  Send, PhoneCall, Bed, UserCheck, Stethoscope, ChevronRight,
  Sparkles, Check, RefreshCw
} from 'lucide-react';
import { ResuscitationBundleTracker } from './ResuscitationBundleTracker';

interface NursingStationProps {
  currentUser: User;
  onNavigateTab: (tab: string) => void;
  onSelectPatient: (patientId: string) => void;
}

export const NursingStation: React.FC<NursingStationProps> = ({
  currentUser,
  onNavigateTab,
  onSelectPatient
}) => {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [sbarNote, setSbarNote] = useState({
    bed: 'Bed 01',
    situation: 'Patient presenting with febrile spike (38.9°C), HR 118 bpm, tachypnea.',
    background: 'Post-operative colectomy Day 2, history of Type 2 Diabetes.',
    assessment: 'Sepsis Risk 91.4% (High Risk Tier). Serum lactate elevated at 4.2 mmol/L.',
    recommendation: 'Completed blood cultures. Initiate empiric IV Zosyn + fluid bolus.'
  });
  const [sbarSaved, setSbarSaved] = useState(false);
  const [physicianNotified, setPhysicianNotified] = useState(false);

  useEffect(() => {
    const loadedPatients = getLocalPatients();
    setPatients(loadedPatients);

    fetchAlerts().then((data) => {
      setAlerts(data.filter((a: any) => !a.acknowledged));
    });
  }, []);

  const handleAcknowledge = async (alertId: string) => {
    await acknowledgeAlert(alertId);
    setAlerts(prev => prev.filter(a => a.id !== alertId));
  };

  const handleSaveSbar = (e: React.FormEvent) => {
    e.preventDefault();
    setSbarSaved(true);
    setTimeout(() => setSbarSaved(false), 3000);
  };

  const handleNotifyPhysician = () => {
    setPhysicianNotified(true);
    setTimeout(() => setPhysicianNotified(false), 4000);
  };

  // Mock ICU Pod Beds
  const icuBeds = [
    { bedNum: 'Bed 01', status: 'High Risk', patient: patients[0] || null, vitalsDue: '15 mins', nurse: currentUser.name },
    { bedNum: 'Bed 02', status: 'Moderate', patient: patients[1] || null, vitalsDue: '45 mins', nurse: currentUser.name },
    { bedNum: 'Bed 03', status: 'Stable', patient: patients[2] || null, vitalsDue: '2 hours', nurse: 'Nurse Alex, RN' },
    { bedNum: 'Bed 04', status: 'Monitoring', patient: patients[3] || null, vitalsDue: '30 mins', nurse: currentUser.name },
    { bedNum: 'Bed 05', status: 'Available', patient: null, vitalsDue: 'Ready', nurse: 'Unassigned' },
    { bedNum: 'Bed 06', status: 'Available', patient: null, vitalsDue: 'Ready', nurse: 'Unassigned' },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      
      {/* ── NURSING STATION HEADER ── */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-purple-950/60 via-[#120D24] to-[#0A0D1A] border border-purple-500/30 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="w-14 h-14 rounded-2xl bg-purple-500/20 border border-purple-400/40 flex items-center justify-center shadow-[0_0_20px_rgba(168,85,247,0.3)] shrink-0">
            <HeartPulse className="w-7 h-7 text-purple-300 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-400/30">
                RN BEDSIDE STATION
              </span>
              <span className="text-xs text-purple-400/80 font-mono">ICU Pod 4 • Day Shift</span>
            </div>
            <h1 className="text-2xl font-black text-white font-header tracking-tight mt-1">
              Bedside Nursing Triage & Care Station
            </h1>
            <p className="text-xs text-purple-200/70">
              Welcome back, <strong className="text-white">{currentUser.name}</strong> • Real-time bedside monitoring & resuscitation protocol execution
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => onNavigateTab('vitals-entry')}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-500 to-indigo-600 text-white font-bold text-xs shadow-lg hover:brightness-110 flex items-center space-x-2 transition-all cursor-pointer"
          >
            <Activity className="w-4 h-4" />
            <span>Record Bedside Vitals</span>
          </button>

          <button
            onClick={handleNotifyPhysician}
            className="px-4 py-2.5 rounded-xl bg-purple-950/80 hover:bg-purple-900 border border-purple-400/40 text-purple-200 font-bold text-xs flex items-center space-x-2 transition-all cursor-pointer"
          >
            <PhoneCall className={`w-4 h-4 ${physicianNotified ? 'text-emerald-400' : 'text-purple-400'}`} />
            <span>{physicianNotified ? 'Attending Intensivist Paged!' : 'Page Attending MD'}</span>
          </button>
        </div>
      </div>

      {/* ── BEDSIDE STATUS METRICS ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-[#0D1120] border border-purple-500/20 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-mono uppercase text-purple-300/70 block">Beds Occupied</span>
            <span className="text-2xl font-black text-white font-header mt-1 block">4 / 6 Beds</span>
            <span className="text-[10px] text-emerald-400 font-mono">2 Pod Beds Clean & Ready</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center">
            <Bed className="w-5 h-5 text-purple-400" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#0D1120] border border-red-500/30 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-mono uppercase text-red-300/70 block">Sepsis Watchlist</span>
            <span className="text-2xl font-black text-red-400 font-header mt-1 block">
              {alerts.length > 0 ? `${alerts.length} Active` : '0 Critical'}
            </span>
            <span className="text-[10px] text-red-400/80 font-mono">Immediate Nursing Response</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5 text-red-400 animate-pulse" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#0D1120] border border-cyan-500/20 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-mono uppercase text-cyan-300/70 block">3h Bundle Compliance</span>
            <span className="text-2xl font-black text-[#00E5FF] font-header mt-1 block">94.2%</span>
            <span className="text-[10px] text-cyan-400/80 font-mono">Surviving Sepsis Standard</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
            <Clock className="w-5 h-5 text-[#00E5FF]" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#0D1120] border border-emerald-500/20 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-mono uppercase text-emerald-300/70 block">Lactate Clearance</span>
            <span className="text-2xl font-black text-emerald-400 font-header mt-1 block">&gt; 20% / 2h</span>
            <span className="text-[10px] text-emerald-400/80 font-mono">Positive Resuscitation</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
            <Droplet className="w-5 h-5 text-emerald-400" />
          </div>
        </div>
      </div>

      {/* ── BEDSIDE TRIAGE QUEUE (BED 01 TO 06) ── */}
      <div className="p-6 rounded-3xl bg-[#0B0F19] border border-purple-500/20 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Bed className="w-5 h-5 text-purple-400" />
            <h2 className="text-base font-bold text-white font-header">ICU Pod Bedside Triage Status</h2>
          </div>
          <button
            onClick={() => onNavigateTab('patients')}
            className="text-xs text-purple-300 hover:text-white flex items-center space-x-1 cursor-pointer"
          >
            <span>Full Patient Directory</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {icuBeds.map((bed) => (
            <div
              key={bed.bedNum}
              className={`p-4 rounded-2xl border transition-all ${
                bed.status === 'High Risk'
                  ? 'bg-red-950/20 border-red-500/40 shadow-[0_0_15px_rgba(239,68,68,0.15)]'
                  : bed.status === 'Moderate'
                  ? 'bg-amber-950/20 border-amber-500/40'
                  : bed.status === 'Available'
                  ? 'bg-slate-900/30 border-white/10 opacity-70'
                  : 'bg-emerald-950/20 border-emerald-500/30'
              }`}
            >
              <div className="flex items-center justify-between pb-2 border-b border-white/10">
                <span className="font-mono font-bold text-white text-xs">{bed.bedNum}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  bed.status === 'High Risk'
                    ? 'bg-red-500/20 text-red-300 border border-red-500/30 animate-pulse'
                    : bed.status === 'Moderate'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : bed.status === 'Available'
                    ? 'bg-slate-800 text-slate-400'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                }`}>
                  {bed.status}
                </span>
              </div>

              {bed.patient ? (
                <div className="py-3 space-y-1.5">
                  <div className="font-semibold text-white text-sm">{bed.patient.name}</div>
                  <div className="text-xs text-slate-400 font-mono">Code: {bed.patient.patient_code} • {bed.patient.age}y / {bed.patient.gender}</div>
                  <div className="text-[11px] text-slate-300 line-clamp-1">Dx: {bed.patient.medical_history || 'Under evaluation'}</div>
                  
                  <div className="pt-2 flex items-center justify-between text-[11px]">
                    <span className="text-purple-300 font-mono">Vitals: {bed.vitalsDue}</span>
                    <button
                      onClick={() => {
                        onSelectPatient(bed.patient!.id);
                        onNavigateTab('vitals-entry');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/40 text-purple-200 border border-purple-400/30 font-bold transition-all cursor-pointer"
                    >
                      Assess Vitals →
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-slate-500 font-mono">
                  Bed Sanitized & Available for Admission
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ── TWO COLUMN SECTION: 3-HOUR BUNDLE TRACKER & SBAR HANDOVER ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Surviving Sepsis Campaign 3-Hour Bundle Tracker */}
        <div className="p-6 rounded-3xl bg-[#0B0F19] border border-purple-500/20 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-purple-500/20">
            <div className="flex items-center space-x-2">
              <Clock className="w-5 h-5 text-purple-400" />
              <h3 className="text-sm font-bold text-white font-header">3-Hour Sepsis Bundle Tracker</h3>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-purple-500/20 text-purple-300 border border-purple-400/30">
              Bedside Protocol
            </span>
          </div>

          <ResuscitationBundleTracker />
        </div>

        {/* Nursing SBAR Shift Handover Log */}
        <div className="p-6 rounded-3xl bg-[#0B0F19] border border-purple-500/20 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-purple-500/20">
            <div className="flex items-center space-x-2">
              <UserCheck className="w-5 h-5 text-purple-400" />
              <h3 className="text-sm font-bold text-white font-header">SBAR Shift Handover Note</h3>
            </div>
            <span className="text-xs text-slate-400 font-mono">Clinical Handoff</span>
          </div>

          <form onSubmit={handleSaveSbar} className="space-y-3 text-xs">
            <div>
              <label className="block text-[11px] font-mono text-purple-300 uppercase mb-1">
                <strong>S</strong> - Situation
              </label>
              <textarea
                rows={2}
                value={sbarNote.situation}
                onChange={e => setSbarNote({ ...sbarNote, situation: e.target.value })}
                className="w-full bg-black/40 border border-white/10 rounded-xl p-2.5 text-slate-200 focus:border-purple-400 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono text-purple-300 uppercase mb-1">
                <strong>B</strong> - Background
              </label>
              <textarea
                rows={2}
                value={sbarNote.background}
                onChange={e => setSbarNote({ ...sbarNote, background: e.target.value })}
                className="w-full bg-black/40 border border-white/10 rounded-xl p-2.5 text-slate-200 focus:border-purple-400 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono text-purple-300 uppercase mb-1">
                <strong>A</strong> - Assessment
              </label>
              <textarea
                rows={2}
                value={sbarNote.assessment}
                onChange={e => setSbarNote({ ...sbarNote, assessment: e.target.value })}
                className="w-full bg-black/40 border border-white/10 rounded-xl p-2.5 text-slate-200 focus:border-purple-400 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono text-purple-300 uppercase mb-1">
                <strong>R</strong> - Recommendation
              </label>
              <textarea
                rows={2}
                value={sbarNote.recommendation}
                onChange={e => setSbarNote({ ...sbarNote, recommendation: e.target.value })}
                className="w-full bg-black/40 border border-white/10 rounded-xl p-2.5 text-slate-200 focus:border-purple-400 outline-none"
              />
            </div>

            <div className="pt-2 flex items-center justify-between">
              <span className="text-[11px] text-slate-400 font-mono">
                {sbarSaved ? '✓ Logged to Nursing EMR!' : 'SBAR standards compliant'}
              </span>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer shadow-[0_0_15px_rgba(168,85,247,0.3)]"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Save Handover Note</span>
              </button>
            </div>
          </form>
        </div>

      </div>

    </div>
  );
};
