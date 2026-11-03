import React, { useEffect, useState, useRef } from 'react';
import { Patient, PatientHistoryEntry } from '../types';
import { fetchPatientHistory } from '../services/api';
import { FileText, Download, Printer, Activity, CheckCircle2, ShieldAlert, AlertTriangle } from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

interface ReportsModuleProps {
  patientId: string;
}

export const ReportsModule: React.FC<ReportsModuleProps> = ({ patientId }) => {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [history, setHistory] = useState<PatientHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [error, setError] = useState('');
  const reportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPatientHistory(patientId).then((data) => {
      if (!active) return;
      setPatient(data.patient);
      setHistory(data.history);
    }).catch((err) => {
      if (active) setError(err instanceof Error ? err.message : 'Unable to load patient report data.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [patientId]);

  const handleDownloadPdf = async () => {
    if (!reportRef.current) return;
    setGeneratingPdf(true);

    try {
      const canvas = await html2canvas(reportRef.current, {
        scale: 2,
        backgroundColor: '#0A0E14',
        useCORS: true
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`Sepsis_Clinical_Report_${patient?.patient_code || 'Patient'}.pdf`);
    } catch (err) {
      console.error('PDF generation error:', err);
      setError(err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center space-y-3">
          <Activity className="w-10 h-10 text-clinical-teal animate-spin" />
          <span className="text-xs font-mono text-clinical-muted">Generating Clinical Summary Report...</span>
        </div>
      </div>
    );
  }

  if (!patient) {
    return (
      <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/30 p-4 text-sm text-red-200">
        {error || 'No patient record is available for this report.'}
      </div>
    );
  }

  const latestPred = history[history.length - 1];
  const isHighRisk = latestPred?.risk_tier === 'High';

  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-950/30 p-3 text-sm text-red-200">
          {error}
        </p>
      )}
      
      {/* Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 glass-panel p-6 rounded-2xl border border-clinical-border/40">
        <div>
          <h1 className="text-xl font-bold font-header text-white">Clinical PDF Report Generator</h1>
          <p className="text-xs text-clinical-muted mt-0.5">Export patient history and model output for clinician review</p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={handlePrint}
            className="px-4 py-2.5 rounded-xl bg-clinical-card border border-clinical-border/40 text-white font-semibold text-xs hover:border-clinical-teal transition-all flex items-center space-x-2"
          >
            <Printer className="w-4 h-4 text-clinical-teal" />
            <span>Print Report</span>
          </button>

          <button
            onClick={handleDownloadPdf}
            disabled={generatingPdf}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-clinical-teal to-clinical-cyan text-slate-950 font-bold text-xs shadow-glow-teal flex items-center space-x-2 hover:opacity-95 transition-all disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{generatingPdf ? 'Building PDF...' : 'Download Official PDF'}</span>
          </button>
        </div>
      </div>

      {/* Printable Report Canvas */}
      <div ref={reportRef} className="glass-panel p-8 rounded-2xl border border-clinical-border/50 bg-[#0A0E14] text-[#E6EDF3] space-y-6 max-w-4xl mx-auto shadow-2xl">
        
        {/* Hospital Header */}
        <div className="flex items-center justify-between pb-5 border-b border-clinical-border/40">
          <div>
            <div className="flex items-center space-x-2">
              <Activity className="w-6 h-6 text-clinical-teal" />
              <span className="font-header font-bold text-xl text-white">VIGNANA BHARATHI CDSS CLINICAL REPORT</span>
            </div>
            <p className="text-xs font-mono text-clinical-muted mt-1">Department of Critical Care Medicine & Healthcare AI</p>
          </div>

          <div className="text-right font-mono text-xs">
            <span className="block font-bold text-clinical-teal">REPORT # {patient.patient_code}-SR</span>
            <span className="text-clinical-muted">{new Date().toLocaleString()}</span>
          </div>
        </div>

        {/* Patient Demographics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-clinical-surface border border-clinical-border/30 text-xs font-mono">
          <div>
            <span className="text-clinical-muted uppercase text-[10px] block">Patient Name</span>
            <span className="font-bold text-white text-sm">{patient.name}</span>
          </div>
          <div>
            <span className="text-clinical-muted uppercase text-[10px] block">Age / Gender</span>
            <span className="font-bold text-white">{patient.age} y / {patient.gender}</span>
          </div>
          <div>
            <span className="text-clinical-muted uppercase text-[10px] block">Patient ID</span>
            <span className="font-bold text-clinical-teal">{patient.patient_code}</span>
          </div>
          <div>
            <span className="text-clinical-muted uppercase text-[10px] block">Unit & Bed</span>
            <span className="font-bold text-white">{patient.department} ({patient.bed_number})</span>
          </div>
        </div>

        {/* Prediction Output Box */}
        {latestPred && (
          <div className={`p-5 rounded-xl border flex items-center justify-between ${
            isHighRisk ? 'bg-clinical-red/10 border-clinical-red/50 text-white' : 'bg-clinical-teal/10 border-clinical-teal/40'
          }`}>
            <div>
              <span className="text-xs font-mono uppercase font-bold text-clinical-muted">Challenge benchmark classifier output</span>
              <div className="text-3xl font-extrabold font-mono mt-1 text-white">
                Label score: <span className={isHighRisk ? 'text-clinical-red' : 'text-clinical-teal'}>{latestPred.risk_score.toFixed(1)}%</span>
              </div>
              <span className="text-xs font-mono text-clinical-muted">Algorithm: {latestPred.model_used}</span>
              <p className="mt-2 text-[10px] text-clinical-muted">Research benchmark output only; not a diagnosis or clinically calibrated estimate.</p>
            </div>

            <div className="text-right">
              <span className={`px-4 py-1.5 rounded-lg font-mono font-bold text-sm uppercase border inline-block ${
                isHighRisk ? 'bg-clinical-red/20 text-clinical-red border-clinical-red/50' : 'bg-clinical-teal/20 text-clinical-teal border-clinical-teal/50'
              }`}>
                {latestPred.risk_tier === 'High'
                  ? 'Positive label'
                  : latestPred.risk_tier === 'Low'
                    ? 'Negative label'
                    : `${latestPred.risk_tier} stored tier`}
              </span>
            </div>
          </div>
        )}

        {/* Latest Vitals Table */}
        {latestPred && (
          <div className="space-y-2">
            <h3 className="text-xs font-mono font-bold uppercase text-clinical-muted">Evaluated Vital Signs & Laboratory Parameters</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-2.5 rounded-lg bg-clinical-surface border border-clinical-border/30">
                <span className="text-clinical-muted text-[10px] block">Heart Rate</span>
                <span className="font-bold text-white">{latestPred.vitals.hr || 'N/A'} bpm</span>
              </div>
              <div className="p-2.5 rounded-lg bg-clinical-surface border border-clinical-border/30">
                <span className="text-clinical-muted text-[10px] block">Body Temp</span>
                <span className="font-bold text-white">{latestPred.vitals.temp || 'N/A'} °C</span>
              </div>
              <div className="p-2.5 rounded-lg bg-clinical-surface border border-clinical-border/30">
                <span className="text-clinical-muted text-[10px] block">Blood Pressure</span>
                <span className="font-bold text-white">{latestPred.vitals.sbp}/{latestPred.vitals.dbp} mmHg</span>
              </div>
              <div className="p-2.5 rounded-lg bg-clinical-surface border border-clinical-border/30">
                <span className="text-clinical-muted text-[10px] block">SpO₂ Oxygen</span>
                <span className="font-bold text-white">{latestPred.vitals.spo2 || 'N/A'} %</span>
              </div>
              <div className="p-2.5 rounded-lg bg-clinical-surface border border-clinical-border/30">
                <span className="text-clinical-muted text-[10px] block">Serum Lactate</span>
                <span className="font-bold text-clinical-red">{latestPred.vitals.lactate || 'N/A'} mmol/L</span>
              </div>
              <div className="p-2.5 rounded-lg bg-clinical-surface border border-clinical-border/30">
                <span className="text-clinical-muted text-[10px] block">WBC Count</span>
                <span className="font-bold text-white">{latestPred.vitals.wbc || 'N/A'} x10³/µL</span>
              </div>
              <div className="p-2.5 rounded-lg bg-clinical-surface border border-clinical-border/30">
                <span className="text-clinical-muted text-[10px] block">Platelets</span>
                <span className="font-bold text-white">{latestPred.vitals.platelets || 'N/A'} x10³/µL</span>
              </div>
              <div className="p-2.5 rounded-lg bg-clinical-surface border border-clinical-border/30">
                <span className="text-clinical-muted text-[10px] block">Creatinine</span>
                <span className="font-bold text-white">{latestPred.vitals.creatinine || 'N/A'} mg/dL</span>
              </div>
            </div>
          </div>
        )}

        {/* SHAP Factor Breakdown */}
        {latestPred && (
          <div className="space-y-2">
            <h3 className="text-xs font-mono font-bold uppercase text-clinical-muted">Explainable AI (SHAP) Risk Factor Breakdown</h3>
            <div className="space-y-1.5 text-xs font-mono">
              {latestPred.shap_top_factors.map((item, idx) => (
                <div key={idx} className="p-2 rounded bg-clinical-surface border border-clinical-border/30 flex justify-between">
                  <span>{item.factor} ({item.value})</span>
                  <span className={item.direction === '+' ? 'text-clinical-red font-bold' : 'text-clinical-emerald font-bold'}>
                    {item.contribution == null
                      ? 'Legacy explanation unavailable'
                      : `${item.contribution >= 0 ? '+' : ''}${item.contribution.toFixed(3)} log-odds`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Physician Notes & Signature Box */}
        <div className="pt-4 border-t border-clinical-border/40 space-y-4">
          <h3 className="text-xs font-mono font-bold uppercase text-clinical-muted">Attending Physician Sign-Off & Action Directives</h3>
          <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30 text-xs font-sans text-clinical-muted italic">
            "Clinical Decision Support system evaluation completed. Decision support outputs should be correlated with clinical examination and physician judgment."
          </div>

          <div className="flex justify-between items-end pt-6 text-xs font-mono">
            <div>
              <span className="block text-clinical-muted">Verified Guide: Mr. M. Balakrishna</span>
              <span className="block text-clinical-muted">Vignana Bharathi Institute of Technology</span>
            </div>
            <div className="text-right border-t border-clinical-border/50 pt-2 px-6">
              <span className="block font-bold text-white">Attending Physician Signature</span>
            </div>
          </div>
        </div>

      </div>

    </div>
  );
};
