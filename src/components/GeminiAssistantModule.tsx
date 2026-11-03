import React from 'react';
import { GeminiBrainChat } from './GeminiBrainChat';
import { Brain, Sparkles, Shield, Stethoscope, Activity, Zap, MessageSquare } from 'lucide-react';

export const GeminiAssistantModule: React.FC = () => {
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 animate-fade-in">
      
      {/* HEADER CARD */}
      <div className="clay-card p-6 border border-purple-500/40 relative overflow-hidden backdrop-blur-2xl">
        <div className="absolute top-0 right-0 w-96 h-96 bg-purple-500/10 rounded-full filter blur-3xl pointer-events-none -mr-20 -mt-20"></div>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
          <div>
            <div className="flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-400 animate-pulse shadow-[0_0_10px_#7B39FC]" />
              <span className="text-xs font-mono font-bold text-purple-300 uppercase tracking-wider">Generative Clinical Intelligence</span>
            </div>
            <h1 className="text-3xl font-extrabold font-header text-white tracking-tight mt-1.5 flex items-center space-x-3">
              <Brain className="w-8 h-8 text-purple-400 animate-pulse" />
              <span>AI Clinical Assistant Studio</span>
            </h1>
            <p className="text-xs text-purple-200/70 mt-1 max-w-2xl leading-relaxed">
              Interactive generative AI second opinion powered by Google Gemini API. Ask medical questions, evaluate sepsis resuscitation protocols, and analyze patient risk factors.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <span className="px-4 py-2 rounded-xl bg-purple-500/20 text-purple-300 font-mono font-bold text-xs border border-purple-400/40 shadow-[0_0_15px_rgba(123,57,252,0.3)]">
              Model: Gemini 1.5 Flash Active
            </span>
          </div>
        </div>
      </div>

      {/* FULL-PAGE AI ASSISTANT PANEL */}
      <div className="clay-card p-4 border border-cyan-500/30">
        <GeminiBrainChat embedded={true} />
      </div>

    </div>
  );
};
