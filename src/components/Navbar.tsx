import React, { useState } from 'react';
import { User, AlertItem } from '../types';
import {
  Activity, Bell, User as UserIcon, Volume2, VolumeX, LogOut,
  CheckCircle2, AlertTriangle, FileText, LayoutDashboard, Users,
  BookOpen, Sparkles, HeartPulse, Stethoscope
} from 'lucide-react';

interface NavbarProps {
  currentUser: User;
  onLogout: () => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  alerts: AlertItem[];
  onAcknowledgeAlert: (id: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentUser,
  onLogout,
  activeTab,
  setActiveTab,
  alerts,
  onAcknowledgeAlert
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const unreadAlerts = alerts.filter(a => !a.acknowledged);
  const isDoctor = currentUser.role === 'doctor';

  return (
    <header className="sticky top-0 z-40 w-full glass-panel border-b border-clinical-border/50 bg-[#070A12]/90 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        
        {/* Left: Brand Identity */}
        <div className="flex items-center space-x-3 cursor-pointer" onClick={() => setActiveTab('dashboard')}>
          <div className={`p-2.5 rounded-2xl border transition-all ${
            isDoctor
              ? 'bg-cyan-500/10 border-cyan-400/40 text-[#00E5FF] shadow-[0_0_15px_rgba(0,229,255,0.25)]'
              : 'bg-purple-500/10 border-purple-400/40 text-purple-300 shadow-[0_0_15px_rgba(168,85,247,0.25)]'
          }`}>
            {isDoctor ? (
              <Activity className="w-5 h-5 animate-pulse" />
            ) : (
              <HeartPulse className="w-5 h-5 animate-pulse" />
            )}
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-base font-bold font-header tracking-tight text-white">
                SepsisCDSS <span className={isDoctor ? 'text-[#00E5FF]' : 'text-purple-400'}>v2.0</span>
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                isDoctor
                  ? 'bg-cyan-500/20 text-[#00E5FF] border border-cyan-400/40'
                  : 'bg-purple-500/20 text-purple-300 border border-purple-400/40'
              }`}>
                {isDoctor ? 'PHYSICIAN' : 'NURSE'}
              </span>
            </div>
            <p className="text-[10px] font-mono text-clinical-muted hidden sm:block">
              {isDoctor ? 'Physician Decision Support • No clinical benchmark configured' : 'Bedside Triage & Clinical Review'}
            </p>
          </div>
        </div>

        {/* Center: Quick Nav Links */}
        <nav className="hidden lg:flex items-center space-x-1 bg-clinical-surface/40 p-1 rounded-2xl border border-clinical-border/30">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 transition-all ${
              activeTab === 'dashboard'
                ? isDoctor
                  ? 'bg-gradient-to-r from-clinical-cyan/20 to-clinical-teal/20 text-clinical-cyan border border-clinical-cyan/40 shadow-glow-cyan'
                  : 'bg-gradient-to-r from-purple-500/20 to-indigo-500/20 text-purple-300 border border-purple-400/40 shadow-glow-purple'
                : 'text-clinical-muted hover:text-white hover:bg-clinical-card/60'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>{isDoctor ? 'Dashboard' : 'Nursing Station'}</span>
          </button>

          <button
            onClick={() => setActiveTab('patients')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 transition-all ${
              activeTab === 'patients'
                ? 'bg-gradient-to-r from-clinical-cyan/20 to-clinical-teal/20 text-clinical-cyan border border-clinical-cyan/40 shadow-glow-cyan'
                : 'text-clinical-muted hover:text-white hover:bg-clinical-card/60'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>{isDoctor ? 'Patients' : 'Bedside Triage'}</span>
          </button>

          <button
            onClick={() => setActiveTab('vitals-entry')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 transition-all ${
              activeTab === 'vitals-entry'
                ? 'bg-gradient-to-r from-clinical-cyan/20 to-clinical-teal/20 text-clinical-cyan border border-clinical-cyan/40 shadow-glow-cyan'
                : 'text-clinical-muted hover:text-white hover:bg-clinical-card/60'
            }`}
          >
            <Activity className="w-4 h-4 text-clinical-teal" />
            <span>{isDoctor ? 'Predictor' : 'Vitals Entry'}</span>
          </button>

