import React, { useState } from 'react';
import { User, AlertItem } from '../types';
import {
  Activity, Bell, User as UserIcon, LogOut, CheckCircle2, AlertTriangle,
  FileText, LayoutDashboard, Users, BookOpen, Sparkles, ChevronRight, Menu,
  X, Brain, Database, Calculator, Search, HeartPulse, Clock, Stethoscope, Bed,
  ClipboardList
} from 'lucide-react';

interface SidebarProps {
  currentUser: User;
  onLogout: () => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  alerts: AlertItem[];
  onAcknowledgeAlert: (id: string) => void;
  onOpenSearch?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentUser,
  onLogout,
  activeTab,
  setActiveTab,
  alerts,
  onAcknowledgeAlert,
  onOpenSearch
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const unreadAlerts = alerts.filter(a => !a.acknowledged);
  const isDoctor = currentUser.role !== 'nurse';
  const isAdmin = currentUser.role === 'admin';

  interface SidebarNavItem {
    id: string;
    label: string;
    icon: any;
    badge: number | null;
    purple?: boolean;
    alertColor?: boolean;
  }

  // Role-Specific Navigation Menu (Zero cross-role bleeding)
  const navItems: SidebarNavItem[] = isAdmin
    ? [
        { id: 'dashboard', label: 'Administrator Dashboard', icon: LayoutDashboard, badge: null },
        { id: 'patients', label: 'Patients', icon: Users, badge: null },
        { id: 'admin', label: 'Administration', icon: Database, badge: null },
        { id: 'about', label: 'Clinical Protocols', icon: BookOpen, badge: null },
      ]
    : isDoctor
      ? [
        { id: 'dashboard', label: 'Doctor Dashboard', icon: LayoutDashboard, badge: null },
        { id: 'patients', label: 'Patients', icon: Users, badge: null },
        { id: 'symptom-analysis', label: 'Symptom Analysis', icon: ClipboardList, badge: null },
        { id: 'clinical-reports', label: 'Clinical Reports', icon: FileText, badge: null },
        { id: 'report-comparison', label: 'Compare Reports', icon: FileText, badge: null },
        { id: 'alerts', label: 'Alerts', icon: AlertTriangle, badge: unreadAlerts.length > 0 ? unreadAlerts.length : null, alertColor: true },
        { id: 'about', label: 'Clinical Protocols', icon: BookOpen, badge: null },
      ]
      : [
        { id: 'dashboard', label: 'Nurse Dashboard', icon: HeartPulse, badge: null },
        { id: 'patients', label: 'Patients', icon: Users, badge: null },
        { id: 'symptom-analysis', label: 'Symptom Analysis', icon: ClipboardList, badge: null },
        { id: 'clinical-reports', label: 'Clinical Reports', icon: FileText, badge: null },
        { id: 'report-comparison', label: 'Compare Reports', icon: FileText, badge: null },
        { id: 'add-patient', label: '+ Add New Patient', icon: Activity, badge: null },
        { id: 'alerts', label: 'Alerts', icon: AlertTriangle, badge: unreadAlerts.length > 0 ? unreadAlerts.length : null, alertColor: true },
        { id: 'tasks', label: 'Tasks', icon: CheckCircle2, badge: null },
        { id: 'about', label: 'Protocols & Guidelines', icon: BookOpen, badge: null },
      ];

