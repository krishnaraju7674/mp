import React, { useState, useEffect } from 'react';
import { Search, X, User, ShieldAlert, Activity, FileText, Calculator, Database, Brain, Sparkles, ArrowRight } from 'lucide-react';

interface CommandBarProps {
  isOpen: boolean;
  role: string;
  onOpen: () => void;
  onClose: () => void;
  onNavigateTab: (tab: string) => void;
}

export const CommandBar: React.FC<CommandBarProps> = ({ isOpen, onClose, onOpen, role, onNavigateTab }) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
        else {
          onOpen();
        }
      }
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const actions = [
    {title: 'Dashboard', desc: 'Overview', tab: 'dashboard', icon: Activity},
    {title: 'Patients', desc: 'Find patient records', tab: 'patients', icon: User},
    {title: 'Alerts', desc: 'Review alerts', tab: 'alerts', icon: ShieldAlert},
    {title: 'Clinical protocols', desc: 'About sepsis', tab: 'about', icon: FileText},
    ...(role === 'admin' ? [
      {title: 'Administration', desc: 'Manage access', tab: 'admin', icon: User},
      {title: 'Dataset pipeline', desc: 'Validate local data', tab: 'dataset-pipeline', icon: Database},
      {title: 'Calculators', desc: 'Clinical calculators', tab: 'calculators', icon: Calculator},
    ] : [
      {title: 'Clinical Reports', desc: 'Review reports', tab: 'clinical-reports', icon: FileText},
      {title: 'Symptom Analysis', desc: 'Review symptoms', tab: 'symptom-analysis', icon: Activity},
      {title: 'Compare Reports', desc: 'Compare measurements', tab: 'report-comparison', icon: FileText},
    ]),
    ...(role === 'nurse' ? [{title: 'Tasks', desc: 'Nursing tasks', tab: 'tasks', icon: Activity}] : []),
  ];

  const filtered = actions.filter(
    (a) => a.title.toLowerCase().includes(query.toLowerCase()) || a.desc.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/80 backdrop-blur-md px-4 animate-fade-in">
      <div className="w-full max-w-2xl clay-card border border-cyan-500/50 rounded-3xl p-4 shadow-[0_0_50px_rgba(0,229,255,0.3)] bg-[#0A0E14]/95">
        
        {/* SEARCH INPUT */}
        <div className="flex items-center space-x-3 p-3 bg-black/60 border border-cyan-500/30 rounded-2xl mb-3">
          <Search className="w-5 h-5 text-[#00E5FF] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools…"
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-400 focus:outline-none font-sans"
          />
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* RESULTS LIST */}
        <div className="max-h-96 overflow-y-auto space-y-2 scrollbar-thin">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No matching command or module found.</div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={idx}
                  onClick={() => {
                    onNavigateTab(item.tab);
                    onClose();
                  }}
                  className="p-3.5 rounded-2xl bg-black/40 hover:bg-cyan-500/20 border border-cyan-500/20 hover:border-cyan-400 transition-all flex items-center justify-between cursor-pointer group"
                >
                  <div className="flex items-center space-x-3">
                    <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-[#00E5FF] group-hover:scale-110 transition-transform">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white group-hover:text-[#00E5FF] transition-colors">{item.title}</h4>
                      <p className="text-[11px] text-slate-400">{item.desc}</p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-cyan-400 group-hover:translate-x-1 transition-transform" />
                </div>
              );
            })
          )}
        </div>

        {/* FOOTER */}
        <div className="mt-3 pt-2 border-t border-cyan-500/20 flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>Navigation Shortcut</span>
          <span className="px-2 py-0.5 rounded bg-black border border-cyan-500/30 text-cyan-300">Esc to exit</span>
        </div>

      </div>
    </div>
  );
};
