import React, { useState, useEffect } from 'react';
import { Patient, VitalsInput, PredictionResult } from '../types';
import { fetchPatients, predictSepsisRisk } from '../services/api';
import { Activity, Zap, Plus, Trash2, AlertCircle, CheckCircle2, RefreshCw, Thermometer, Heart, Wind, Droplets } from 'lucide-react';

interface ClinicalDataEntryProps {
  selectedPatientId?: string;
  onPredictionComplete: (result: PredictionResult, patientId: string) => void;
}

export const ClinicalDataEntry: React.FC<ClinicalDataEntryProps> = ({
  selectedPatientId,
  onPredictionComplete
}) => {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [targetPatientId, setTargetPatientId] = useState<string>(selectedPatientId || '');
  const [predicting, setPredicting] = useState(false);
  const [error, setError] = useState('');

  // Measurements remain blank until entered by a clinician.
  const [vitals, setVitals] = useState({
    hr: Number.NaN,
    temp: Number.NaN,
    resp_rate: Number.NaN,
    sbp: Number.NaN,
    dbp: Number.NaN,
    spo2: Number.NaN,
    wbc: Number.NaN,
    lactate: Number.NaN,
    platelets: Number.NaN,
    creatinine: Number.NaN,
    bilirubin: Number.NaN,
    urine_output: Number.NaN,
  });

  // Additional Flexible Key-Value Labs State
  const [additionalLabs, setAdditionalLabs] = useState<Array<{ key: string; value: number }>>([]);

  useEffect(() => {
    fetchPatients().then((data) => {
      setPatients(data);
      if (!targetPatientId && data.length > 0) {
        setTargetPatientId(data[0].id);
      }
    }).catch((err) => setError(err instanceof Error ? err.message : 'Unable to load patients.'));
  }, []);

  useEffect(() => {
    if (selectedPatientId) {
      setTargetPatientId(selectedPatientId);
    }
  }, [selectedPatientId]);

  const addLabRow = () => {
    setAdditionalLabs([...additionalLabs, { key: '', value: Number.NaN }]);
  };

  const removeLabRow = (index: number) => {
    setAdditionalLabs(additionalLabs.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!targetPatientId) {
      setError('Select a patient before entering an observation.');
      return;
    }
    if (Object.entries(vitals).some(([, value]) => !Number.isFinite(value))) {
      setError('Enter all required measured vital and laboratory values. Missing measurements are never substituted.');
      return;
    }
    if (additionalLabs.some((lab) => !lab.key.trim() || !Number.isFinite(lab.value))) {
      setError('Complete or remove each additional laboratory row before submitting.');
      return;
    }

    setPredicting(true);
    const labsDict: Record<string, number> = {};
    additionalLabs.forEach(item => {
      if (item.key.trim()) {
        labsDict[item.key.trim()] = item.value;
      }
    });

    const map_val = (vitals.sbp + 2 * vitals.dbp) / 3.0;

    const payload: VitalsInput = {
      patient_id: targetPatientId,
      hr: vitals.hr,
      temp: vitals.temp,
      resp_rate: vitals.resp_rate,
      sbp: vitals.sbp,
      dbp: vitals.dbp,
      map: map_val,
      spo2: vitals.spo2,
      wbc: vitals.wbc,
      lactate: vitals.lactate,
      platelets: vitals.platelets,
      creatinine: vitals.creatinine,
      bilirubin: vitals.bilirubin,
      urine_output: vitals.urine_output,
      additional_labs: labsDict
    };

    try {
      const result = await predictSepsisRisk(payload);
      onPredictionComplete(result, targetPatientId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prediction request failed; no local score was generated.');
    } finally {
      setPredicting(false);
    }
  };

  const activePatient = patients.find(p => p.id === targetPatientId);

  return (
    <div className="space-y-6">
      
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 glass-panel p-6 rounded-2xl border border-clinical-border/40">
        <div>
          <div className="flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-clinical-teal animate-pulse" />
            <span className="text-xs font-mono font-bold text-clinical-teal uppercase tracking-wider">Clinical Assessment Panel</span>
          </div>
          <h1 className="text-xl font-bold font-header text-white mt-1">Clinical Vitals & Laboratory Data Entry</h1>
          <p className="text-xs text-clinical-muted mt-0.5">Enter clinician-measured values for evaluation by the currently loaded trained model artifact.</p>
          <p className="text-[11px] text-amber-200/80 mt-1">Displayed reference ranges are generic UI aids, not validated alerts or treatment guidance.</p>
        </div>

      </div>
      {error && (
        <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/30 p-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        
        {/* Patient Selector */}
        <div className="glass-panel p-5 rounded-2xl border border-clinical-border/30">
          <label className="block text-xs font-mono text-clinical-muted uppercase mb-2">Target ICU Patient</label>
          <select
            value={targetPatientId}
            onChange={(e) => setTargetPatientId(e.target.value)}
            className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-4 py-3 text-sm text-white font-mono focus:border-clinical-teal focus:outline-none"
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.patient_code}) — {p.age}y {p.gender} | {p.department} ({p.bed_number})
              </option>
            ))}
          </select>
          {activePatient && (
            <div className="mt-2.5 flex items-center space-x-4 text-xs font-mono text-clinical-muted">
              <span>Admission: {new Date(activePatient.admission_date).toLocaleDateString()}</span>
              <span>History: {activePatient.medical_history || 'None'}</span>
            </div>
          )}
        </div>

        {/* 1. Vital Signs Parameters */}
        <div className="glass-panel p-6 rounded-2xl border border-clinical-border/30 space-y-4">
          <div className="flex items-center space-x-2 border-b border-clinical-border/30 pb-3">
            <Heart className="w-5 h-5 text-clinical-teal" />
            <h3 className="text-sm font-semibold text-white">Physiological Vital Signs</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            
            {/* Heart Rate */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-muted uppercase">Heart Rate (HR)</label>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${vitals.hr > 90 ? 'bg-clinical-red/20 text-clinical-red' : 'bg-clinical-teal/20 text-clinical-teal'}`}>
                  {Number.isFinite(vitals.hr) ? (vitals.hr > 90 ? 'High' : 'Within display reference') : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="1"
                  required
                  value={Number.isFinite(vitals.hr) ? vitals.hr : ''}
                  onChange={(e) => setVitals({ ...vitals, hr: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">bpm</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Display reference: 60 - 90 bpm</span>
            </div>

            {/* Temperature */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-muted uppercase">Body Temp</label>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${vitals.temp > 38.0 || vitals.temp < 36.0 ? 'bg-clinical-red/20 text-clinical-red' : 'bg-clinical-teal/20 text-clinical-teal'}`}>
                  {Number.isFinite(vitals.temp) ? (vitals.temp > 38.0 ? 'Above display reference' : 'Within display reference') : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="0.1"
                  required
                  value={Number.isFinite(vitals.temp) ? vitals.temp : ''}
                  onChange={(e) => setVitals({ ...vitals, temp: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">°C</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Display reference: 36.5 - 37.5 °C</span>
            </div>

            {/* Respiration Rate */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-muted uppercase">Respiration Rate</label>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${vitals.resp_rate > 20 ? 'bg-clinical-amber/20 text-clinical-amber' : 'bg-clinical-teal/20 text-clinical-teal'}`}>
                  {Number.isFinite(vitals.resp_rate) ? (vitals.resp_rate > 20 ? 'Above display reference' : 'Within display reference') : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="1"
                  required
                  value={Number.isFinite(vitals.resp_rate) ? vitals.resp_rate : ''}
                  onChange={(e) => setVitals({ ...vitals, resp_rate: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">/min</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Display reference: 12 - 20 breaths/min</span>
            </div>

            {/* Systolic BP */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-muted uppercase">Systolic BP (SBP)</label>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${vitals.sbp < 90 ? 'bg-clinical-red/20 text-clinical-red' : 'bg-clinical-teal/20 text-clinical-teal'}`}>
                  {Number.isFinite(vitals.sbp) ? (vitals.sbp < 90 ? 'Below display reference' : 'Within display reference') : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="1"
                  required
                  value={Number.isFinite(vitals.sbp) ? vitals.sbp : ''}
                  onChange={(e) => setVitals({ ...vitals, sbp: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">mmHg</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Display reference: 100 - 140 mmHg</span>
            </div>

            {/* Diastolic BP */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-muted uppercase">Diastolic BP (DBP)</label>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded font-bold bg-clinical-surface text-clinical-muted">
                  {Number.isFinite(vitals.dbp) ? 'Entered' : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="1"
                  required
                  value={Number.isFinite(vitals.dbp) ? vitals.dbp : ''}
                  onChange={(e) => setVitals({ ...vitals, dbp: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">mmHg</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Display reference: 60 - 90 mmHg</span>
            </div>

            {/* Oxygen Saturation SpO2 */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-muted uppercase">Pulse Oximetry (SpO₂)</label>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${vitals.spo2 < 92 ? 'bg-clinical-red/20 text-clinical-red' : 'bg-clinical-teal/20 text-clinical-teal'}`}>
                  {Number.isFinite(vitals.spo2) ? (vitals.spo2 < 92 ? 'Below display reference' : 'Within display reference') : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="0.5"
                  required
                  value={vitals.spo2}
                  onChange={(e) => setVitals({ ...vitals, spo2: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">%</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Display reference: 95 - 100 %</span>
            </div>

          </div>
        </div>

        {/* 2. Laboratory Markers & Organ Dysfunction Parameters */}
        <div className="glass-panel p-6 rounded-2xl border border-clinical-border/30 space-y-4">
          <div className="flex items-center space-x-2 border-b border-clinical-border/30 pb-3">
            <Droplets className="w-5 h-5 text-clinical-cyan" />
            <h3 className="text-sm font-semibold text-white">Laboratory Biomarkers & Organ Failure Indicators</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            
            {/* Lactic Acid (Lactate) */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-red/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-red uppercase font-bold">Serum Lactate</label>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${vitals.lactate >= 2.0 ? 'bg-clinical-red/20 text-clinical-red' : 'bg-clinical-teal/20 text-clinical-teal'}`}>
                  {Number.isFinite(vitals.lactate) ? (vitals.lactate >= 2.0 ? 'Above display reference' : 'Within display reference') : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="0.1"
                  required
                  value={Number.isFinite(vitals.lactate) ? vitals.lactate : ''}
                  onChange={(e) => setVitals({ ...vitals, lactate: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">mmol/L</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Critical Sepsis Threshold: &gt; 2.0 mmol/L</span>
            </div>

            {/* WBC Count */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-muted uppercase">WBC Count</label>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${vitals.wbc > 12.0 || vitals.wbc < 4.0 ? 'bg-clinical-amber/20 text-clinical-amber' : 'bg-clinical-teal/20 text-clinical-teal'}`}>
                  {Number.isFinite(vitals.wbc) ? (vitals.wbc > 12.0 ? 'Above display reference' : 'Within display reference') : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="0.1"
                  required
                  value={Number.isFinite(vitals.wbc) ? vitals.wbc : ''}
                  onChange={(e) => setVitals({ ...vitals, wbc: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">x10³/µL</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Display reference: 4.5 - 11.0 x10³/µL</span>
            </div>

            {/* Platelets */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-muted uppercase">Platelet Count</label>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${vitals.platelets < 100 ? 'bg-clinical-red/20 text-clinical-red' : 'bg-clinical-teal/20 text-clinical-teal'}`}>
                  {Number.isFinite(vitals.platelets) ? (vitals.platelets < 100 ? 'Below display reference' : 'Within display reference') : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="1"
                  required
                  value={Number.isFinite(vitals.platelets) ? vitals.platelets : ''}
                  onChange={(e) => setVitals({ ...vitals, platelets: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">x10³/µL</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Display reference: 150 - 450 x10³/µL</span>
            </div>

            {/* Creatinine */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-muted uppercase">Serum Creatinine</label>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${vitals.creatinine >= 1.5 ? 'bg-clinical-amber/20 text-clinical-amber' : 'bg-clinical-teal/20 text-clinical-teal'}`}>
                  {Number.isFinite(vitals.creatinine) ? (vitals.creatinine >= 1.5 ? 'Above display reference' : 'Within display reference') : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="0.1"
                  required
                  value={Number.isFinite(vitals.creatinine) ? vitals.creatinine : ''}
                  onChange={(e) => setVitals({ ...vitals, creatinine: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">mg/dL</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Display reference: 0.6 - 1.2 mg/dL</span>
            </div>

            {/* Bilirubin */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-muted uppercase">Total Bilirubin</label>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${vitals.bilirubin >= 1.2 ? 'bg-clinical-amber/20 text-clinical-amber' : 'bg-clinical-teal/20 text-clinical-teal'}`}>
                  {Number.isFinite(vitals.bilirubin) ? (vitals.bilirubin >= 1.2 ? 'Above display reference' : 'Within display reference') : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="0.1"
                  required
                  value={Number.isFinite(vitals.bilirubin) ? vitals.bilirubin : ''}
                  onChange={(e) => setVitals({ ...vitals, bilirubin: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">mg/dL</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Display reference: 0.2 - 1.2 mg/dL</span>
            </div>

            {/* Urine Output */}
            <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-clinical-muted uppercase">Hourly Urine Output</label>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${vitals.urine_output < 30 ? 'bg-clinical-red/20 text-clinical-red' : 'bg-clinical-teal/20 text-clinical-teal'}`}>
                  {Number.isFinite(vitals.urine_output) ? (vitals.urine_output < 30 ? 'Below display reference' : 'Within display reference') : 'Not entered'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline space-x-2">
                <input
                  type="number"
                  step="1"
                  value={Number.isFinite(vitals.urine_output) ? vitals.urine_output : ''}
                  onChange={(e) => setVitals({ ...vitals, urine_output: parseFloat(e.target.value) })}
                  className="w-full bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-2 text-lg font-bold font-mono text-white focus:border-clinical-teal focus:outline-none"
                />
                <span className="text-xs font-mono text-clinical-muted">mL/hr</span>
              </div>
              <span className="text-[10px] text-clinical-muted mt-1 block">Display reference: &gt; 30 mL/hr</span>
            </div>

          </div>
        </div>

        {/* 3. Additional Flexible Lab Values */}
        <div className="glass-panel p-6 rounded-2xl border border-clinical-border/30 space-y-4">
          <div className="flex items-center justify-between border-b border-clinical-border/30 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Additional Laboratory Parameters (Flexible Key-Value)</h3>
              <p className="text-xs text-clinical-muted mt-0.5">Extend model inputs with arterial blood gas (ABG) or specialized tests</p>
            </div>
            <button
              type="button"
              onClick={addLabRow}
              className="px-3 py-1.5 rounded-lg bg-clinical-teal/10 border border-clinical-teal/30 text-clinical-teal text-xs font-mono font-bold flex items-center space-x-1 hover:bg-clinical-teal/20"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Lab Metric</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {additionalLabs.map((lab, index) => (
              <div key={index} className="flex items-center space-x-2 bg-clinical-surface p-2.5 rounded-xl border border-clinical-border/30">
                <input
                  type="text"
                  placeholder="Lab Name (e.g. pH, FiO2)"
                  value={lab.key}
                  onChange={(e) => {
                    const next = [...additionalLabs];
                    next[index].key = e.target.value;
                    setAdditionalLabs(next);
                  }}
                  className="w-1/2 bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Value"
                  value={Number.isFinite(lab.value) ? lab.value : ''}
                  onChange={(e) => {
                    const next = [...additionalLabs];
                    next[index].value = parseFloat(e.target.value);
                    setAdditionalLabs(next);
                  }}
                  className="w-1/3 bg-clinical-card border border-clinical-border/40 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                />
                <button
                  type="button"
                  onClick={() => removeLabRow(index)}
                  className="p-1.5 text-clinical-muted hover:text-clinical-red"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Action Trigger */}
        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={predicting}
            className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-gradient-to-r from-clinical-teal via-clinical-cyan to-teal-400 text-slate-950 font-bold text-sm shadow-glow-teal flex items-center justify-center space-x-3 hover:opacity-95 transition-all disabled:opacity-50"
          >
            <Zap className="w-5 h-5" />
            <span>{predicting ? 'Evaluating trained model and SHAP...' : 'Evaluate with trained model'}</span>
          </button>
        </div>

      </form>
    </div>
  );
};