          <button
            onClick={() => setActiveTab('alerts')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 transition-all ${
              activeTab === 'alerts'
                ? 'bg-gradient-to-r from-clinical-red/20 to-clinical-amber/20 text-clinical-red border border-clinical-red/40 shadow-glow-red'
                : 'text-clinical-muted hover:text-white hover:bg-clinical-card/60'
            }`}
          >
            <AlertTriangle className="w-4 h-4 text-clinical-amber" />
            <span>Alerts</span>
            {unreadAlerts.length > 0 && (
              <span className="bg-clinical-red text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full shadow-glow-red">
                {unreadAlerts.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('about')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 transition-all ${
              activeTab === 'about'
                ? 'bg-gradient-to-r from-clinical-cyan/20 to-clinical-teal/20 text-clinical-cyan border border-clinical-cyan/40 shadow-glow-cyan'
                : 'text-clinical-muted hover:text-white hover:bg-clinical-card/60'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Protocols</span>
          </button>
        </nav>

        {/* Right: Sound, Notifications & Role Profile */}
        <div className="flex items-center space-x-3">
          
          {/* Audio Chime Toggle */}
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-2.5 rounded-xl bg-clinical-surface border border-clinical-border/40 text-clinical-muted hover:text-white transition-colors"
            title={soundEnabled ? 'Alert Chime Enabled' : 'Alert Chime Muted'}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-clinical-cyan" />
            ) : (
              <VolumeX className="w-4 h-4 text-clinical-muted" />
            )}
          </button>

          {/* Notifications Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="p-2.5 rounded-xl bg-clinical-surface border border-clinical-border/40 text-clinical-muted hover:text-white relative transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadAlerts.length > 0 && (
                <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-clinical-red rounded-full ring-2 ring-clinical-bg animate-pulse" />
              )}
            </button>

            {/* Notification Tray */}
            {showNotifications && (
              <div className="absolute right-0 mt-3 w-80 sm:w-96 glass-panel border border-clinical-border/50 rounded-2xl shadow-2xl p-4 z-50 animate-fade-in bg-[#0B0F19]/95 backdrop-blur-xl">
                <div className="flex items-center justify-between pb-3 border-b border-clinical-border/30">
                  <div className="flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-clinical-red" />
                    <span className="text-xs font-bold text-white uppercase font-mono">
                      {isDoctor ? 'Physician Clinical Alerts' : 'Bedside Alarms'}
                    </span>
                  </div>
                  <span className="text-[10px] text-clinical-muted font-mono">{unreadAlerts.length} Unacknowledged</span>
                </div>

                <div className="mt-3 space-y-2 max-h-72 overflow-y-auto scrollbar-thin">
                  {unreadAlerts.length === 0 ? (
                    <div className="py-6 text-center text-xs text-clinical-muted font-mono">
                      All clinical alerts acknowledged.
                    </div>
                  ) : (
                    unreadAlerts.slice(0, 5).map((alert) => (
                      <div
                        key={alert.id}
                        className={`p-3 rounded-xl border text-xs space-y-2 ${
                          alert.risk_level === 'High'
                            ? 'bg-clinical-red/10 border-clinical-red/30'
                            : 'bg-clinical-amber/10 border-clinical-amber/30'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white">{alert.patient_name}</span>
                          <span className="font-mono text-[10px] text-clinical-muted">
                            {new Date(alert.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-clinical-muted leading-relaxed text-[11px]">{alert.message}</p>
                        <div className="flex justify-end">
                          <button
                            onClick={() => onAcknowledgeAlert(alert.id)}
                            className="px-2.5 py-1 rounded bg-clinical-surface hover:bg-clinical-card border border-clinical-border/40 text-[10px] font-mono text-white flex items-center space-x-1"
                          >
                            <CheckCircle2 className="w-3 h-3 text-clinical-emerald" />
                            <span>Acknowledge</span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Profile — Strictly Role-Isolated */}
          <div className="flex items-center space-x-2.5 pl-2 border-l border-clinical-border/40">
            <div className="hidden sm:flex flex-col items-end">
              <span className="text-xs font-semibold text-white">{currentUser.name}</span>
              <span className={`text-[10px] font-mono font-bold uppercase ${
                isDoctor ? 'text-[#00E5FF]' : 'text-purple-300'
              }`}>
                {isDoctor ? 'Attending MD • MICU' : 'Bedside RN • ICU Ward 4'}
              </span>
            </div>

            <div className={`p-2 rounded-xl border ${
              isDoctor
                ? 'bg-cyan-500/10 border-cyan-400/30 text-[#00E5FF]'
                : 'bg-purple-500/10 border-purple-400/30 text-purple-300'
            }`}>
              {isDoctor ? (
                <Stethoscope className="w-4 h-4" />
              ) : (
                <HeartPulse className="w-4 h-4" />
              )}
            </div>

            <button
              onClick={onLogout}
              className="p-2.5 rounded-xl bg-clinical-surface border border-clinical-border/40 text-clinical-muted hover:text-clinical-red transition-colors cursor-pointer"
              title="Sign Out of Session"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

        </div>
      </div>
    </header>
  );
};