  return (
    <>
      {/* Mobile Toggle Button */}
      <button
        onClick={() => setMobileOpen(!mobileOpen)}
        className="lg:hidden fixed top-4 left-4 z-50 p-2.5 rounded-2xl clay-card border border-cyan-500/40 text-white shadow-xl cursor-pointer"
        aria-label="Toggle Sidebar"
      >
        {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      {/* Backdrop for Mobile */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="lg:hidden fixed inset-0 z-40 bg-black/80 backdrop-blur-sm"
        />
      )}

      {/* Sidebar Aside */}
      <aside
        className={`fixed top-0 left-0 z-40 h-screen transition-all duration-300 border-r border-clinical-border/40 bg-[#070A12]/95 backdrop-blur-2xl flex flex-col justify-between ${
          collapsed ? 'w-20' : 'w-72'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Top Header & Navigation */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-4 py-5 space-y-5">
          
          {/* Brand Header */}
          <div className="flex items-center justify-between pb-3 border-b border-clinical-border/30">
            <div className="flex items-center space-x-3 overflow-hidden cursor-pointer" onClick={() => setActiveTab('dashboard')}>
              <div className={`p-2 rounded-xl border shrink-0 ${
                isDoctor
                  ? 'bg-cyan-500/10 border-cyan-400/40 text-[#00E5FF]'
                  : 'bg-purple-500/10 border-purple-400/40 text-purple-300'
              }`}>
                {isAdmin
                  ? <Database className="w-5 h-5 animate-pulse" />
                  : isDoctor
                    ? <Activity className="w-5 h-5 animate-pulse" />
                    : <HeartPulse className="w-5 h-5 animate-pulse" />}
              </div>
              {!collapsed && (
                <div>
                  <h1 className="text-sm font-bold font-header text-white leading-none">
                    SepsisCDSS <span className={isDoctor ? 'text-[#00E5FF]' : 'text-purple-400'}>v2.0</span>
                  </h1>
                  <span className={`text-[10px] font-mono font-bold tracking-wider ${
                    isDoctor ? 'text-cyan-400/80' : 'text-purple-400/80'
                  }`}>
                    {isAdmin ? 'ADMINISTRATION' : isDoctor ? 'PHYSICIAN SUITE' : 'NURSING STATION'}
                  </span>
                </div>
              )}
            </div>

            <button
              onClick={() => setCollapsed(!collapsed)}
              className="hidden lg:flex p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            >
              <ChevronRight className={`w-4 h-4 transition-transform ${collapsed ? '' : 'rotate-180'}`} />
            </button>
          </div>

          {/* Quick Search Shortcut */}
          {onOpenSearch && !collapsed && (
            <button
              onClick={onOpenSearch}
              className="w-full py-2 px-3 rounded-xl bg-clinical-surface/60 hover:bg-clinical-surface border border-clinical-border/40 text-slate-400 hover:text-white text-xs flex items-center justify-between transition-all cursor-pointer"
            >
              <div className="flex items-center space-x-2">
                <Search className="w-3.5 h-3.5 text-cyan-400" />
                <span>Search patient / EHR...</span>
              </div>
              <kbd className="px-1.5 py-0.5 rounded bg-black/50 border border-white/10 text-[10px] font-mono">Ctrl K</kbd>
            </button>
          )}

          {/* Role Status Tag */}
          {!collapsed && (
            <div className={`p-3 rounded-xl border text-xs flex items-center space-x-2.5 ${
              isDoctor
                ? 'bg-cyan-950/20 border-cyan-500/30 text-cyan-300'
                : 'bg-purple-950/20 border-purple-500/30 text-purple-300'
            }`}>
              {isAdmin
                ? <Database className="w-4 h-4 text-[#00E5FF] shrink-0" />
                : isDoctor
                  ? <Stethoscope className="w-4 h-4 text-[#00E5FF] shrink-0" />
                  : <HeartPulse className="w-4 h-4 text-purple-300 shrink-0" />}
              <div className="overflow-hidden">
                <div className="font-bold text-white truncate">{currentUser.name}</div>
                <div className="text-[10px] font-mono opacity-80 truncate">{currentUser.department || (isAdmin ? 'Administrator' : isDoctor ? 'MICU' : 'ICU Ward 4')}</div>
              </div>
            </div>
          )}

          {/* Navigation Items List */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id
                || (item.id === 'patients' && activeTab === 'patient-detail');

              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? isDoctor
                        ? 'bg-gradient-to-r from-cyan-500/20 to-teal-500/10 text-[#00E5FF] border border-cyan-400/40 shadow-[0_0_15px_rgba(0,229,255,0.2)] font-bold'
                        : 'bg-gradient-to-r from-purple-500/20 to-indigo-500/10 text-purple-300 border border-purple-400/40 shadow-[0_0_15px_rgba(168,85,247,0.2)] font-bold'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  } ${collapsed ? 'justify-center px-0' : ''}`}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? isDoctor ? 'text-[#00E5FF]' : 'text-purple-300'
                      : item.purple ? 'text-purple-400' : 'text-slate-400'
                  }`} />
                  
                  {!collapsed && (
                    <span className="flex-1 text-left truncate">{item.label}</span>
                  )}

                  {!collapsed && item.badge !== null && item.badge !== undefined && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-500 text-white font-mono">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Profile & Sign Out Bar (Role Isolated — NO switch role button) */}
        <div className="p-4 border-t border-clinical-border/30 bg-black/40 space-y-2">
          {!collapsed ? (
            <div className="flex items-center justify-between">
              <div className="overflow-hidden">
                <div className="text-xs font-bold text-white truncate">{currentUser.name}</div>
                <div className="text-[10px] font-mono text-slate-400 truncate">{currentUser.email}</div>
              </div>

              <button
                onClick={onLogout}
                className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 hover:text-red-300 transition-colors cursor-pointer"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex justify-center">
              <button
                onClick={onLogout}
                className="p-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 transition-colors cursor-pointer"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
