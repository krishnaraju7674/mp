import React, { useEffect, useState } from 'react';
import { Patient, PatientHistoryEntry } from '../types';
import { fetchPatientHistory } from '../services/api';
import { ThreeVitalsOrb } from './ThreeVitalsOrb';
import { MedicalReportPanel } from './MedicalReportPanel';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Clock, TrendingUp, TrendingDown, Activity, FileText, Plus, ShieldAlert } from 'lucide-react';

interface PatientMonitoringProps {
  patientId: string;
  onNavigateVitals: () => void;
  onNavigateReport: () => void;
}

export const PatientMonitoring: React.FC<PatientMonitoringProps> = ({
  patientId,
  onNavigateVitals,
  onNavigateReport
}) => {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [history, setHistory] = useState<PatientHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetchPatientHistory(patientId).then((data) => {
      if (!active) return;
      setPatient(data.patient);
      setHistory(data.history);
    }).catch((err) => {
      if (!active) return;
      setError(err instanceof Error ? err.message : 'Unable to load patient observations.');
      setPatient(null);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [patientId]);

  if (loading || !patient) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center space-y-3">
          {error ? <ShieldAlert className="w-10 h-10 text-amber-400" /> : <Activity className="w-10 h-10 text-clinical-teal animate-spin" />}
          <span role={error ? 'alert' : undefined} className="text-xs font-mono text-clinical-muted">
            {error || 'Loading Patient Longitudinal Trajectory...'}
          </span>
        </div>
      </div>
    );
  }

  const latestPred = history[history.length - 1];
  const previousPred = history.length > 1 ? history[history.length - 2] : null;

  // Chart data formatting
  const trendChartData = history.map((h) => ({
    timestamp: h.timestamp,
    RiskScore: h.risk_score,
    SpO2: h.vitals.spo2
  }));

  const riskDirection = !latestPred || !previousPred
    ? 'Insufficient history'
    : latestPred.risk_score > previousPred.risk_score
      ? 'Higher than prior'
      : latestPred.risk_score < previousPred.risk_score
        ? 'Lower than prior'
        : 'No change';

  return (
    <div className="space-y-6">
      
      {/* Patient Header & Quick Stats */}
      <div className="glass-panel p-6 rounded-2xl border border-clinical-border/40 flex flex-col md:flex-row items-center justify-between gap-6">
        
        <div className="flex items-center space-x-4">
          <div className="w-14 h-14 rounded-2xl bg-clinical-teal/10 border border-clinical-teal/30 flex items-center justify-center font-bold text-xl text-clinical-teal font-mono">
            {patient.name.charAt(0)}
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-2xl font-bold font-header text-white">{patient.name}</h1>
              <span className="text-xs font-mono px-2.5 py-0.5 rounded bg-clinical-card border border-clinical-border/40 text-clinical-muted font-bold">
                {patient.patient_code}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-mono text-clinical-muted">
              <span>{patient.age} yrs / {patient.gender}</span>
              <span>•</span>
              <span>Unit: {patient.department} ({patient.bed_number})</span>
              <span>•</span>
              <span>Admitted: {new Date(patient.admission_date).toLocaleDateString()}</span>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-3 w-full md:w-auto">
          <button
            onClick={onNavigateVitals}
            className="flex-1 md:flex-none px-4 py-2.5 rounded-xl bg-gradient-to-r from-clinical-teal to-clinical-cyan text-slate-950 font-bold text-xs shadow-glow-teal flex items-center justify-center space-x-2 hover:opacity-95 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Evaluate New Vitals</span>
          </button>

          <button
            onClick={onNavigateReport}
            className="flex-1 md:flex-none px-4 py-2.5 rounded-xl bg-clinical-card border border-clinical-border/40 text-white font-semibold text-xs hover:border-clinical-teal transition-all flex items-center justify-center space-x-2"
          >
            <FileText className="w-4 h-4 text-clinical-teal" />
            <span>PDF Report</span>
          </button>
        </div>

      </div>

      <MedicalReportPanel patientId={patient.id} canManageAccess patient={patient} />

      {/* Hero 3D Orb & Longitudinal Trajectory Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Current Risk Status Box */}
        <div className="glass-panel p-6 rounded-2xl border border-clinical-border/30 flex flex-col items-center justify-center text-center space-y-4">
          {latestPred ? (
            <ThreeVitalsOrb riskScore={latestPred.risk_score} riskTier={latestPred.risk_tier} />
          ) : (
            <div className="w-full rounded-xl border border-clinical-border/30 bg-clinical-surface p-8 text-sm text-clinical-muted">
              No prediction is recorded for this patient.
            </div>
          )}

          <div className="pt-2 border-t border-clinical-border/20 w-full flex items-center justify-between text-xs font-mono">
            <span className="text-clinical-muted">Prediction comparison:</span>
            <span className="font-bold flex items-center space-x-1 text-clinical-muted">
              {riskDirection === 'Higher than prior' ? <TrendingUp className="w-4 h-4 mr-1" /> :
                riskDirection === 'Lower than prior' ? <TrendingDown className="w-4 h-4 mr-1" /> : null}
              {riskDirection}
            </span>
          </div>
        </div>

        {/* Longitudinal Risk Trend Chart */}
        <div className="glass-panel p-6 rounded-2xl border border-clinical-border/30 lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                <TrendingUp className="w-4 h-4 text-clinical-teal" />
                <span>Longitudinal benchmark classifier scores</span>
              </h3>
              <p className="text-xs text-clinical-muted mt-0.5">Stored model outputs across recorded observations; not clinical risk or diagnosis</p>
            </div>
            <span className="text-xs font-mono text-clinical-teal font-bold">{history.length} Timepoints Logged</span>
          </div>

          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(45, 212, 191, 0.1)" />
                <XAxis dataKey="timestamp" stroke="#8B949E" fontSize={11} />
                <YAxis stroke="#8B949E" fontSize={11} domain={[0, 100]} />
                <Tooltip contentStyle={{ backgroundColor: '#0D1117', borderColor: '#2DD4BF', borderRadius: '8px', fontSize: '12px' }} />
                <Line type="monotone" dataKey="RiskScore" stroke="#2DD4BF" strokeWidth={3} dot={{ r: 5, fill: '#2DD4BF' }} name="Benchmark label score %" />
                <Line type="monotone" dataKey="SpO2" stroke="#00E5C7" strokeWidth={1.5} strokeDasharray="5 5" name="SpO2 %" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>

      {/* Detailed Prediction History Table */}
      <div className="glass-panel p-6 rounded-2xl border border-clinical-border/30 space-y-4">
        <div className="flex items-center justify-between border-b border-clinical-border/30 pb-3">
          <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
            <Clock className="w-4 h-4 text-clinical-teal" />
            <span>Historical Evaluations & SHAP Feature Log</span>
          </h3>
          <span className="text-xs font-mono text-clinical-muted">Recorded model outputs</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-clinical-surface border-b border-clinical-border/40 text-clinical-muted font-mono uppercase">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Benchmark Label Score</th>
                <th className="px-4 py-3">Stored Model Class</th>
                <th className="px-4 py-3">Model Engine</th>
                <th className="px-4 py-3">Top SHAP Drivers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-clinical-border/20">
              {history.map((entry, idx) => (
                <tr key={idx} className="hover:bg-clinical-card/40 transition-colors">
                  <td className="px-4 py-3 font-mono text-white">{entry.timestamp}</td>
                  <td className="px-4 py-3 font-mono font-bold text-sm text-clinical-teal">
                    {entry.risk_score.toFixed(1)}%
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] uppercase border ${
                      entry.risk_tier === 'High' ? 'bg-clinical-red/20 text-clinical-red border-clinical-red/40' :
                      entry.risk_tier === 'Moderate' ? 'bg-clinical-amber/20 text-clinical-amber border-clinical-amber/40' :
                      'bg-clinical-emerald/20 text-clinical-emerald border-clinical-emerald/40'
                    }`}>
                      {entry.risk_tier}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-clinical-muted">{entry.model_used}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {entry.shap_top_factors.slice(0, 2).map((f, i) => (
                        <span key={i} className="text-[10px] px-2 py-0.5 rounded bg-clinical-surface border border-clinical-border/30 text-clinical-text font-mono">
                          {f.factor}: {f.value}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
