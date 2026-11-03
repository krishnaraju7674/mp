import React from 'react';
import { BookOpen, ShieldAlert, Heart, Activity, AlertTriangle, CheckCircle2, Award, FileText } from 'lucide-react';

export const AboutSepsis: React.FC = () => {
  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      
      {/* Hero Title */}
      <div className="glass-panel p-8 rounded-2xl border border-clinical-border/40 text-center space-y-3">
        <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-clinical-teal/15 text-clinical-teal text-xs font-mono font-bold border border-clinical-teal/30">
          <BookOpen className="w-4 h-4" />
          <span>Clinical & Educational Reference Hub</span>
        </div>
        <h1 className="text-3xl font-extrabold font-header text-white">Understanding Sepsis & Clinical Criteria</h1>
        <p className="text-xs text-clinical-muted max-w-2xl mx-auto leading-relaxed">
          Sepsis is a life-threatening organ dysfunction caused by a dysregulated host response to infection. Early recognition within the first 3 hours significantly reduces ICU mortality.
        </p>
      </div>

      {/* Grid: What is Sepsis & Pathophysiology */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        <div className="glass-panel p-6 rounded-2xl border border-clinical-border/30 space-y-3">
          <div className="flex items-center space-x-2 text-clinical-teal border-b border-clinical-border/30 pb-3">
            <Activity className="w-5 h-5" />
            <h2 className="text-base font-bold font-header text-white">What is Sepsis?</h2>
          </div>
          <p className="text-xs text-clinical-text leading-relaxed">
            Sepsis occurs when the body's immune system overreacts to an infection, causing systemic inflammation, microvascular blood clots, and widespread tissue organ damage. If untreated, sepsis quickly progresses to septic shock, acute kidney injury, severe hypotension, and organ failure.
          </p>
        </div>

        <div className="glass-panel p-6 rounded-2xl border border-clinical-border/30 space-y-3">
          <div className="flex items-center space-x-2 text-clinical-amber border-b border-clinical-border/30 pb-3">
            <AlertTriangle className="w-5 h-5" />
            <h2 className="text-base font-bold font-header text-white">Key Warning Symptoms</h2>
          </div>
          <ul className="text-xs text-clinical-text space-y-2 font-mono">
            <li className="flex items-center space-x-2">
              <span className="w-1.5 h-1.5 rounded-full bg-clinical-red" />
              <span>Severe Tachycardia (Heart Rate &gt; 90 - 110 bpm)</span>
            </li>
            <li className="flex items-center space-x-2">
              <span className="w-1.5 h-1.5 rounded-full bg-clinical-red" />
              <span>Fever (&gt; 38.0°C) or Hypothermia (&lt; 36.0°C)</span>
            </li>
            <li className="flex items-center space-x-2">
              <span className="w-1.5 h-1.5 rounded-full bg-clinical-red" />
              <span>Tachypnea (Respiration Rate &gt; 20 - 24 breaths/min)</span>
            </li>
            <li className="flex items-center space-x-2">
              <span className="w-1.5 h-1.5 rounded-full bg-clinical-red" />
              <span>Hypotension (Systolic BP &lt; 90 mmHg or MAP &lt; 65)</span>
            </li>
            <li className="flex items-center space-x-2">
              <span className="w-1.5 h-1.5 rounded-full bg-clinical-red" />
              <span>Elevated Serum Lactate (&gt; 2.0 mmol/L)</span>
            </li>
          </ul>
        </div>

      </div>

      {/* Sepsis-3 Clinical Criteria Comparison (SOFA vs qSOFA) */}
      <div className="glass-panel p-6 rounded-2xl border border-clinical-border/30 space-y-4">
        <h2 className="text-base font-bold font-header text-white border-b border-clinical-border/30 pb-3">
          Sepsis-3 Clinical Consensus Criteria (SOFA vs qSOFA)
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          
          {/* qSOFA */}
          <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30 space-y-2">
            <div className="flex items-center justify-between">
              <strong className="text-clinical-teal font-bold font-mono text-sm">qSOFA (Quick SOFA Score)</strong>
              <span className="text-[10px] px-2 py-0.5 rounded bg-clinical-teal/20 text-clinical-teal font-mono">Bedside Screen</span>
            </div>
            <p className="text-clinical-muted leading-relaxed">
              Used for rapid bedside screening outside the ICU. Presence of &ge; 2 criteria indicates high risk of sepsis.
            </p>
            <div className="space-y-1 font-mono pt-1">
              <div>1. Respiration Rate &ge; 22 breaths/min</div>
              <div>2. Altered Mental Status (GCS &lt; 15)</div>
              <div>3. Systolic Blood Pressure &le; 100 mmHg</div>
            </div>
          </div>

          {/* SOFA */}
          <div className="p-4 rounded-xl bg-clinical-surface border border-clinical-border/30 space-y-2">
            <div className="flex items-center justify-between">
              <strong className="text-clinical-cyan font-bold font-mono text-sm">SOFA (Sequential Organ Failure Assessment)</strong>
              <span className="text-[10px] px-2 py-0.5 rounded bg-clinical-cyan/20 text-clinical-cyan font-mono">Full ICU Score</span>
            </div>
            <p className="text-clinical-muted leading-relaxed">
              Comprehensive organ dysfunction score evaluating 6 organ systems (Respiration, Coagulation, Liver, Cardiovascular, CNS, Renal). An acute change of &ge; 2 points confirms Sepsis-3 onset.
            </p>
          </div>

        </div>
      </div>

      {/* Emergency Guidelines & Prevention */}
      <div className="glass-panel p-6 rounded-2xl border border-clinical-border/30 space-y-4">
        <h2 className="text-base font-bold font-header text-white border-b border-clinical-border/30 pb-3">
          Emergency Guidelines: Surviving Sepsis 3-Hour Bundle
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
          <div className="p-3.5 rounded-xl bg-clinical-surface border border-clinical-teal/30">
            <span className="text-clinical-teal font-bold text-sm block">1. Lactate</span>
            <span className="text-clinical-muted">Measure initial blood lactate level. Re-measure if &gt; 2 mmol/L.</span>
          </div>

          <div className="p-3.5 rounded-xl bg-clinical-surface border border-clinical-teal/30">
            <span className="text-clinical-teal font-bold text-sm block">2. Blood Cultures</span>
            <span className="text-clinical-muted">Draw blood cultures prior to starting broad-spectrum antibiotics.</span>
          </div>

          <div className="p-3.5 rounded-xl bg-clinical-surface border border-clinical-teal/30">
            <span className="text-clinical-teal font-bold text-sm block">3. Antibiotics</span>
            <span className="text-clinical-muted">Administer empiric broad-spectrum IV antibiotics immediately.</span>
          </div>

          <div className="p-3.5 rounded-xl bg-clinical-surface border border-clinical-teal/30">
            <span className="text-clinical-teal font-bold text-sm block">4. Fluid Resuscitation</span>
            <span className="text-clinical-muted">Begin 30 mL/kg crystalloid for hypotension or lactate &ge; 4.</span>
          </div>
        </div>
      </div>

      {/* Academic Project Attribution */}
      <div className="glass-panel p-6 rounded-2xl border border-clinical-border/40 text-xs font-mono space-y-3">
        <div className="flex items-center space-x-2 text-clinical-teal border-b border-clinical-border/30 pb-2">
          <Award className="w-5 h-5" />
          <h3 className="text-sm font-bold font-header text-white">Project Credits & Institutional Attribution</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <span className="text-clinical-muted uppercase text-[10px] block">Project Title</span>
            <span className="font-bold text-white">Early Sepsis Risk Prediction and Clinical Decision Support System</span>
            <span className="text-clinical-muted block mt-1">No verified benchmark dataset is included with this project.</span>
          </div>

          <div>
            <span className="text-clinical-muted uppercase text-[10px] block">Project Team Members (IT Department)</span>
            <div className="text-white space-y-0.5">
              <div>• BH HARSHITHA (23P61A1221)</div>
              <div>• G RANI (23P61A1233)</div>
              <div>• GK KRISHNAM RAJU (23P61A1237)</div>
              <div>• K RAGINI (23P61A1241)</div>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-clinical-border/20 flex justify-between text-[11px] text-clinical-muted">
          <span>Department Guide: Mr. M. Balakrishna</span>
          <span>Vignana Bharathi Institute of Technology (VBIT)</span>
        </div>
      </div>

    </div>
  );
};
