import React, { useState, useEffect, useRef } from 'react';
import { generateGeminiResponse, ChatMessage } from '../services/geminiService';
import { Patient, VitalsInput } from '../types';
import { Brain, Send, Sparkles, X, Volume2, VolumeX, Stethoscope, Zap, RotateCcw, ChevronDown, CheckCircle2, MessageSquare, Flame } from 'lucide-react';

interface GeminiBrainChatProps {
  embedded?: boolean;
  activePatient?: Patient;
  currentVitals?: VitalsInput;
  riskScore?: number;
  riskTier?: string;
}

export const GeminiBrainChat: React.FC<GeminiBrainChatProps> = ({
  embedded = false,
  activePatient,
  currentVitals,
  riskScore,
  riskTier
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'gemini',
      text: `### 🧠 Hello Doctor! I am your Clinical AI Assistant.

I am your **Clinical Decision Support Assistant** powered by Google Gemini.

How can I assist you with **Sepsis-3 risk scoring, resuscitation protocols, or patient vitals analysis** today?`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [speechEnabled, setSpeechEnabled] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen || embedded) {
      scrollToBottom();
    }
  }, [messages, isOpen, embedded]);

  const speakText = (text: string) => {
    if (!speechEnabled || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const cleanText = text.replace(/[*#`_]/g, '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.rate = 1.05;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  };

  const handleSendMessage = async (textToSend?: string) => {
    const query = textToSend || inputText;
    if (!query.trim() || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInputText('');
    setLoading(true);

    try {
      const responseText = await generateGeminiResponse(query, messages, {
        patient: activePatient,
        vitals: currentVitals,
        riskScore: riskScore || activePatient?.current_risk_score,
        riskTier: riskTier || activePatient?.current_risk_tier
      });

      const geminiMsg: ChatMessage = {
        id: `gemini-${Date.now()}`,
        sender: 'gemini',
        text: responseText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setMessages((prev) => [...prev, geminiMsg]);
      speakText(responseText);
    } catch (err) {
      const errorMsg: ChatMessage = {
        id: `err-${Date.now()}`,
        sender: 'gemini',
        text: '⚠️ I encountered a temporary connection issue. Please try asking again!',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  const quickPrompts = [
    { label: '🩺 Analyze Patient Risk', prompt: activePatient ? `Analyze sepsis risk for patient ${activePatient.name}` : 'How do you analyze patient sepsis risk?' },
    { label: '⏱️ 3-Hour Resuscitation Bundle', prompt: 'What are the mandatory steps in the 3-Hour Sepsis Resuscitation Bundle?' },
    { label: '📊 qSOFA Criteria Guide', prompt: 'Explain the qSOFA scoring criteria and threshold points.' },
    { label: '🧠 Explain model explanations', prompt: 'How do Random Forest, XGBoost, and model-derived SHAP explanations work?' }
  ];

  // Helper to format simple markdown-like text
  const formatMarkdown = (content: string) => {
    const lines = content.split('\n');
    return lines.map((line, idx) => {
      if (line.startsWith('### ')) {
        return <h4 key={idx} className="text-sm font-bold text-[#00E5FF] mt-2 mb-1 font-header">{line.replace('### ', '')}</h4>;
      }
      if (line.startsWith('**') && line.endsWith('**')) {
        return <p key={idx} className="font-bold text-white my-1">{line.replace(/\*\*/g, '')}</p>;
      }
      if (line.startsWith('- ') || line.startsWith('* ')) {
        return (
          <li key={idx} className="ml-4 list-disc text-slate-200 text-xs my-0.5 leading-relaxed">
            {line.substring(2)}
          </li>
        );
      }
      if (/^\d+\./.test(line)) {
        return (
          <div key={idx} className="ml-2 text-xs text-cyan-100 font-semibold my-1">
            {line}
          </div>
        );
      }
      return <p key={idx} className="text-xs text-slate-300 my-0.5 leading-relaxed">{line}</p>;
    });
  };

  const ChatContent = (
    <div className="flex flex-col h-full bg-[#060810]/95 backdrop-blur-2xl border border-cyan-500/40 rounded-3xl overflow-hidden shadow-2xl">
      
      {/* CHAT HEADER */}
      <div className="p-4 bg-black/60 border-b border-cyan-500/30 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-2xl bg-purple-500/20 border border-purple-400/50 flex items-center justify-center text-purple-300 shadow-[0_0_20px_rgba(123,57,252,0.4)]">
            <Brain className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-header font-bold text-sm text-white">Clinical AI Assistant</span>
              <span className="text-[10px] px-2 py-0.5 rounded font-mono font-bold bg-cyan-500/20 text-[#00E5FF] border border-cyan-400/30">
                AI Active
              </span>
            </div>
            <p className="text-[10px] text-cyan-200/60 font-mono">Clinical Decision Support Intelligence</p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {/* Voice Speech Toggle */}
          <button
            onClick={() => setSpeechEnabled(!speechEnabled)}
            className={`p-2 rounded-xl border transition-all cursor-pointer ${
              speechEnabled ? 'bg-cyan-500/20 text-[#00E5FF] border-cyan-400/50' : 'text-slate-400 border-slate-700 hover:text-white'
            }`}
            title={speechEnabled ? 'Voice Response Enabled' : 'Enable Voice Response'}
          >
            {speechEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {!embedded && (
            <button
              onClick={() => setIsOpen(false)}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* QUICK PROMPTS CHIPS */}
      <div className="p-2.5 bg-black/40 border-b border-cyan-500/20 flex space-x-2 overflow-x-auto scrollbar-none">
        {quickPrompts.map((qp, i) => (
          <button
            key={i}
            onClick={() => handleSendMessage(qp.prompt)}
            className="px-3 py-1.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/30 text-cyan-300 text-[11px] font-mono whitespace-nowrap transition-all cursor-pointer flex items-center space-x-1 shrink-0"
          >
            <Sparkles className="w-3 h-3 text-[#00E5FF]" />
            <span>{qp.label}</span>
          </button>
        ))}
      </div>

      {/* MESSAGES LIST */}
      <div className="flex-1 p-4 overflow-y-auto space-y-4 scrollbar-thin">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] p-4 rounded-2xl ${
                msg.sender === 'user'
                  ? 'clay-btn-primary text-slate-950 font-medium text-xs rounded-tr-none'
                  : 'clay-card border border-cyan-500/30 text-slate-100 rounded-tl-none'
              }`}
            >
              {msg.sender === 'gemini' ? formatMarkdown(msg.text) : <p className="text-xs font-semibold">{msg.text}</p>}
            </div>
            <span className="text-[9px] font-mono text-cyan-200/50 mt-1 px-1">{msg.timestamp}</span>
          </div>
        ))}

        {loading && (
          <div className="flex items-center space-x-2 p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-mono w-max animate-pulse">
            <Brain className="w-4 h-4 text-[#00E5FF] animate-spin" />
            <span>Gemini Brain is analyzing clinical parameters...</span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* INPUT FORM */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendMessage();
        }}
        className="p-3 bg-black/60 border-t border-cyan-500/30 flex items-center space-x-2"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Ask Gemini Brain about patient risk, qSOFA, SIRS, or bundles..."
          className="flex-1 bg-black/50 border border-cyan-500/30 rounded-xl px-4 py-2.5 text-xs text-white placeholder-cyan-200/40 focus:outline-none focus:border-[#00E5FF] font-sans"
        />
        <button
          type="submit"
          disabled={loading || !inputText.trim()}
          className="p-2.5 clay-btn-primary text-slate-950 rounded-xl cursor-pointer disabled:opacity-40 shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

    </div>
  );

  if (embedded) {
    return <div className="h-[520px] w-full">{ChatContent}</div>;
  }

  return (
    <>
      {/* FLOATING BRAIN BUTTON */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-50 p-4 rounded-full clay-btn-purple text-white shadow-[0_0_30px_rgba(123,57,252,0.5)] cursor-pointer flex items-center space-x-2 group hover:scale-105 transition-all"
        >
          <Brain className="w-7 h-7 text-purple-200 animate-pulse" />
          <span className="font-header font-bold text-xs pr-1 hidden sm:inline">AI Assistant</span>
          <span className="w-2.5 h-2.5 rounded-full bg-[#00E5FF] animate-ping" />
        </button>
      )}

      {/* FLOATING CHAT MODAL */}
      {isOpen && (
        <div className="fixed bottom-6 right-6 z-50 w-full max-w-lg h-[600px] animate-fade-in px-4 sm:px-0">
          {ChatContent}
        </div>
      )}
    </>
  );
};
