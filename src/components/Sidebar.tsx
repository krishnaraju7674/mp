import { Brand } from './Welcome';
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

  function navigate(id: string) {
    setActiveTab(id);
    setMobileOpen(false);
  }

  const destinations = isAdmin ? [...navItems,
    {id: 'dataset-pipeline', label: 'Dataset pipeline', icon: Database, badge: null},
    {id: 'calculators', label: 'Calculators', icon: Calculator, badge: null},
    {id: 'ai-assistant', label: 'AI Assistant', icon: Brain, badge: null},
    {id: 'alerts', label: 'Alerts', icon: Bell, badge: unreadAlerts.length || null},
  ] : navItems;

  return <>
    <div className="toolbar">
      <button onClick={() => setMobileOpen(true)} className="phone" aria-label="Open navigation"><Menu/></button>
      <button onClick={onOpenSearch} className="finder"><Search size={18}/> Search tools <kbd>Ctrl K</kbd></button>
      <button aria-label="View alerts" onClick={() => navigate('alerts')}><Bell size={20}/>{unreadAlerts.length || ''}</button>
      <strong>{currentUser.name}</strong>
    </div>
    {mobileOpen && <button className="shade" aria-label="Close menu" onClick={() => setMobileOpen(false)}/>}
    <aside className={'rail' + (mobileOpen ? ' opened' : '')}>
      <button onClick={() => navigate('dashboard')}><Brand/></button>
      <nav>{destinations.map(({id, icon: Icon, label, badge}) =>
        <button key={id} onClick={() => navigate(id)} aria-current={activeTab === id || (id === 'patients' && activeTab === 'patient-detail') ? 'page' : undefined}>
          <Icon size={18}/>{label}{badge ? <b>{badge}</b> : null}
        </button>)}</nav>
      <button onClick={onLogout}><LogOut size={18}/> Sign out</button>
    </aside>
    <nav className="dock">
      {destinations.filter(item => ['dashboard','patients','alerts'].includes(item.id)).map(({id, icon: Icon,label}) =>
        <button key={id} aria-current={activeTab === id ? 'page' : undefined} onClick={() => navigate(id)}>
          <Icon size={20}/>{id === 'dashboard' ? 'Home' : label}
        </button>)}
      <button onClick={() => setMobileOpen(true)}><Menu size={20}/>More</button>
    </nav>
  </>;
};
