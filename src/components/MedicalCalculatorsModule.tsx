import React, { useState } from 'react';
import { Calculator, Activity, Stethoscope, AlertTriangle, CheckCircle2, ShieldAlert, Sparkles, Sliders } from 'lucide-react';

export const MedicalCalculatorsModule: React.FC = () => {
  // qSOFA state
  const [alteredMental, setAlteredMental] = useState(false);
  const [respRateHigh, setRespRateHigh] = useState(false);
  const [sbpLow, setSbpLow] = useState(false);

  // MAP state
  const [sbpVal, setSbpVal] = useState(110);
  const [dbpVal, setDbpVal] = useState(70);

  // SIRS state
  const [tempSirs, setTempSirs] = useState(38.5);
  const [hrSirs, setHrSirs] = useState(105);
  const [rrSirs, setRrSirs] = useState(24);
  const [wbcSirs, setWbcSirs] = useState(14);

  // Calculators logic
  const qsofaScore = (alteredMental ? 1 : 0) + (respRateHigh ? 1 : 0) + (sbpLow ? 1 : 0);
  const mapScore = Math.round((sbpVal + 2 * dbpVal) / 3);

  const sirsCriteria = [
    tempSirs > 38.0 || tempSirs < 36.0,
    hrSirs > 90,
    rrSirs > 20,
    wbcSirs > 12 || wbcSirs < 4
  ];
  const sirsScore = sirsCriteria.filter(Boolean).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 animate-fade-in">
      
      {/* HEADER CARD */}
      <div className="clay-card p-6 border border-cyan-500/40 relative overflow-hidden backdrop-blur-2xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
          <div>
            <div className="flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_10px_#00E5FF]" />
              <span className="text-xs font-mono font-bold text-cyan-300 uppercase tracking-wider">Clinical Scoring Engine</span>
            </div>
            <h1 className="text-3xl font-extrabold font-header text-white tracking-tight mt-1.5 flex items-center space-x-3">
              <Calculator className="w-8 h-8 text-[#00E5FF] animate-pulse" />
              <span>Interactive Medical Decision Calculators</span>
            </h1>
            <p className="text-xs text-cyan-200/70 mt-1 max-w-2xl leading-relaxed">
              Calculate qSOFA, SIRS criteria, and Mean Arterial Pressure (MAP) in real-time to assess bedside patient severity.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* 1. qSOFA CALCULATOR */}
        <div className="clay-card p-6 border border-cyan-500/30 space-y-4">
          <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3">
            <h2 className="text-base font-bold font-header text-white flex items-center space-x-2">
              <Stethoscope className="w-5 h-5 text-[#00E5FF]" />
              <span>qSOFA Score Calculator</span>
            </h2>
            <span className={`px-2.5 py-1 rounded-xl text-xs font-mono font-bold border ${
              qsofaScore >= 2 ? 'bg-red-500/20 text-red-400 border-red-500/40' : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
            }`}>
              Score: {qsofaScore} / 3
            </span>
          </div>

          <div className="space-y-3">
            <label className="flex items-start space-x-3 p-3 rounded-xl bg-black/40 border border-cyan-500/20 cursor-pointer hover:border-cyan-400">
              <input
                type="checkbox"
                checked={alteredMental}
                onChange={(e) => setAlteredMental(e.target.checked)}
                className="mt-1 w-4 h-4 rounded text-cyan-500 bg-black/60 border-cyan-500/40"
              />
              <div>
                <strong className="text-xs text-white block">Altered Mental Status</strong>
                <span className="text-[11px] text-slate-300">Glasgow Coma Scale (GCS) &lt; 15</span>
              </div>
            </label>

            <label className="flex items-start space-x-3 p-3 rounded-xl bg-black/40 border border-cyan-500/20 cursor-pointer hover:border-cyan-400">
              <input
                type="checkbox"
                checked={respRateHigh}
                onChange={(e) => setRespRateHigh(e.target.checked)}
                className="mt-1 w-4 h-4 rounded text-cyan-500 bg-black/60 border-cyan-500/40"
              />
              <div>
                <strong className="text-xs text-white block">Tachypnea</strong>
                <span className="text-[11px] text-slate-300">Respiratory Rate &ge; 22 breaths/min</span>
              </div>
            </label>

            <label className="flex items-start space-x-3 p-3 rounded-xl bg-black/40 border border-cyan-500/20 cursor-pointer hover:border-cyan-400">
              <input
                type="checkbox"
                checked={sbpLow}
                onChange={(e) => setSbpLow(e.target.checked)}
                className="mt-1 w-4 h-4 rounded text-cyan-500 bg-black/60 border-cyan-500/40"
              />
              <div>
                <strong className="text-xs text-white block">Hypotension</strong>
                <span className="text-[11px] text-slate-300">Systolic Blood Pressure &le; 100 mmHg</span>
              </div>
            </label>
          </div>

          <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-200">
            {qsofaScore >= 2 ? (
              <p className="text-red-300 font-semibold">🚨 qSOFA &ge; 2: High risk of poor outcome. Evaluate for organ dysfunction immediately!</p>
            ) : (
              <p className="text-emerald-300">🟢 qSOFA &lt; 2: Low immediate qSOFA risk. Continue serial bedside monitoring.</p>
            )}
          </div>
        </div>

        {/* 2. MAP CALCULATOR */}
        <div className="clay-card p-6 border border-purple-500/30 space-y-4">
          <div className="flex items-center justify-between border-b border-purple-500/20 pb-3">
            <h2 className="text-base font-bold font-header text-white flex items-center space-x-2">
              <Activity className="w-5 h-5 text-purple-400" />
              <span>MAP (Mean Arterial Pressure)</span>
            </h2>
            <span className={`px-2.5 py-1 rounded-xl text-xs font-mono font-bold border ${
              mapScore < 65 ? 'bg-red-500/20 text-red-400 border-red-500/40' : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
            }`}>
              MAP: {mapScore} mmHg
            </span>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300 font-mono">Systolic BP (SBP):</span>
                <span className="text-white font-bold font-mono">{sbpVal} mmHg</span>
              </div>
              <input
                type="range"
                min="60"
                max="180"
                value={sbpVal}
                onChange={(e) => setSbpVal(Number(e.target.value))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300 font-mono">Diastolic BP (DBP):</span>
                <span className="text-white font-bold font-mono">{dbpVal} mmHg</span>
              </div>
              <input
                type="range"
                min="40"
                max="120"
                value={dbpVal}
                onChange={(e) => setDbpVal(Number(e.target.value))}
                className="w-full accent-purple-400 cursor-pointer"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/30 text-xs">
            {mapScore < 65 ? (
              <p className="text-red-300 font-semibold">🚨 MAP &lt; 65 mmHg: Inadequate organ perfusion! Fluid resuscitation / vasopressors indicated.</p>
            ) : (
              <p className="text-emerald-300">🟢 MAP &ge; 65 mmHg: Adequate perfusion pressure target achieved.</p>
            )}
          </div>
        </div>

        {/* 3. SIRS CALCULATOR */}
        <div className="clay-card p-6 border border-cyan-500/30 space-y-4">
          <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3">
            <h2 className="text-base font-bold font-header text-white flex items-center space-x-2">
              <Sliders className="w-5 h-5 text-[#00E5FF]" />
              <span>SIRS Criteria Calculator</span>
            </h2>
            <span className={`px-2.5 py-1 rounded-xl text-xs font-mono font-bold border ${
              sirsScore >= 2 ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
            }`}>
              SIRS: {sirsScore} / 4
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex justify-between items-center p-2 rounded-xl bg-black/40 border border-cyan-500/20">
              <span className="text-slate-300">Temp: {tempSirs}°C</span>
              <input
                type="number"
                step="0.1"
                value={tempSirs}
                onChange={(e) => setTempSirs(Number(e.target.value))}
                className="w-20 bg-black/60 border border-cyan-500/30 rounded p-1 text-right text-white font-mono"
              />
            </div>

            <div className="flex justify-between items-center p-2 rounded-xl bg-black/40 border border-cyan-500/20">
              <span className="text-slate-300">HR: {hrSirs} bpm</span>
              <input
                type="number"
                value={hrSirs}
                onChange={(e) => setHrSirs(Number(e.target.value))}
                className="w-20 bg-black/60 border border-cyan-500/30 rounded p-1 text-right text-white font-mono"
              />
            </div>

            <div className="flex justify-between items-center p-2 rounded-xl bg-black/40 border border-cyan-500/20">
              <span className="text-slate-300">RR: {rrSirs} /min</span>
              <input
                type="number"
                value={rrSirs}
                onChange={(e) => setRrSirs(Number(e.target.value))}
                className="w-20 bg-black/60 border border-cyan-500/30 rounded p-1 text-right text-white font-mono"
              />
            </div>

            <div className="flex justify-between items-center p-2 rounded-xl bg-black/40 border border-cyan-500/20">
              <span className="text-slate-300">WBC: {wbcSirs} k/uL</span>
              <input
                type="number"
                step="0.1"
                value={wbcSirs}
                onChange={(e) => setWbcSirs(Number(e.target.value))}
                className="w-20 bg-black/60 border border-cyan-500/30 rounded p-1 text-right text-white font-mono"
              />
            </div>
          </div>
        </div>

      </div>

      {/* 4. ANTIMICROBIAL DOSING CALCULATOR (RENAL ADJUSTED) */}
      <div className="clay-card p-6 border border-emerald-500/30 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-emerald-500/20 pb-3">
          <div>
            <h2 className="text-base font-bold font-header text-white flex items-center space-x-2">
              <Stethoscope className="w-5 h-5 text-emerald-400" />
              <span>Empiric Antimicrobial Stewardship Dosing Calculator</span>
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">Sepsis-3 empiric antibiotic dosing adjusted by renal function (Serum Creatinine / CrCl).</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-2xl bg-black/50 border border-emerald-500/30 space-y-2">
            <strong className="text-white font-bold block text-sm font-header">Vancomycin (MRSA Coverage)</strong>
            <span className="text-emerald-300 font-mono block">Loading Dose: 25–30 mg/kg IV</span>
            <span className="text-slate-300 text-[11px] block">Maintenance: 15–20 mg/kg Q8–12H (Adjust to target trough 15–20 mcg/mL).</span>
          </div>

          <div className="p-4 rounded-2xl bg-black/50 border border-emerald-500/30 space-y-2">
            <strong className="text-white font-bold block text-sm font-header">Piperacillin-Tazobactam (Zosyn)</strong>
            <span className="text-emerald-300 font-mono block">Standard Dose: 4.5g IV Q6H</span>
            <span className="text-slate-300 text-[11px] block">Renal Impairment (CrCl 20-40 mL/min): Reduce to 3.375g IV Q6H.</span>
          </div>

          <div className="p-4 rounded-2xl bg-black/50 border border-emerald-500/30 space-y-2">
            <strong className="text-white font-bold block text-sm font-header">Cefepime (Pseudomonas Coverage)</strong>
            <span className="text-emerald-300 font-mono block">Standard Dose: 2g IV Q8H</span>
            <span className="text-slate-300 text-[11px] block">Renal Impairment (CrCl &lt; 50 mL/min): Adjust to 2g IV Q12H.</span>
          </div>
        </div>
      </div>

    </div>
  );
};
