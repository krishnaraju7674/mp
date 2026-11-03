import React from 'react';
import { ShapFactor } from '../types';
import { HelpCircle, AlertTriangle, ShieldCheck, ArrowRightLeft } from 'lucide-react';

interface ShapExplanationProps {
  factors: ShapFactor[];
}

export const ShapExplanation: React.FC<ShapExplanationProps> = ({ factors }) => {
  const maxContribution = Math.max(0, ...factors.map((item) => Math.abs(item.contribution)));
  return (
    <div className="glass-panel p-6 rounded-2xl border border-clinical-border/40 space-y-4">
      
      <div className="flex items-center justify-between border-b border-clinical-border/30 pb-3">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-xs font-mono font-bold text-clinical-cyan uppercase tracking-wider">Model explanation (SHAP)</span>
            <span className="text-[10px] px-2 py-0.2 rounded bg-clinical-cyan/15 text-clinical-cyan font-mono">XAI Interpretability</span>
          </div>
          <h3 className="text-base font-bold font-header text-white mt-1">Top feature contributions</h3>
        </div>

        <div className="hidden sm:flex items-center space-x-3 text-xs font-mono">
          <span className="flex items-center space-x-1 text-clinical-red">
            <span className="w-2.5 h-2.5 rounded bg-clinical-red inline-block" />
            <span>Increase Risk (+)</span>
          </span>
          <span className="flex items-center space-x-1 text-clinical-emerald">
            <span className="w-2.5 h-2.5 rounded bg-clinical-emerald inline-block" />
            <span>Decrease Risk (-)</span>
          </span>
        </div>
      </div>

      <p className="text-xs text-clinical-muted leading-relaxed">
        Linear SHAP contributions sum with the baseline to the fitted model's positive-class log-odds.
        They describe model output, not probability percentage points, clinical effects, or causality.
      </p>

      {/* Factors Visual Waterfall Bar List */}
      <div className="space-y-3.5 pt-2">
        {factors.map((item, idx) => {
          const isRisk = item.direction === '+';
          return (
            <div key={idx} className="p-3.5 rounded-xl bg-clinical-surface border border-clinical-border/30 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-semibold text-xs text-white">{item.factor}</span>
                  <span className="text-[11px] font-mono text-clinical-muted ml-2">({item.value})</span>
                </div>
                <div className="flex items-center space-x-2 font-mono text-xs font-bold">
                  <span className={isRisk ? 'text-clinical-red' : 'text-clinical-emerald'}>
                    {isRisk ? '+' : ''}{item.contribution.toFixed(3)} log-odds
                  </span>
                  <span className={`text-[10px] px-2 py-0.5 rounded uppercase ${
                    isRisk ? 'bg-clinical-red/20 text-clinical-red' : 'bg-clinical-emerald/20 text-clinical-emerald'
                  }`}>
                    {item.impact}
                  </span>
                </div>
              </div>

              {/* Progress Contribution Bar */}
              <div className="w-full bg-clinical-card h-2.5 rounded-full overflow-hidden relative">
                <div
                  className={`h-full rounded-full transition-all duration-1000 ${
                    isRisk ? 'bg-gradient-to-r from-red-600 to-clinical-red shadow-glow-red' : 'bg-gradient-to-r from-emerald-600 to-clinical-emerald'
                  }`}
                  style={{ width: `${maxContribution ? Math.abs(item.contribution) / maxContribution * 100 : 0}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="p-3 rounded-xl bg-clinical-card border border-clinical-border/20 text-xs text-clinical-muted flex items-start space-x-2">
        <HelpCircle className="w-4 h-4 text-clinical-teal shrink-0 mt-0.5" />
        <span>
          <strong className="text-white font-semibold">Interpretation note:</strong> This explanation is for the benchmark model’s positive-class log-odds only. It does not establish diagnosis, causality, or treatment.
        </span>
      </div>

    </div>
  );
};
