import React, { useState, useEffect } from 'react';
import { Clock, CheckCircle2, AlertTriangle, ShieldAlert, Syringe, TestTube, Droplet, Heart, Activity } from 'lucide-react';

interface BundleTask {
  id: string;
  title: string;
  description: string;
  category: 'Diagnostics' | 'Antimicrobial' | 'Fluids' | 'Hemodynamics';
  icon: any;
  completed: boolean;
  completedAt?: string;
}

export const ResuscitationBundleTracker: React.FC = () => {
  // 3-Hour Resuscitation Timer (180 minutes = 10800 seconds)
  const [timeLeft, setTimeLeft] = useState<number>(7240); // e.g. ~2 hours remaining
  const [tasks, setTasks] = useState<BundleTask[]>([
    {
      id: 'task-1',
      title: 'Serum Lactate Measurement',
      description: 'Measure initial blood lactate level. Re-measure within 2-4 hours if initial lactate > 2.0 mmol/L.',
      category: 'Diagnostics',
      icon: TestTube,
      completed: true,
      completedAt: '14:22'
    },
    {
      id: 'task-2',
      title: 'Blood Cultures (x2 Sets)',
      description: 'Obtain blood cultures prior to administration of antimicrobial agents (Aerobic & Anaerobic bottles).',
      category: 'Diagnostics',
      icon: TestTube,
      completed: true,
      completedAt: '14:28'
    },
    {
      id: 'task-3',
      title: 'Empiric Broad-Spectrum Antibiotics',
      description: 'Administer empiric broad-spectrum IV antimicrobials (e.g. Vancomycin 25mg/kg + Zosyn 4.5g IV).',
      category: 'Antimicrobial',
      icon: Syringe,
      completed: false
    },
    {
      id: 'task-4',
      title: 'Crystalloid Fluid Resuscitation',
      description: 'Rapidly administer 30 mL/kg IV crystalloid fluid (Plasmalyte/Normal Saline) for MAP < 65 mmHg or Lactate >= 4.0 mmol/L.',
      category: 'Fluids',
      icon: Droplet,
      completed: false
    },
    {
      id: 'task-5',
      title: 'Vasopressor Infusion (Norepinephrine)',
      description: 'Apply 1st line vasopressors (Norepinephrine titration) if hypotensive during/after fluid resuscitation to maintain MAP >= 65 mmHg.',
      category: 'Hemodynamics',
      icon: Heart,
      completed: false
    }
  ]);

  useEffect(() => {
    const interval = setInterval(() => {
      setTimeLeft(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const toggleTask = (id: string) => {
    setTasks(prev =>
      prev.map(t => {
        if (t.id === id) {
          const nextState = !t.completed;
          return {
            ...t,
            completed: nextState,
            completedAt: nextState ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : undefined
          };
        }
        return t;
      })
    );
  };

  const completedCount = tasks.filter(t => t.completed).length;
  const progressPercent = Math.round((completedCount / tasks.length) * 100);

  const formatTimer = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="clay-card p-6 border border-cyan-500/40 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-cyan-500/20 pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold text-slate-950 bg-[#00E5FF]">SEPSIS-3 PROTOCOL</span>
            <h2 className="text-lg font-bold text-white flex items-center space-x-2 font-header">
              <Clock className="w-5 h-5 text-[#00E5FF]" />
              <span>3-Hour Hour-1 Sepsis Resuscitation Bundle Timeline</span>
            </h2>
          </div>
          <p className="text-xs text-cyan-200/70 mt-1">Surviving Sepsis Campaign (SSC) evidence-based emergency intervention checklist.</p>
        </div>

        {/* Live Timer Clock */}
        <div className="p-3 rounded-2xl bg-black/60 border border-cyan-500/40 flex items-center space-x-3 shadow-[0_0_20px_rgba(0,229,255,0.2)]">
          <Clock className="w-6 h-6 text-[#00E5FF] animate-pulse" />
          <div>
            <span className="text-[10px] font-mono uppercase text-cyan-200/60 block">Bundle Window Timer</span>
            <span className={`text-xl font-mono font-extrabold tracking-wider ${timeLeft < 1800 ? 'text-red-400 animate-pulse' : 'text-[#00E5FF]'}`}>
              {formatTimer(timeLeft)}
            </span>
          </div>
        </div>
      </div>

      {/* Bundle Progress Bar */}
      <div className="space-y-2">
        <div className="flex justify-between items-center text-xs font-mono">
          <span className="text-slate-300">Bundle Compliance Progress: {completedCount} / {tasks.length} Completed</span>
          <span className="text-[#00E5FF] font-bold">{progressPercent}%</span>
        </div>
        <div className="w-full h-3 rounded-full bg-black/60 border border-cyan-500/30 overflow-hidden p-0.5">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-500 shadow-[0_0_15px_#00E5FF]"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Task Checklist Grid */}
      <div className="space-y-3">
        {tasks.map((task) => {
          const Icon = task.icon;
          return (
            <div
              key={task.id}
              onClick={() => toggleTask(task.id)}
              className={`p-4 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-4 ${
                task.completed
                  ? 'bg-emerald-950/20 border-emerald-500/50 hover:border-emerald-400'
                  : 'bg-black/50 border-cyan-500/30 hover:border-cyan-400'
              }`}
            >
              <div className="flex items-start space-x-3.5">
                <div className={`p-2.5 rounded-xl border mt-0.5 shrink-0 ${
                  task.completed
                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-400/40 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                    : 'bg-cyan-500/10 text-[#00E5FF] border-cyan-500/30'
                }`}>
                  <Icon className="w-5 h-5" />
                </div>

                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className={`text-sm font-bold ${task.completed ? 'text-emerald-300 line-through' : 'text-white'}`}>
                      {task.title}
                    </h3>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/10 text-cyan-200/80 border border-white/10">
                      {task.category}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">{task.description}</p>
                </div>
              </div>

              <div className="shrink-0 flex flex-col items-end space-y-1">
                {task.completed ? (
                  <div className="flex items-center space-x-1.5 text-xs text-emerald-400 font-mono font-bold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Done ({task.completedAt})</span>
                  </div>
                ) : (
                  <div className="px-3 py-1 rounded-xl bg-cyan-500/10 text-[#00E5FF] border border-cyan-400/40 text-xs font-mono font-bold hover:bg-cyan-500/20 transition-all">
                    Mark Done
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
