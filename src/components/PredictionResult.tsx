import React from 'react';
import { PredictionResult as PredictionType, Patient } from '../types';
import { ThreeVitalsOrb } from './ThreeVitalsOrb';
import { ShapExplanation } from './ShapExplanation';
import { ShieldAlert, AlertTriangle, CheckCircle2, FileText, Clock } from 'lucide-react';

interface PredictionResultProps {
  result: PredictionType;
  patient: Patient;
  onNavigateHistory: () => void;
  onNavigateReport: () => void;
}

export const PredictionResult: React.FC<PredictionResultProps> = ({
  result,
  patient,
  onNavigateHistory,
  onNavigateReport
}) => {
  const isHighRisk = result.risk_tier === 'High' || result.risk_tier === 'Critical';
  const isModRisk = result.risk_tier === 'Moderate';

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      
      {/* Risk Result Card Header */}
      <div className={`p-6 rounded-2xl border flex flex-col md:flex-row items-center justify-between gap-6 transition-all ${
        isHighRisk
          ? 'glass-card-alert border-clinical-red/60 animate-alert-pulse'
          : isModRisk
          ? 'glass-panel border-clinical-amber/50'
          : 'glass-panel border-clinical-emerald/40'
      }`}>
        
        {/* 3D Vitals Orb Visualization */}
        <div className="flex-shrink-0">
          <ThreeVitalsOrb
            riskScore={result.risk_score}
            riskTier={result.risk_tier}
          />
        </div>

        {/* Prediction Summary Info */}
        <div className="flex-1 text-center md:text-left space-y-2">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-clinical-muted">Challenge benchmark model output</span>
            <span className="text-xs px-2.5 py-0.5 rounded font-mono font-bold bg-clinical-card border border-clinical-border/40 text-white">
              {new Date(result.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>

          <h2 className="text-2xl font-bold font-header text-white">
            Patient {patient.name} ({patient.patient_code})
          </h2>

          <div className="flex flex-wrap items-center justify-center md:justify-start gap-3">
            <div className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-lg border font-mono font-bold text-xs ${
              isHighRisk ? 'bg-clinical-red/20 text-clinical-red border-clinical-red/40' :
              isModRisk ? 'bg-clinical-amber/20 text-clinical-amber border-clinical-amber/40' :
              'bg-clinical-emerald/20 text-clinical-emerald border-clinical-emerald/40'
            }`}>
              {isHighRisk ? <ShieldAlert className="w-4 h-4" /> : isModRisk ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>SepsisLabel classification: {result.predicted_label === 1 ? 'Positive' : 'Negative'}</span>
            </div>

            <span className="text-xs font-mono text-clinical-muted">
              Model: <strong className="text-white">{result.model_version}</strong>
            </span>
          </div>

          <p className="pt-2 text-[11px] text-clinical-muted">
            Challenge target: {result.target_column}, up to {result.prediction_horizon_hours} hours ahead.
            Benchmark label classification only; not a diagnosis, stage, or calibrated clinical risk estimate.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 w-full md:w-auto">
          <button
            onClick={onNavigateReport}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-clinical-teal to-clinical-cyan text-slate-950 font-bold text-xs shadow-glow-teal flex items-center justify-center space-x-2 hover:opacity-95 transition-all"
          >
            <FileText className="w-4 h-4" />
            <span>Generate PDF Report</span>
          </button>

          <button
            onClick={onNavigateHistory}
            className="px-5 py-2.5 rounded-xl bg-clinical-card border border-clinical-border/40 text-white font-semibold text-xs hover:border-clinical-teal transition-all flex items-center justify-center space-x-2"
          >
            <Clock className="w-4 h-4 text-clinical-teal" />
            <span>Patient Risk History</span>
          </button>
        </div>

      </div>

      {/* Trained model output comparison */}
      <div className="glass-panel p-5 rounded-2xl border border-clinical-border/30">
        <h3 className="text-xs font-mono font-bold text-clinical-muted uppercase mb-3">Benchmark classifier output</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="p-3.5 rounded-xl bg-clinical-surface border border-clinical-border/30">
            <span className="text-[10px] font-mono text-clinical-muted uppercase">Model score for the challenge label</span>
            <div className="mt-1 text-xl font-bold font-mono text-white">{result.risk_score.toFixed(1)}%</div>
            <p className="mt-1 text-[10px] text-clinical-muted">Probability estimate is not clinically calibrated.</p>
          </div>
          <div className="p-3.5 rounded-xl bg-clinical-surface border border-clinical-border/30">
            <span className="text-[10px] font-mono text-clinical-muted uppercase">Target definition</span>
            <p className="mt-1 text-xs text-white">{result.target_definition}</p>
          </div>
        </div>
      </div>

      {/* Explainable AI SHAP Breakdown */}
      <ShapExplanation factors={result.shap_top_factors} />

    </div>
  );
};
