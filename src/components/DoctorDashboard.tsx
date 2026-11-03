import React, { useState, useEffect, useMemo } from 'react';
import {
  User, Patient, VitalsInput, AlertItem, RiskTier, ConditionTrend,
  DeteriorationComparison, ShapFactor, DoctorNote, PatientHistoryEntry
} from '../types';
import {
  fetchPatients, fetchAlerts, fetchPatientHistory, createPatient,
  getLocalDoctorNotes, addDoctorNote, updateDoctorNote,
  acknowledgeAlert, computeDeterioration
} from '../services/api';
import {
  Activity, AlertTriangle, CheckCircle2, Clock, Users,
  HeartPulse, ShieldAlert, ArrowUpRight, ArrowDownRight,
  Search, Filter, Bell, LogOut, ArrowLeft, Stethoscope,
  Thermometer, Wind, Droplets, Info, FileText, Check, Edit2,
  Plus, TrendingUp, TrendingDown, Minus, Calendar, ChevronRight,
  AlertOctagon, User as UserIcon, RefreshCw
} from 'lucide-react';
import { MedicalReportPanel } from './MedicalReportPanel';
import { ShapExplanation } from './ShapExplanation';

interface DoctorDashboardProps {
  currentUser: User;
  onLogout: () => void;
  initialTab?: 'dashboard' | 'patients' | 'alerts' | 'patient-detail' | 'symptom-analysis' | 'clinical-reports' | 'report-comparison';
  selectedPatientId?: string;
  onSelectPatient?: (patientId: string) => void;
  onNavigateTab?: (tab: string) => void;
}

export const DoctorDashboard: React.FC<DoctorDashboardProps> = ({
  currentUser,
  onLogout,
  initialTab = 'dashboard',
  selectedPatientId: propSelectedPatientId,
  onSelectPatient: propOnSelectPatient,
  onNavigateTab
}) => {
  // Navigation: Dashboard | Patients | Alerts | Patient Detail view
  type DoctorTab = 'dashboard' | 'patients' | 'alerts' | 'patient-detail' | 'symptom-analysis' | 'clinical-reports' | 'report-comparison';
  const [activeTab, setActiveTabState] = useState<DoctorTab>(initialTab);
  const setActiveTab = (tab: DoctorTab) => {
    setActiveTabState(tab);
    onNavigateTab?.(tab);
  };
  const [previousTab, setPreviousTab] = useState<'dashboard' | 'patients' | 'alerts'>('dashboard');

  useEffect(() => {
    setActiveTabState(initialTab);
  }, [initialTab]);

  // Data state
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientsLoaded, setPatientsLoaded] = useState(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>(propSelectedPatientId || '');
  const [patientLoadError, setPatientLoadError] = useState('');
  const [showAddPatient, setShowAddPatient] = useState(false);
  const [savingPatient, setSavingPatient] = useState(false);
  const [patientFormError, setPatientFormError] = useState('');
  const [newPatient, setNewPatient] = useState({
    patient_code: '',
    name: '',
    age: '',
    gender: 'Other',
    department: '',
    bed_number: '',
    medical_history: '',
  });
  const [patientHistory, setPatientHistory] = useState<PatientHistoryEntry[]>([]);
  const [showNotificationDropdown, setShowNotificationDropdown] = useState<boolean>(false);
  const [lastRefreshedTime, setLastRefreshedTime] = useState<string>(
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  // Search & Filters for Patients
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [riskFilter, setRiskFilter] = useState<string>('All');
  const [trendFilter, setTrendFilter] = useState<string>('All');

  // Search & Filters for Alerts
  const [alertSeverityFilter, setAlertSeverityFilter] = useState<string>('All');
  const [alertStatusFilter, setAlertStatusFilter] = useState<'all' | 'unacknowledged' | 'acknowledged'>('all');

  // Doctor Notes State
  const [patientNotes, setPatientNotes] = useState<DoctorNote[]>([]);
  const [newNoteText, setNewNoteText] = useState<string>('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState<string>('');
  const [isAddingNote, setIsAddingNote] = useState<boolean>(false);

  // Load initial data
  useEffect(() => {
    let active = true;
    Promise.all([fetchPatients(), fetchAlerts()]).then(([loadedPatients, loadedAlerts]) => {
      if (!active) return;
      setPatients(loadedPatients);
      setAlerts(loadedAlerts);
      setPatientLoadError('');
      const nextPatientId = propSelectedPatientId || loadedPatients[0]?.id || '';
      setSelectedPatientId(nextPatientId);
    }).catch((error) => {
      console.error('Unable to load doctor dashboard records:', error);
      if (active) {
        setPatientLoadError(error instanceof Error ? error.message : 'Unable to load patients.');
      }
    }).finally(() => {
      if (active) setPatientsLoaded(true);
    });
    return () => { active = false; };
  }, [propSelectedPatientId]);

  useEffect(() => {
    let active = true;
    const refreshClinicalRecords = async () => {
      try {
        const [latestPatients, latestAlerts] = await Promise.all([
          fetchPatients(),
          fetchAlerts(),
        ]);
        if (active) {
          setPatients(latestPatients);
          setAlerts(latestAlerts);
          setLastRefreshedTime(new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }));
        }
      } catch (error) {
        if (active) console.error('Unable to refresh doctor dashboard records:', error);
      }
    };
    const handleReportAnalyzed = () => { void refreshClinicalRecords(); };
    window.addEventListener('sepsis-report-analyzed', handleReportAnalyzed);
    const intervalId = window.setInterval(refreshClinicalRecords, 10_000);
    return () => {
      active = false;
      window.removeEventListener('sepsis-report-analyzed', handleReportAnalyzed);
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!selectedPatientId) {
      setPatientHistory([]);
      return () => { active = false; };
    }
    fetchPatientHistory(selectedPatientId).then(({ history }) => {
      if (active) setPatientHistory(history);
    }).catch((error) => {
      console.error('Unable to load patient history:', error);
      if (active) setPatientHistory([]);
    });
    const intervalId = window.setInterval(() => {
      fetchPatientHistory(selectedPatientId).then(({ history }) => {
        if (active) setPatientHistory(history);
      }).catch((error) => {
        if (active) console.error('Unable to refresh patient history:', error);
      });
    }, 10_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [selectedPatientId]);

  // Load notes whenever selected patient changes
  useEffect(() => {
    if (selectedPatientId) {
      const notes = getLocalDoctorNotes(selectedPatientId);
      setPatientNotes(notes);
      setIsAddingNote(false);
      setEditingNoteId(null);
    }
  }, [selectedPatientId]);

  // Sync selected patient with parent
  const handleSelectPatient = (patientId: string, returnTab: 'dashboard' | 'patients' | 'alerts' = 'dashboard') => {
    setSelectedPatientId(patientId);
    setPreviousTab(returnTab);
    setActiveTab('patient-detail');
    if (propOnSelectPatient) {
      propOnSelectPatient(patientId);
    }
  };

  // Selected Patient Details
  const selectedPatient = useMemo(() => {
    return patients.find(p => p.id === selectedPatientId) || patients[0] || null;
  }, [patients, selectedPatientId]);

  const handleCreatePatient = async (event: React.FormEvent) => {
    event.preventDefault();
    const age = Number(newPatient.age);
    if (!newPatient.name.trim() || !Number.isInteger(age) || age < 1 || age > 125) {
      setPatientFormError('Enter the patient’s name and a valid age between 1 and 125.');
      return;
    }
    setSavingPatient(true);
    setPatientFormError('');
    try {
      const created = await createPatient({
        patient_code: newPatient.patient_code.trim() || undefined,
        name: newPatient.name.trim(),
        age,
        gender: newPatient.gender,
        department: newPatient.department.trim() || 'Not specified',
        bed_number: newPatient.bed_number.trim() || 'Not assigned',
        medical_history: newPatient.medical_history.trim() || undefined,
        admission_date: new Date().toISOString(),
      });
      setPatients((current) => [created, ...current.filter((patient) => patient.id !== created.id)]);
      setSelectedPatientId(created.id);
      setNewPatient({
        patient_code: '',
        name: '',
        age: '',
        gender: 'Other',
        department: '',
        bed_number: '',
        medical_history: '',
      });
      setShowAddPatient(false);
    } catch (error) {
      setPatientFormError(error instanceof Error ? error.message : 'Unable to add patient.');
    } finally {
      setSavingPatient(false);
    }
  };

  // Selected Patient History
  // Latest vs Previous history entries
  const latestEntry = patientHistory[patientHistory.length - 1];
  const prevEntry = patientHistory.length > 1 ? patientHistory[patientHistory.length - 2] : null;

  // No observation is represented as missing rather than a fabricated normal value.
  const latestVitals: Partial<VitalsInput> = useMemo(() => {
    return latestEntry?.vitals || {};
  }, [latestEntry]);

  const prevVitals: Partial<VitalsInput> | undefined = useMemo(() => {
    return prevEntry?.vitals;
  }, [prevEntry]);

  // Clinical Deterioration Calculation
  const deterioration = useMemo(() => {
    return computeDeterioration(latestVitals, prevVitals);
  }, [latestVitals, prevVitals]);

  // Risk change calculation
  const currentRiskScore = selectedPatient?.current_risk_score ?? latestEntry?.risk_score;
  const currentRiskTier = selectedPatient?.current_risk_tier ?? latestEntry?.risk_tier;
  const previousRiskScore = prevEntry?.risk_score;
  const riskDiff = currentRiskScore != null && previousRiskScore != null
    ? Math.round(currentRiskScore - previousRiskScore)
    : null;

  // Filtered and urgency-ordered patients
  const filteredPatients = useMemo(() => {
    return patients
      .filter(p => {
        const matchesSearch =
          p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.patient_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.bed_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.department.toLowerCase().includes(searchQuery.toLowerCase());

        const matchesRisk = riskFilter === 'All' || p.current_risk_tier === riskFilter;
        const matchesTrend = trendFilter === 'All' || p.condition_trend === trendFilter;

        return matchesSearch && matchesRisk && matchesTrend;
      })
      .sort((a, b) => {
        // Priority order: Critical -> High -> Moderate -> Low
        const tierWeights: Record<RiskTier, number> = {
          Critical: 4,
          High: 3,
          Moderate: 2,
          Low: 1
        };
        const weightA = a.current_risk_tier ? tierWeights[a.current_risk_tier] : 0;
        const weightB = b.current_risk_tier ? tierWeights[b.current_risk_tier] : 0;

        if (weightB !== weightA) return weightB - weightA;
        return (b.current_risk_score || 0) - (a.current_risk_score || 0);
      });
  }, [patients, searchQuery, riskFilter, trendFilter]);

  // Filtered Alerts
  const filteredAlerts = useMemo(() => {
    return alerts.filter(a => {
      const matchesSeverity = alertSeverityFilter === 'All' || a.risk_level === alertSeverityFilter;
      const matchesStatus =
        alertStatusFilter === 'all' ||
        (alertStatusFilter === 'unacknowledged' && !a.acknowledged) ||
        (alertStatusFilter === 'acknowledged' && a.acknowledged);
      return matchesSeverity && matchesStatus;
    });
  }, [alerts, alertSeverityFilter, alertStatusFilter]);

  // Unacknowledged alerts count
  const unreadAlerts = useMemo(() => {
    return alerts.filter(a => !a.acknowledged);
  }, [alerts]);

  // Dashboard Overview Summary Counts
  const totalPatientsCount = patients.length;
  const highOrCriticalCount = useMemo(() => {
    return patients.filter(p => p.current_risk_tier === 'Critical' || p.current_risk_tier === 'High').length;
  }, [patients]);
  const deterioratingCount = useMemo(() => {
    return patients.filter(p => p.condition_trend === 'Deteriorating').length;
  }, [patients]);
  const activeAlertsCount = unreadAlerts.length;
  const criticalAlertsCount = useMemo(() => {
    return unreadAlerts.filter(alert => alert.risk_level === 'Critical').length;
  }, [unreadAlerts]);
  const patientsAwaitingReviewCount = useMemo(() => {
    return new Set(unreadAlerts.map(alert => alert.patient_id)).size;
  }, [unreadAlerts]);

  // Handle alert acknowledgement by doctor
  const handleAcknowledgeAlert = async (alertId: string) => {
    try {
      await acknowledgeAlert(alertId, currentUser.name);
      setAlerts(alerts.map(alert => alert.id === alertId ? { ...alert, acknowledged: true } : alert));
    } catch (error) {
      console.error('Unable to acknowledge alert:', error);
    }
  };

  // Handle adding a new doctor note
  const handleSaveNote = () => {
    if (!newNoteText.trim() || !selectedPatientId) return;
    const doctorName = currentUser.name || 'Clinician';
    const created = addDoctorNote(selectedPatientId, newNoteText.trim(), doctorName);
    setPatientNotes([created, ...patientNotes]);
    setNewNoteText('');
    setIsAddingNote(false);
  };

  // Handle editing note
  const handleUpdateNote = (noteId: string) => {
    if (!editingNoteText.trim() || !selectedPatientId) return;
    const updated = updateDoctorNote(selectedPatientId, noteId, editingNoteText.trim());
    if (updated) {
      setPatientNotes(patientNotes.map(n => n.id === noteId ? updated : n));
      setEditingNoteId(null);
      setEditingNoteText('');
    }
  };

  // Risk change explanation drivers
  const riskChangeDrivers: string[] = useMemo(() => {
    return deterioration.comparisons
      .map(c => `${c.parameter}: ${c.previous} → ${c.current}`);
  }, [deterioration]);

  // Data recency evaluation
  const recencyStatus: { label: string; color: string; badge: string } = useMemo(() => {
    const updatedAt = latestEntry ? new Date(latestEntry.timestamp).getTime() : Number.NaN;
    const ageMinutes = (Date.now() - updatedAt) / 60000;
    if (!Number.isFinite(updatedAt) || ageMinutes < 0) {
      return {
        label: 'No observation available',
        color: 'text-slate-400 border-slate-700 bg-slate-800/40',
        badge: 'Unavailable'
      };
    }
    const isCurrent = ageMinutes <= 15;
    return {
      label: isCurrent ? 'Updated within 15 min' : 'Last observation is older than 15 min',
      color: isCurrent ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10' : 'text-amber-300 border-amber-500/30 bg-amber-500/10',
      badge: isCurrent ? 'Recent' : 'Stale'
    };
  }, [latestEntry]);

  return (
    <div className="min-h-screen bg-[#070A12] text-slate-100 flex flex-col font-sans selection:bg-cyan-500/30">
      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* 1. HEADER AND TOP NAVIGATION BAR                               */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <header className="sticky top-0 z-50 bg-[#0A0E17]/95 backdrop-blur-xl border-b border-clinical-border/40 shadow-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            
            {/* Brand and System Name */}
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-[#00E5FF] shadow-inner">
                <Stethoscope className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="font-header font-bold text-base text-white tracking-wide">
                    Early Sepsis Risk Prediction & CDSS
                  </span>
                  <span className="hidden sm:inline-block text-[11px] font-mono px-2 py-0.5 rounded-full bg-cyan-950/80 text-cyan-300 border border-cyan-500/30 font-semibold">
                    Physician Suite
                  </span>
                </div>
                <div className="text-xs font-mono text-cyan-400/90 font-medium">
                  Doctor Dashboard
                </div>
              </div>
            </div>

            {/* Main Navigation: Dashboard | Patients | Alerts */}
            <nav className="hidden md:flex items-center space-x-1 bg-[#101622] p-1 rounded-xl border border-clinical-border/50">
              <button
                onClick={() => setActiveTab('dashboard')}
                className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'dashboard'
                    ? 'bg-gradient-to-r from-cyan-600 to-cyan-500 text-white shadow-md shadow-cyan-900/30'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <Activity className="w-4 h-4" />
                <span>Dashboard</span>
              </button>

              <button
                onClick={() => setActiveTab('patients')}
                className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'patients' || activeTab === 'patient-detail'
                    ? 'bg-gradient-to-r from-cyan-600 to-cyan-500 text-white shadow-md shadow-cyan-900/30'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>My Patients</span>
              </button>

              <button
                onClick={() => setActiveTab('alerts')}
                className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all relative cursor-pointer ${
                  activeTab === 'alerts'
                    ? 'bg-gradient-to-r from-cyan-600 to-cyan-500 text-white shadow-md shadow-cyan-900/30'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span>Alerts</span>
                {unreadAlerts.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-red-500 text-white font-bold animate-pulse">
                    {unreadAlerts.length}
                  </span>
                )}
              </button>
            </nav>

            {/* Doctor Profile, Notifications & Logout */}
            <div className="flex items-center space-x-3">
              {/* Notification Bell Dropdown */}
              <div className="relative">
                <button
                  onClick={() => setShowNotificationDropdown(!showNotificationDropdown)}
                  className="p-2 rounded-xl bg-slate-900/80 border border-slate-700/60 text-slate-300 hover:text-white hover:border-cyan-500/50 transition-colors relative cursor-pointer"
                  aria-label="Clinical Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadAlerts.length > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-[10px] font-mono font-bold text-white flex items-center justify-center animate-pulse">
                      {unreadAlerts.length}
                    </span>
                  )}
                </button>

                {/* Notifications Menu */}
                {showNotificationDropdown && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-[#0D121D] border border-clinical-border shadow-2xl p-4 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                    <div className="flex items-center justify-between pb-3 border-b border-clinical-border/40">
                      <div className="flex items-center space-x-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400" />
                        <span className="text-xs font-bold font-header text-white">Active Clinical Alerts</span>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 border border-red-500/30">
                        {unreadAlerts.length} Unresolved
                      </span>
                    </div>

                    <div className="mt-3 space-y-2 max-h-72 overflow-y-auto pr-1">
                      {unreadAlerts.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-400">
                          <CheckCircle2 className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                          All clinical alerts acknowledged.
                        </div>
                      ) : (
                        unreadAlerts.map(alert => (
                          <div
                            key={alert.id}
                            className="p-3 rounded-xl bg-[#141A26] border border-slate-800 hover:border-slate-700 text-xs space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-white">
                                {alert.patient_name} <span className="text-cyan-400">({alert.room || 'ICU'})</span>
                              </span>
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono ${
                                alert.risk_level === 'Critical' ? 'bg-red-500/20 text-red-400 border border-red-500/30' :
                                alert.risk_level === 'High' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                                'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30'
                              }`}>
                                {alert.risk_level}
                              </span>
                            </div>
                            <p className="text-slate-300 text-[11px] leading-relaxed">
                              {alert.message}
                            </p>
                            <div className="flex items-center justify-between pt-1 text-[10px]">
                              <button
                                onClick={() => {
                                  setShowNotificationDropdown(false);
                                  handleSelectPatient(alert.patient_id, 'alerts');
                                }}
                                className="text-[#00E5FF] hover:underline font-semibold cursor-pointer"
                              >
                                View Patient →
                              </button>
                              <button
                                onClick={() => handleAcknowledgeAlert(alert.id)}
                                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer font-medium"
                              >
                                Acknowledge
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Doctor Profile Badge */}
              <div className="hidden sm:flex items-center space-x-2.5 pl-2 border-l border-clinical-border/40">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-600 to-cyan-400 flex items-center justify-center text-slate-950 font-bold text-xs shadow-inner">
                  {currentUser.name ? currentUser.name.split(' ').map(n => n[0]).join('').slice(0, 2) : 'DR'}
                </div>
                <div className="text-left">
                  <div className="text-xs font-bold text-white leading-tight">
                    {currentUser.name || 'Clinician'}
                  </div>
                  <div className="text-[10px] font-mono text-cyan-400/80">
                    Attending Intensivist
                  </div>
                </div>
              </div>

              {/* Logout Button */}
              <button
                onClick={onLogout}
                className="p-2 rounded-xl bg-slate-900/80 border border-slate-700/60 text-slate-400 hover:text-red-400 hover:border-red-500/40 transition-colors cursor-pointer"
                title="Logout from physician session"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Navigation Tabs */}
        <div className="md:hidden flex border-t border-clinical-border/40 bg-[#0D121D] px-4 py-2 justify-around text-xs">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
              activeTab === 'dashboard' ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-400'
            }`}
          >
            Dashboard
          </button>
          <button
            onClick={() => setActiveTab('patients')}
            className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
              activeTab === 'patients' || activeTab === 'patient-detail' ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-400'
            }`}
          >
            My Patients
          </button>
          <button
            onClick={() => setActiveTab('alerts')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center space-x-1 cursor-pointer ${
              activeTab === 'alerts' ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-400'
            }`}
          >
            <span>Alerts</span>
            {unreadAlerts.length > 0 && (
              <span className="w-4 h-4 rounded-full bg-red-500 text-[9px] text-white flex items-center justify-center font-bold">
                {unreadAlerts.length}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* MAIN CONTENT AREA                                              */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* ───────────────────────────────────────────────────────────── */}
        {/* VIEW: DASHBOARD (Overview + Patients Requiring Attention)      */}
        {/* ───────────────────────────────────────────────────────────── */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">

            {/* 2. DASHBOARD OVERVIEW SUMMARY CARDS */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              
              {/* Total Patients */}
              <div className="p-4 rounded-2xl bg-[#0D121D] border border-clinical-border/50 shadow-md relative overflow-hidden group">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-medium text-slate-400">Total Patients</span>
                  <div className="p-2 rounded-xl bg-slate-800 text-slate-300">
                    <Users className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline space-x-2">
                  <span className="text-3xl font-bold font-header text-white">{totalPatientsCount}</span>
                  <span className="text-xs text-slate-400">assigned in ward</span>
                </div>
                <div className="mt-2 text-[11px] text-slate-400 flex items-center">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 inline-block mr-1.5" />
                  Continuous ML sepsis surveillance
                </div>
              </div>

              {/* High/Critical Risk */}
              <div className="p-4 rounded-2xl bg-[#0D121D] border border-red-500/30 shadow-md relative overflow-hidden group">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-medium text-red-400">High / Critical Risk</span>
                  <div className="p-2 rounded-xl bg-red-500/20 text-red-400 border border-red-500/30">
                    <ShieldAlert className="w-4 h-4 animate-pulse" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline space-x-2">
                  <span className="text-3xl font-bold font-header text-red-400">{highOrCriticalCount}</span>
                  <span className="text-xs text-slate-400">require immediate review</span>
                </div>
                <div className="mt-2 text-[11px] text-red-400/90 font-medium">
                  {Math.round((highOrCriticalCount / Math.max(1, totalPatientsCount)) * 100)}% of cohort in critical tiers
                </div>
              </div>

              {/* Deteriorating */}
              <div className="p-4 rounded-2xl bg-[#0D121D] border border-amber-500/30 shadow-md relative overflow-hidden group">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-medium text-amber-400">Deteriorating</span>
                  <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline space-x-2">
                  <span className="text-3xl font-bold font-header text-amber-400">{deterioratingCount}</span>
                  <span className="text-xs text-slate-400">worsening condition</span>
                </div>
                <div className="mt-2 text-[11px] text-amber-400/90 font-medium">
                  Negative trend in vitals/lactate
                </div>
              </div>

              {/* Active Alerts */}
              <div className="p-4 rounded-2xl bg-[#0D121D] border border-clinical-border/50 shadow-md relative overflow-hidden group">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-medium text-slate-400">Active Alerts</span>
                  <div className="p-2 rounded-xl bg-purple-500/20 text-purple-400 border border-purple-500/30">
                    <Bell className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline space-x-2">
                  <span className="text-3xl font-bold font-header text-white">{activeAlertsCount}</span>
                  <span className="text-xs text-slate-400">unresolved alarms</span>
                </div>
                <div className="mt-2 text-[11px] text-slate-400">
                  {criticalAlertsCount} critical tier escalations
                </div>
              </div>

              {/* Patients Awaiting Clinical Review */}
              <div className="p-4 rounded-2xl bg-[#0D121D] border border-clinical-border/50 shadow-md relative overflow-hidden group">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-medium text-slate-400">Awaiting Clinical Review</span>
                  <div className="p-2 rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                    <Stethoscope className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline space-x-2">
                  <span className="text-3xl font-bold font-header text-white">{patientsAwaitingReviewCount}</span>
                  <span className="text-xs text-slate-400">patients with active alerts</span>
                </div>
                <div className="mt-2 text-[11px] text-slate-400">
                  Based on unacknowledged patient alerts
                </div>
              </div>

            </section>

            {/* 3. PATIENTS REQUIRING ATTENTION & SEARCH/FILTER */}
            <section className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold font-header text-white flex items-center space-x-2">
                    <span>Patients Requiring Attention</span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-red-500/20 text-red-400 border border-red-500/30 font-semibold">
                      Urgency Ordered
                    </span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Prioritized Critical → High → Moderate → Low with rapidly worsening risk flagged
                  </p>
                </div>

                {/* Search & Filter Bar */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* Search Input */}
                  <div className="relative min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search ID, name, room..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#0D121D] border border-clinical-border/60 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  {/* Risk Level Filter */}
                  <select
                    value={riskFilter}
                    onChange={(e) => setRiskFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-[#0D121D] border border-clinical-border/60 text-xs text-slate-300 focus:outline-none focus:border-cyan-400 cursor-pointer"
                  >
                    <option value="All">All Risk Tiers</option>
                    <option value="Critical">Critical Only</option>
                    <option value="High">High Risk</option>
                    <option value="Moderate">Moderate Risk</option>
                    <option value="Low">Low Risk</option>
                  </select>

                  {/* Trend Filter */}
                  <select
                    value={trendFilter}
                    onChange={(e) => setTrendFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-[#0D121D] border border-clinical-border/60 text-xs text-slate-300 focus:outline-none focus:border-cyan-400 cursor-pointer"
                  >
                    <option value="All">All Trends</option>
                    <option value="Deteriorating">Deteriorating</option>
                    <option value="Stable">Stable</option>
                    <option value="Improving">Improving</option>
                  </select>
                </div>
              </div>

              {/* Patients Requiring Attention Table */}
              <div className="rounded-2xl bg-[#0D121D] border border-clinical-border/60 shadow-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#111726] border-b border-clinical-border/40 text-slate-400 font-mono font-medium">
                      <tr>
                        <th className="py-3 px-4">Patient</th>
                        <th className="py-3 px-4">Room / Bed</th>
                        <th className="py-3 px-4">Predicted Sepsis Risk</th>
                        <th className="py-3 px-4">Risk Level</th>
                        <th className="py-3 px-4">Trend</th>
                        <th className="py-3 px-4">Last Updated</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-clinical-border/30">
                      {filteredPatients.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400">
                            No patients matching the specified filters.
                          </td>
                        </tr>
                      ) : (
                        filteredPatients.map(patient => {
                          const isCritical = patient.current_risk_tier === 'Critical';
                          const isHigh = patient.current_risk_tier === 'High';
                          const isDeteriorating = patient.condition_trend === 'Deteriorating';
                          return (
                            <tr
                              key={patient.id}
                              className={`hover:bg-slate-800/40 transition-colors ${
                                isCritical ? 'bg-red-950/10' : ''
                              }`}
                            >
                              {/* Patient ID & Name */}
                              <td className="py-3.5 px-4">
                                <div className="flex items-center space-x-2.5">
                                  <div className={`w-2 h-2 rounded-full ${
                                    isCritical ? 'bg-red-500 animate-pulse' :
                                    isHigh ? 'bg-amber-500' :
                                    patient.current_risk_tier === 'Moderate' ? 'bg-yellow-500' :
                                    patient.current_risk_tier === 'Low' ? 'bg-emerald-500' : 'bg-slate-500'
                                  }`} />
                                  <div>
                                    <div className="font-bold text-white flex items-center space-x-1.5">
                                      <span>{patient.name}</span>
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-400">
                                      {patient.patient_code} • {patient.age}y {patient.gender[0]}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* Room/Bed */}
                              <td className="py-3.5 px-4 font-mono font-medium text-slate-300">
                                <span className="px-2 py-0.5 rounded-lg bg-slate-800/80 border border-slate-700/60">
                                  {patient.bed_number}
                                </span>
                              </td>

                              {/* Predicted Sepsis Risk */}
                              <td className="py-3.5 px-4">
                                <div className="flex items-center space-x-2">
                                  <span className={`text-base font-bold font-mono ${
                                    isCritical ? 'text-red-400' :
                                    isHigh ? 'text-amber-400' :
                                    patient.current_risk_tier === 'Moderate' ? 'text-yellow-400' :
                                    patient.current_risk_tier === 'Low' ? 'text-emerald-400' : 'text-slate-400'
                                  }`}>
                                    {patient.current_risk_score != null ? `${Math.round(patient.current_risk_score)}%` : 'Not scored'}
                                  </span>
                                  <div className="w-16 bg-slate-800 h-1.5 rounded-full overflow-hidden hidden sm:block">
                                    <div
                                      className={`h-full rounded-full ${
                                        isCritical ? 'bg-red-500' :
                                        isHigh ? 'bg-amber-500' :
                                        patient.current_risk_tier === 'Moderate' ? 'bg-yellow-500' :
                                        patient.current_risk_tier === 'Low' ? 'bg-emerald-500' : 'bg-slate-500'
                                      }`}
                                      style={{ width: `${patient.current_risk_score == null ? 0 : Math.min(100, patient.current_risk_score)}%` }}
                                    />
                                  </div>
                                </div>
                              </td>

                              {/* Risk Level Badge */}
                              <td className="py-3.5 px-4">
                                <span className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold uppercase tracking-wider ${
                                  isCritical ? 'bg-red-500/20 text-red-400 border border-red-500/40' :
                                  isHigh ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40' :
                                  patient.current_risk_tier === 'Moderate' ? 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/40' :
                                  'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                                }`}>
                                  {patient.current_risk_tier || 'Unscored'}
                                </span>
                              </td>

                              {/* Trend */}
                              <td className="py-3.5 px-4">
                                <div className="flex items-center space-x-1.5">
                                  {isDeteriorating ? (
                                    <>
                                      <TrendingUp className="w-3.5 h-3.5 text-red-400" />
                                      <span className="font-semibold text-red-400">Deteriorating</span>
                                    </>
                                  ) : patient.condition_trend === 'Improving' ? (
                                    <>
                                      <TrendingDown className="w-3.5 h-3.5 text-emerald-400" />
                                      <span className="font-semibold text-emerald-400">Improving</span>
                                    </>
                                  ) : (
                                    <>
                                      <Minus className="w-3.5 h-3.5 text-slate-400" />
                                      <span className="text-slate-400">Stable</span>
                                    </>
                                  )}
                                </div>
                              </td>

                              {/* Last Updated */}
                              <td className="py-3.5 px-4 font-mono text-slate-400">
                                {patient.last_updated || '2 min ago'}
                              </td>

                              {/* Action: View Patient */}
                              <td className="py-3.5 px-4 text-right">
                                <button
                                  onClick={() => handleSelectPatient(patient.id, 'dashboard')}
                                  className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-[#00E5FF] font-semibold text-xs transition-all flex items-center space-x-1 ml-auto cursor-pointer"
                                >
                                  <span>View Patient</span>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* QUICK ACTIVE ALERTS REVIEW SECTION */}
            {unreadAlerts.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold font-header text-white flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <span>Active Clinical Escalations</span>
                  </h3>
                  <button
                    onClick={() => setActiveTab('alerts')}
                    className="text-xs text-[#00E5FF] hover:underline font-semibold cursor-pointer"
                  >
                    View all {unreadAlerts.length} alerts →
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {unreadAlerts.slice(0, 2).map(alert => (
                    <div
                      key={alert.id}
                      className="p-4 rounded-2xl bg-[#0D121D] border border-red-500/30 shadow-lg space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-red-500/20 text-red-400 border border-red-500/30">
                            {alert.risk_level.toUpperCase()}
                          </span>
                          <span className="font-bold text-white">
                            Patient {alert.patient_code} — {alert.room}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400">
                          Status: <strong className="text-red-400">Deteriorating</strong>
                        </span>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed">
                        {alert.message}
                      </p>

                      <div className="flex items-center justify-between pt-1">
                        <button
                          onClick={() => handleSelectPatient(alert.patient_id, 'dashboard')}
                          className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-[#00E5FF] font-semibold text-xs cursor-pointer"
                        >
                          View Patient
                        </button>
                        <button
                          onClick={() => handleAcknowledgeAlert(alert.id)}
                          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          Acknowledge
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

          </div>
        )}

        {/* ───────────────────────────────────────────────────────────── */}
        {/* VIEW: PATIENTS DIRECTORY                                       */}
        {/* ───────────────────────────────────────────────────────────── */}
        {activeTab === 'patients' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold font-header text-white">
                  Patient Clinical Directory
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Full patient roster monitored under physician care with automated sepsis risk scoring
                </p>
              </div>

              {/* Search & Filter Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPatientFormError('');
                    setShowAddPatient(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-clinical-teal to-cyan-400 px-3 py-2 text-xs font-bold text-slate-950"
                >
                  <Plus className="h-4 w-4" />
                  Add patient
                </button>
                <div className="relative min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search ID, name, bed..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#0D121D] border border-clinical-border/60 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <select
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#0D121D] border border-clinical-border/60 text-xs text-slate-300 focus:outline-none focus:border-cyan-400 cursor-pointer"
                >
                  <option value="All">All Risk Tiers</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Low">Low</option>
                </select>

                <select
                  value={trendFilter}
                  onChange={(e) => setTrendFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#0D121D] border border-clinical-border/60 text-xs text-slate-300 focus:outline-none focus:border-cyan-400 cursor-pointer"
                >
                  <option value="All">All Trends</option>
                  <option value="Deteriorating">Deteriorating</option>
                  <option value="Stable">Stable</option>
                  <option value="Improving">Improving</option>
                </select>
              </div>
            </div>

            {/* Patient Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredPatients.map(patient => {
                const isCritical = patient.current_risk_tier === 'Critical';
                const isHigh = patient.current_risk_tier === 'High';

                return (
                  <div
                    key={patient.id}
                    onClick={() => handleSelectPatient(patient.id, 'patients')}
                    className={`p-5 rounded-2xl bg-[#0D121D] border transition-all cursor-pointer hover:border-cyan-400/50 hover:shadow-xl ${
                      isCritical ? 'border-red-500/40 bg-red-950/10' :
                      isHigh ? 'border-amber-500/30' : 'border-clinical-border/50'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-white text-base">{patient.name}</span>
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {patient.patient_code}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          {patient.age} years old • {patient.gender} • {patient.department}
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-cyan-300">
                        {patient.bed_number}
                      </span>
                    </div>

                    <div className="mt-4 pt-4 border-t border-clinical-border/30 flex items-center justify-between">
                      <div>
                        <div className="text-[10px] font-mono text-slate-400 uppercase">Predicted Sepsis Risk</div>
                        <div className="flex items-baseline space-x-2 mt-0.5">
                          <span className={`text-2xl font-bold font-mono ${
                            isCritical ? 'text-red-400' :
                            isHigh ? 'text-amber-400' :
                            patient.current_risk_tier === 'Moderate' ? 'text-yellow-400' :
                            patient.current_risk_tier === 'Low' ? 'text-emerald-400' : 'text-slate-400'
                          }`}>
                            {patient.current_risk_score != null ? `${Math.round(patient.current_risk_score)}%` : 'Not scored'}
                          </span>
                          <span className={`text-xs font-mono font-bold uppercase ${
                            isCritical ? 'text-red-400' :
                            isHigh ? 'text-amber-400' :
                            patient.current_risk_tier === 'Moderate' ? 'text-yellow-400' :
                            patient.current_risk_tier === 'Low' ? 'text-emerald-400' : 'text-slate-400'
                          }`}>
                            {patient.current_risk_tier || 'Unscored'}
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-[10px] font-mono text-slate-400 uppercase">Condition Trend</div>
                        <div className="mt-0.5 flex items-center justify-end space-x-1 font-semibold text-xs">
                          {patient.condition_trend === 'Deteriorating' ? (
                            <span className="text-red-400 flex items-center">
                              <TrendingUp className="w-3.5 h-3.5 mr-1" />
                              Deteriorating
                            </span>
                          ) : patient.condition_trend === 'Improving' ? (
                            <span className="text-emerald-400 flex items-center">
                              <TrendingDown className="w-3.5 h-3.5 mr-1" />
                              Improving
                            </span>
                          ) : (
                            <span className="text-slate-400">Stable</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/60">
                      <span>Updated: {patient.last_updated || 'Just now'}</span>
                      <span className="text-[#00E5FF] font-semibold flex items-center">
                        Open Clinical Review <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            {filteredPatients.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  setPatientFormError('');
                  setShowAddPatient(true);
                }}
                className="w-full rounded-xl border border-dashed border-clinical-border/50 bg-[#0D121D] p-5 text-left text-xs text-slate-300 hover:border-cyan-400/60"
              >
                No patients found. <span className="font-semibold text-cyan-300">Add a patient</span> to continue.
              </button>
            )}
          </div>
        )}

        {/* ───────────────────────────────────────────────────────────── */}
        {/* VIEW: PATIENT DETAILS (In-Depth Clinical Review)              */}
        {/* ───────────────────────────────────────────────────────────── */}
        {(activeTab === 'symptom-analysis' || activeTab === 'clinical-reports' || activeTab === 'report-comparison') && (
          <section className="space-y-5">
            <header className="flex flex-col gap-3 rounded-2xl border border-clinical-border/40 bg-[#0D121D] p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-xl font-bold text-white">
                  {activeTab === 'symptom-analysis' ? 'Symptom Analysis' : activeTab === 'report-comparison' ? 'Compare Reports' : 'Clinical Report'}
                </h2>
                <p className="mt-1 text-xs text-clinical-muted">
                  Patient: {selectedPatient?.name || 'No patient selected'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {patients.length > 0 && (
                  <select
                    aria-label="Select patient for clinical review"
                    value={selectedPatient?.id || ''}
                    onChange={(event) => {
                      setSelectedPatientId(event.target.value);
                      propOnSelectPatient?.(event.target.value);
                    }}
                    className="rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-xs text-white"
                  >
                    {patients.map((patient) => (
                      <option key={patient.id} value={patient.id}>{patient.name} · {patient.patient_code}</option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('patients')}
                  className="rounded-lg border border-clinical-border/40 px-3 py-2 text-xs font-semibold text-white hover:border-clinical-teal/60"
                >
                  Back to patients
                </button>
              </div>
            </header>
            {selectedPatient ? (
              <MedicalReportPanel
                patientId={selectedPatient.id}
                canManageAccess
                patient={selectedPatient}
                liveRefresh
                section={activeTab === 'symptom-analysis' ? 'symptoms' : activeTab === 'report-comparison' ? 'comparison' : 'reports'}
              />
            ) : !patientsLoaded ? (
              <p role="status" className="rounded-xl border border-clinical-border/30 bg-clinical-surface p-4 text-xs text-clinical-muted">
                Loading patients so this report or symptom analysis can be securely linked to a patient…
              </p>
            ) : patients.length > 0 ? (
              <p role="alert" className="rounded-xl border border-red-500/30 bg-red-950/20 p-4 text-xs text-red-100">
                {patientLoadError || 'Patient records could not be selected.'} Return to the patient list and select a patient before continuing.
              </p>
            ) : (
              <div className="flex flex-col gap-3 rounded-xl border border-clinical-border/30 bg-clinical-surface p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-clinical-muted">
                  {patientLoadError || 'Add or select a patient before opening this section. Reports and symptom assessments must be linked to a patient record.'}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('patients')}
                  className="shrink-0 rounded-lg border border-clinical-teal/50 px-3 py-2 text-xs font-semibold text-clinical-teal hover:bg-clinical-teal/10"
                >
                  Open patient list
                </button>
              </div>
            )}
          </section>
        )}

        {activeTab === 'patient-detail' && selectedPatient && (
          <div className="space-y-6">

            {/* Back Button and Data Recency Banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-clinical-border/40">
              <button
                onClick={() => setActiveTab(previousTab)}
                className="flex items-center space-x-2 text-xs font-semibold text-cyan-400 hover:text-cyan-300 transition-colors w-fit cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Return to {previousTab === 'dashboard' ? 'Doctor Dashboard' : previousTab === 'patients' ? 'Patient List' : 'Alerts'}</span>
              </button>

              {/* 17. LATEST DATA INFORMATION (Data Recency Indicator) */}
              <div className="flex items-center space-x-3 text-xs">
                <span className="text-slate-400 font-mono">
                  Last Updated: <strong className="text-white">{lastRefreshedTime}</strong>
                </span>
                <span className={`px-2.5 py-0.5 rounded-full font-mono text-[11px] font-bold border ${recencyStatus.color}`}>
                  ● {recencyStatus.badge}
                </span>
              </div>
            </div>

            {/* 5. PATIENT INFORMATION HEADER */}
            <div className="p-5 rounded-2xl bg-[#0D121D] border border-clinical-border/60 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center space-x-3">
                  <h2 className="text-xl font-bold font-header text-white">
                    {selectedPatient.name}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-md font-mono text-xs font-bold bg-cyan-950 text-cyan-400 border border-cyan-500/40">
                    {selectedPatient.patient_code}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-md font-mono text-xs font-bold bg-slate-800 text-slate-300">
                    {selectedPatient.bed_number}
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span><strong>Age:</strong> {selectedPatient.age} years</span>
                  <span><strong>Gender:</strong> {selectedPatient.gender}</span>
                  <span><strong>Ward/Dept:</strong> {selectedPatient.department}</span>
                  <span><strong>Admission:</strong> {new Date(selectedPatient.admission_date).toLocaleString()}</span>
                </div>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('clinical-reports')}
                  className="px-3.5 py-2 rounded-xl border border-cyan-500/40 text-cyan-300 font-bold text-xs transition-colors hover:bg-cyan-500/10 flex items-center space-x-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Clinical Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('report-comparison')}
                  className="px-3.5 py-2 rounded-xl border border-cyan-500/40 text-cyan-300 font-bold text-xs transition-colors hover:bg-cyan-500/10 flex items-center space-x-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Compare Reports</span>
                </button>
                <button
                  onClick={() => setIsAddingNote(true)}
                  className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition-colors flex items-center space-x-1.5 shadow-md shadow-cyan-900/30 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Doctor Note</span>
                </button>
              </div>
            </div>

            <nav aria-label="Patient clinical review sections" className="flex gap-2 overflow-x-auto pb-1 text-xs">
              {[
                ['risk-analysis', 'Risk analysis'],
                ['abnormal-findings', 'Abnormal findings'],
                ['patient-medical-history', 'Medical history'],
                ['previous-visit-comparison', 'Trend comparison'],
                ['shap-explainability', 'SHAP'],
                ['clinical-decision-support', 'Decision support'],
                ['doctor-clinical-notes', 'Doctor notes'],
                ['patient-monitoring-history', 'Monitoring history'],
              ].map(([sectionId, label]) => (
                <a
                  key={sectionId}
                  href={`#${sectionId}`}
                  className="shrink-0 rounded-lg border border-clinical-border/50 bg-[#0D121D] px-3 py-2 font-semibold text-slate-300 transition-colors hover:border-cyan-500/40 hover:text-cyan-300"
                >
                  {label}
                </a>
              ))}
            </nav>

            <section id="patient-medical-history" className="scroll-mt-24 rounded-2xl border border-clinical-border/60 bg-[#0D121D] p-5 shadow-lg">
              <h3 className="text-sm font-bold font-header text-white">Patient Medical History</h3>
              <p className="mt-1 text-[11px] text-slate-400">
                Patient history as recorded in the existing medical-history record.
              </p>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                {selectedPatient.medical_history?.trim() || 'No medical history has been recorded for this patient.'}
              </p>
              <p className="mt-2 text-[11px] text-slate-500">
                Allergy details are not stored in a separate structured field in this record.
              </p>
            </section>

            {/* 5. CURRENT PREDICTED SEPSIS RISK HERO CARD (Most prominent on page) */}
            <div id="risk-analysis" className={`scroll-mt-24 p-6 rounded-2xl border shadow-2xl relative overflow-hidden ${
              currentRiskTier === 'Critical'
                ? 'bg-gradient-to-r from-[#1A0A10] via-[#160B14] to-[#0D121D] border-red-500/50 shadow-red-950/30'
                : currentRiskTier === 'High'
                ? 'bg-gradient-to-r from-[#1E1206] via-[#181108] to-[#0D121D] border-amber-500/50 shadow-amber-950/30'
                : 'bg-[#0D121D] border-clinical-border'
            }`}>
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                
                {/* Prominent Risk Figure */}
                <div className="space-y-2">
                  <div className="flex items-center space-x-2">
                    <ShieldAlert className={`w-5 h-5 ${currentRiskTier === 'Critical' ? 'text-red-400 animate-pulse' : 'text-amber-400'}`} />
                    <span className="text-xs font-mono font-bold uppercase tracking-widest text-slate-300">
                      Trained Model Output
                    </span>
                  </div>

                  <div className="flex items-baseline space-x-4">
                    <span className={`text-5xl sm:text-6xl font-black font-header tracking-tight ${
                      currentRiskTier === 'Critical' ? 'text-red-400' :
                      currentRiskTier === 'High' ? 'text-amber-400' :
                      currentRiskTier === 'Moderate' ? 'text-yellow-400' : 'text-emerald-400'
                    }`}>
                      {currentRiskScore != null ? `${Math.round(currentRiskScore)}%` : 'Not scored'}
                    </span>
                    <span className={`text-xl sm:text-2xl font-bold font-header uppercase tracking-wider ${
                      currentRiskTier === 'Critical' ? 'text-red-400' :
                      currentRiskTier === 'High' ? 'text-amber-400' :
                      currentRiskTier === 'Moderate' ? 'text-yellow-400' : 'text-emerald-400'
                    }`}>
                      {currentRiskTier ? `— ${currentRiskTier.toUpperCase()}` : '— NO MODEL OUTPUT'}
                    </span>
                  </div>

                  <div className="text-xs text-slate-400 flex items-center space-x-2">
                    <span>Uncalibrated model output for clinician review; not a diagnosis.</span>
                  </div>
                </div>

                {/* Trajectory & Risk Delta Indicators */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                  
                  {/* Trend */}
                  <div>
                    <div className="text-[10px] font-mono text-slate-400 uppercase">Trajectory Trend</div>
                    <div className="mt-1 flex items-center space-x-1.5 font-bold text-sm text-slate-300">
                      {riskDiff == null ? <Minus className="w-4 h-4" /> : riskDiff > 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                      <span>{riskDiff == null ? 'Unavailable' : riskDiff > 0 ? 'Increasing' : riskDiff < 0 ? 'Decreasing' : 'Unchanged'}</span>
                    </div>
                  </div>

                  {/* Previous Risk */}
                  <div>
                    <div className="text-[10px] font-mono text-slate-400 uppercase">Previous Risk</div>
                    <div className="mt-1 font-bold font-mono text-sm text-slate-200">
                      {previousRiskScore != null ? `${Math.round(previousRiskScore)}%` : 'Unavailable'}
                    </div>
                  </div>

                  {/* Change Delta */}
                  <div>
                    <div className="text-[10px] font-mono text-slate-400 uppercase">Net Change</div>
                    <div className="mt-1 font-bold font-mono text-sm text-red-400 flex items-center">
                      {riskDiff != null && <ArrowUpRight className="w-4 h-4 mr-0.5" />}
                      <span>{riskDiff == null ? 'Unavailable' : riskDiff > 0 ? `+${riskDiff}%` : `${riskDiff}%`}</span>
                    </div>
                  </div>

                </div>

              </div>

              {/* Safety notice disclaimer strictly conforming to prompt instructions */}
              <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center space-x-2 text-[11px] text-slate-400">
                <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>
                  <strong>Safety Notice:</strong> Labeled strictly as <em>Predicted Sepsis Risk</em>. This clinical decision-support tool provides predictive risk assessment to aid physician judgment and does not replace independent clinical evaluation or diagnosis.
                </span>
              </div>
            </div>

            {/* 6. CURRENT CLINICAL STATUS (VITALS) & 7. IMPORTANT LABORATORY RESULTS */}
            <div id="abnormal-findings" className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-2 gap-6">

              {/* 6. CURRENT CLINICAL STATUS (VITAL SIGNS) */}
              <div className="p-5 rounded-2xl bg-[#0D121D] border border-clinical-border/60 shadow-lg space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold font-header text-white flex items-center space-x-2">
                    <Activity className="w-4 h-4 text-[#00E5FF]" />
                    <span>Current Clinical Status (Vital Signs)</span>
                  </h3>
                  <span className="text-[10px] font-mono text-slate-400">Highlighting abnormal indicators</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  
                  {/* Heart Rate */}
                  <div className={`p-3 rounded-xl border ${
                    latestVitals.hr != null && latestVitals.hr > 100
                      ? 'bg-red-500/10 border-red-500/30'
                      : 'bg-slate-900/60 border-slate-800'
                  }`}>
                    <div className="text-[10px] font-mono text-slate-400">Heart Rate</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-white">{latestVitals.hr ?? '—'}</span>
                      <span className="text-xs text-slate-400">bpm</span>
                      <span className="text-red-400 font-bold text-sm ml-auto">↑</span>
                    </div>
                    <div className="text-[10px] text-red-400 font-medium mt-0.5">Tachycardia (&gt;100)</div>
                  </div>

                  {/* Blood Pressure */}
                  <div className={`p-3 rounded-xl border ${
                    latestVitals.sbp != null && latestVitals.sbp < 100
                      ? 'bg-amber-500/10 border-amber-500/30'
                      : 'bg-slate-900/60 border-slate-800'
                  }`}>
                    <div className="text-[10px] font-mono text-slate-400">Blood Pressure</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-white">{latestVitals.sbp ?? '—'}/{latestVitals.dbp ?? '—'}</span>
                      <span className="text-xs text-slate-400">mmHg</span>
                      <span className="text-amber-400 font-bold text-sm ml-auto">↓</span>
                    </div>
                    <div className="text-[10px] text-amber-400 font-medium mt-0.5">Hypotensive trend</div>
                  </div>

                  {/* MAP */}
                  <div className={`p-3 rounded-xl border ${
                    latestVitals.map != null && latestVitals.map < 70
                      ? 'bg-amber-500/10 border-amber-500/30'
                      : 'bg-slate-900/60 border-slate-800'
                  }`}>
                    <div className="text-[10px] font-mono text-slate-400">MAP</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-white">{latestVitals.map ?? '—'}</span>
                      <span className="text-xs text-slate-400">mmHg</span>
                      <span className="text-amber-400 font-bold text-sm ml-auto">↓</span>
                    </div>
                    <div className="text-[10px] text-amber-400 font-medium mt-0.5">Perfusion threshold &lt; 70</div>
                  </div>

                  {/* Respiratory Rate */}
                  <div className={`p-3 rounded-xl border ${
                    latestVitals.resp_rate != null && latestVitals.resp_rate > 22
                      ? 'bg-red-500/10 border-red-500/30'
                      : 'bg-slate-900/60 border-slate-800'
                  }`}>
                    <div className="text-[10px] font-mono text-slate-400">Respiratory Rate</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-white">{latestVitals.resp_rate ?? '—'}</span>
                      <span className="text-xs text-slate-400">/min</span>
                      <span className="text-red-400 font-bold text-sm ml-auto">↑</span>
                    </div>
                    <div className="text-[10px] text-red-400 font-medium mt-0.5">Tachypnea (&gt;22)</div>
                  </div>

                  {/* Temperature */}
                  <div className={`p-3 rounded-xl border ${
                    latestVitals.temp != null && latestVitals.temp > 38.0
                      ? 'bg-amber-500/10 border-amber-500/30'
                      : 'bg-slate-900/60 border-slate-800'
                  }`}>
                    <div className="text-[10px] font-mono text-slate-400">Temperature</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-white">{latestVitals.temp != null ? `${latestVitals.temp}°C` : '—'}</span>
                      <span className="text-amber-400 font-bold text-sm ml-auto">↑</span>
                    </div>
                    <div className="text-[10px] text-amber-400 font-medium mt-0.5">Febrile (&gt;38.0°C)</div>
                  </div>

                  {/* SpO2 */}
                  <div className={`p-3 rounded-xl border ${
                    latestVitals.spo2 != null && latestVitals.spo2 < 95
                      ? 'bg-red-500/10 border-red-500/30'
                      : 'bg-slate-900/60 border-slate-800'
                  }`}>
                    <div className="text-[10px] font-mono text-slate-400">SpO₂</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-white">{latestVitals.spo2 != null ? `${latestVitals.spo2}%` : '—'}</span>
                      <span className="text-red-400 font-bold text-sm ml-auto">↓</span>
                    </div>
                    <div className="text-[10px] text-red-400 font-medium mt-0.5">Hypoxemic desaturation</div>
                  </div>

                </div>
              </div>

              {/* 7. IMPORTANT LABORATORY RESULTS (Model-required only) */}
              <div className="p-5 rounded-2xl bg-[#0D121D] border border-clinical-border/60 shadow-lg space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold font-header text-white flex items-center space-x-2">
                    <Droplets className="w-4 h-4 text-purple-400" />
                    <span>Important Laboratory Results</span>
                  </h3>
                  <span className="text-[10px] font-mono text-slate-400">Model-relevant biomarkers</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  
                  {/* Lactate */}
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30">
                    <div className="text-[10px] font-mono text-slate-400">Serum Lactate</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-red-400">{latestVitals.lactate ?? '—'}</span>
                      <span className="text-xs text-slate-400">mmol/L</span>
                      <span className="text-red-400 font-bold text-sm ml-auto">↑</span>
                    </div>
                    <div className="text-[10px] text-red-400 font-medium mt-0.5">Critical (&gt;2.0 mmol/L)</div>
                  </div>

                  {/* WBC */}
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30">
                    <div className="text-[10px] font-mono text-slate-400">WBC Count</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-red-400">{latestVitals.wbc ?? '—'}</span>
                      <span className="text-xs text-slate-400">×10⁹/L</span>
                      <span className="text-red-400 font-bold text-sm ml-auto">↑</span>
                    </div>
                    <div className="text-[10px] text-red-400 font-medium mt-0.5">Leukocytosis (&gt;12.0)</div>
                  </div>

                  {/* Creatinine */}
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
                    <div className="text-[10px] font-mono text-slate-400">Creatinine</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-amber-400">{latestVitals.creatinine ?? '—'}</span>
                      <span className="text-xs text-slate-400">mg/dL</span>
                      <span className="text-amber-400 font-bold text-sm ml-auto">↑</span>
                    </div>
                    <div className="text-[10px] text-amber-400 font-medium mt-0.5">Acute elevation (&gt;1.2)</div>
                  </div>

                  {/* Platelets */}
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
                    <div className="text-[10px] font-mono text-slate-400">Platelets</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-amber-400">{latestVitals.platelets ?? '—'}</span>
                      <span className="text-xs text-slate-400">×10⁹/L</span>
                      <span className="text-amber-400 font-bold text-sm ml-auto">↓</span>
                    </div>
                    <div className="text-[10px] text-amber-400 font-medium mt-0.5">Thrombocytopenia (&lt;150)</div>
                  </div>

                  {/* Bilirubin */}
                  <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400">Bilirubin</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-white">{latestVitals.bilirubin ?? '—'}</span>
                      <span className="text-xs text-slate-400">mg/dL</span>
                      <span className="text-slate-400 font-bold text-sm ml-auto">↑</span>
                    </div>
                    <div className="text-[10px] text-slate-400 font-medium mt-0.5">Mild elevation (&gt;1.0)</div>
                  </div>

                  {/* Urine Output */}
                  <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400">Urine Output</div>
                    <div className="mt-1 flex items-baseline space-x-1.5">
                      <span className="text-lg font-bold font-mono text-white">35</span>
                      <span className="text-xs text-slate-400">mL/hr</span>
                    </div>
                    <div className="text-[10px] text-slate-400 font-medium mt-0.5">Oliguria watch (&lt;40)</div>
                  </div>

                </div>
              </div>

            </div>

            {/* 8. PATIENT DETERIORATION & 9. SEPSIS RISK TREND GRAPH */}
            <div id="previous-visit-comparison" className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-2 gap-6">

              {/* 8. PATIENT DETERIORATION (Clinical Deterioration Monitor) */}
              <div className="p-5 rounded-2xl bg-[#0D121D] border border-clinical-border/60 shadow-lg space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold font-header text-white flex items-center space-x-2">
                    <TrendingUp className="w-4 h-4 text-red-400" />
                    <span>Clinical Deterioration Monitor</span>
                  </h3>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold ${
                    deterioration.status === 'Deteriorating'
                      ? 'bg-red-500/20 text-red-400 border border-red-500/40 animate-pulse'
                      : deterioration.status === 'Improving'
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'bg-slate-800 text-slate-300'
                  }`}>
                    Status: {deterioration.status}
                  </span>
                </div>

                {/* Deterioration Comparisons Table */}
                <div className="rounded-xl border border-slate-800 overflow-hidden text-xs">
                  <table className="w-full">
                    <thead className="bg-[#111726] border-b border-slate-800 text-slate-400 font-mono">
                      <tr>
                        <th className="py-2.5 px-3">Parameter</th>
                        <th className="py-2.5 px-3">Previous</th>
                        <th className="py-2.5 px-3">Current</th>
                        <th className="py-2.5 px-3 text-right">Trajectory</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono">
                      {deterioration.comparisons.length > 0 ? (
                        deterioration.comparisons.map(c => (
                          <tr key={c.parameter} className={c.isAbnormal ? 'bg-red-950/15' : ''}>
                            <td className="py-2 px-3 font-sans font-medium text-slate-200">
                              {c.parameter}
                            </td>
                            <td className="py-2 px-3 text-slate-400">{c.previous}</td>
                            <td className={`py-2 px-3 font-bold ${c.isAbnormal ? 'text-red-400' : 'text-slate-200'}`}>
                              {c.current}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <span className={`inline-flex items-center space-x-1 font-bold ${
                                c.direction === 'up' && c.isAbnormal ? 'text-red-400' :
                                c.direction === 'down' && c.isAbnormal ? 'text-red-400' : 'text-slate-400'
                              }`}>
                                <span>{c.change}</span>
                                {c.direction === 'up' ? <ArrowUpRight className="w-3.5 h-3.5" /> :
                                 c.direction === 'down' ? <ArrowDownRight className="w-3.5 h-3.5" /> : null}
                              </span>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-slate-400">
                            No comparable prior measurements are available.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Overall status notice */}
                <div className={`p-3 rounded-xl border text-xs flex items-center space-x-2.5 ${
                  deterioration.status === 'Deteriorating'
                    ? 'bg-red-500/10 border-red-500/30 text-red-300'
                    : 'bg-slate-800/40 border-slate-700/60 text-slate-300'
                }`}>
                  <AlertOctagon className="w-4 h-4 text-red-400 shrink-0" />
                  <span>
                    <strong>Clinical context required:</strong> This display compares entered observations and does not diagnose or recommend treatment.
                  </span>
                </div>
              </div>

              {/* 9. SEPSIS RISK TREND GRAPH */}
              <div className="p-5 rounded-2xl bg-[#0D121D] border border-clinical-border/60 shadow-lg space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold font-header text-white flex items-center space-x-2">
                    <Activity className="w-4 h-4 text-[#00E5FF]" />
                    <span>Sepsis Risk Trend</span>
                  </h3>
                  <span className="text-[11px] font-mono text-red-400 font-bold flex items-center">
                    <TrendingUp className="w-3.5 h-3.5 mr-1" />
                    {riskDiff == null ? 'No prior prediction to compare' : riskDiff > 0 ? 'Higher than prior' : riskDiff < 0 ? 'Lower than prior' : 'No change'}
                  </span>
                </div>

                <div className="space-y-2">
                  {[...patientHistory].reverse().slice(0, 5).map((entry) => (
                    <div key={entry.prediction_id} className="flex justify-between rounded-lg bg-[#0B0F19] border border-slate-800 px-3 py-2 text-xs">
                      <span className="text-slate-400">{new Date(entry.timestamp).toLocaleString()}</span>
                      <span className="font-mono text-slate-200">{entry.risk_tier} · {entry.risk_score.toFixed(1)}%</span>
                    </div>
                  ))}
                  {patientHistory.length === 0 && (
                    <p className="rounded-lg bg-[#0B0F19] border border-slate-800 px-3 py-5 text-center text-xs text-slate-400">
                      No prediction history is available for this patient.
                    </p>
                  )}
                </div>
              </div>

            </div>

            {/* 10. MAIN RISK FACTORS (SHAP) & 11. RISK CHANGE EXPLANATION */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

              <section id="shap-explainability" className="scroll-mt-24">
                {latestEntry?.shap_top_factors?.length ? (
                  <ShapExplanation factors={latestEntry.shap_top_factors} />
                ) : (
                  <div className="p-5 rounded-2xl border border-clinical-border/60 bg-[#0D121D] text-sm text-slate-400">
                    Actual SHAP contributions are not available for the latest prediction.
                  </div>
                )}
              </section>

              {/* 11. RISK CHANGE EXPLANATION */}
              <div className="p-5 rounded-2xl bg-[#0D121D] border border-clinical-border/60 shadow-lg space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold font-header text-white flex items-center space-x-2">
                      <ArrowUpRight className="w-4 h-4 text-red-400" />
                      <span>Risk Change Explanation</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Comparison of the latest two model predictions
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-red-500/20 text-red-400 border border-red-500/40 text-xs font-mono font-bold">
                    {riskDiff == null ? 'Not available' : `${previousRiskScore!.toFixed(1)}% → ${currentRiskScore!.toFixed(1)}% (${riskDiff > 0 ? '+' : ''}${riskDiff.toFixed(1)}%)`}
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-gradient-to-r from-red-950/20 to-slate-900/60 border border-red-500/30 space-y-3">
                  <div className="text-xs font-bold text-white">Observed measurement differences:</div>
                  <ul className="space-y-2 text-xs text-slate-300">
                    {riskChangeDrivers.map((change, i) => (
                      <li key={i} className="flex items-center space-x-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" />
                        <span>{change}</span>
                      </li>
                    ))}
                    {riskChangeDrivers.length === 0 && (
                      <li>No comparable measurements are available.</li>
                    )}
                  </ul>
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Observational differences are not a diagnosis or an explanation of model causality. Interpret values in clinical context.
                </p>
              </div>

            </div>

            {/* 14. CLINICAL DECISION SUPPORT SUMMARY */}
            <div id="clinical-decision-support" className="scroll-mt-24 p-5 rounded-2xl bg-[#0D121D] border border-cyan-500/30 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <div className="p-1.5 rounded-lg bg-cyan-500/20 text-[#00E5FF] border border-cyan-400/30">
                    <Stethoscope className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold font-header text-white">
                      Clinical Decision Support Summary
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Synthesized clinical summary to assist physician evaluation (Non-prescriptive)
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-800 text-slate-300 border border-slate-700">
                  Decision support only
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 rounded-xl bg-[#090D16] border border-slate-800 text-xs">
                <div>
                  <div className="text-[10px] font-mono text-slate-400 uppercase">Current Risk</div>
                  <div className="mt-1 font-bold text-slate-200 text-base">
                    {currentRiskScore == null || !currentRiskTier ? 'No prediction' : `${currentRiskTier} (${currentRiskScore.toFixed(1)}%)`}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-mono text-slate-400 uppercase">Trajectory</div>
                  <div className="mt-1 font-bold text-slate-200 text-base">
                    {riskDiff == null ? 'Insufficient history' : riskDiff > 0 ? 'Higher than prior' : riskDiff < 0 ? 'Lower than prior' : 'No change'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-mono text-slate-400 uppercase">Risk Change</div>
                  <div className="mt-1 font-bold text-white text-base font-mono">
                    {riskDiff == null ? 'Insufficient history' : `${previousRiskScore!.toFixed(1)}% → ${currentRiskScore!.toFixed(1)}% (${riskDiff > 0 ? '+' : ''}${riskDiff.toFixed(1)}%)`}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-mono text-slate-400 uppercase">Clinical Focus</div>
                  <div className="mt-1 font-bold text-cyan-300 text-base">Review observed values</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-white">Latest measurement comparisons:</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                  {deterioration.comparisons.length > 0 ? deterioration.comparisons.map((comparison) => (
                    <div key={comparison.parameter} className="p-2 rounded-lg bg-slate-800/60 border border-slate-700 text-slate-300 font-medium">
                      {comparison.parameter}: {comparison.previous} → {comparison.current}
                    </div>
                  )) : (
                    <div className="p-2 rounded-lg bg-slate-800/60 border border-slate-700 text-slate-400 font-medium">
                      No comparable observations are available.
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                <em>Notice: This section summarizes the patient&apos;s situation to support clinical decision-making. It does not issue automatic prescriptions or replace professional medical assessment.</em>
              </div>
            </div>

            {/* 15. DOCTOR NOTES SECTION */}
            <div id="doctor-clinical-notes" className="scroll-mt-24 p-5 rounded-2xl bg-[#0D121D] border border-clinical-border/60 shadow-lg space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold font-header text-white flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-[#00E5FF]" />
                    <span>Doctor Notes</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Clinical observations, bedside impressions, and management plans entered by physicians
                  </p>
                </div>
                {!isAddingNote && (
                  <button
                    onClick={() => setIsAddingNote(true)}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-[#00E5FF] font-semibold text-xs transition-colors flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Note</span>
                  </button>
                )}
              </div>

              {/* Add Note Form */}
              {isAddingNote && (
                <div className="p-4 rounded-xl bg-[#111726] border border-cyan-500/40 space-y-3">
                  <div className="text-xs font-bold text-cyan-300">
                    New Clinical Entry — {currentUser.name || 'Clinician'}
                  </div>
                  <textarea
                    rows={3}
                    placeholder="Enter clinical observations, plans, or reassessment orders..."
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    className="w-full p-3 rounded-xl bg-[#090D16] border border-slate-700 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-400 leading-relaxed"
                  />
                  <div className="flex items-center justify-end space-x-2">
                    <button
                      onClick={() => {
                        setIsAddingNote(false);
                        setNewNoteText('');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSaveNote}
                      className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer shadow-md shadow-cyan-900/30"
                    >
                      Save Clinical Note
                    </button>
                  </div>
                </div>
              )}

              {/* Previous Doctor Notes List */}
              <div className="space-y-3">
                {patientNotes.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">
                    No physician notes recorded for this patient yet. Click &quot;Add Note&quot; to begin documentation.
                  </div>
                ) : (
                  patientNotes.map(note => (
                    <div
                      key={note.id}
                      className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-white">{note.doctor_name}</span>
                          <span className="text-[10px] font-mono text-slate-400">• {note.timestamp}</span>
                          {note.updated_at && (
                            <span className="text-[10px] font-mono text-cyan-400/80">(Edited {note.updated_at})</span>
                          )}
                        </div>

                        {editingNoteId !== note.id && (
                          <button
                            onClick={() => {
                              setEditingNoteId(note.id);
                              setEditingNoteText(note.note);
                            }}
                            className="text-slate-400 hover:text-cyan-300 p-1 cursor-pointer"
                            title="Edit Note"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {editingNoteId === note.id ? (
                        <div className="space-y-2 pt-1">
                          <textarea
                            rows={3}
                            value={editingNoteText}
                            onChange={(e) => setEditingNoteText(e.target.value)}
                            className="w-full p-2.5 rounded-lg bg-[#090D16] border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
                          />
                          <div className="flex items-center justify-end space-x-2">
                            <button
                              onClick={() => setEditingNoteId(null)}
                              className="px-2.5 py-1 text-xs text-slate-400 hover:text-white cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={() => handleUpdateNote(note.id)}
                              className="px-3 py-1 rounded bg-cyan-500 text-slate-950 font-bold text-xs cursor-pointer"
                            >
                              Update Note
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-slate-200 leading-relaxed font-sans">
                          &quot;{note.note}&quot;
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 16. PATIENT MONITORING HISTORY TIMELINE */}
            <div id="patient-monitoring-history" className="scroll-mt-24 p-5 rounded-2xl bg-[#0D121D] border border-clinical-border/60 shadow-lg space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold font-header text-white flex items-center space-x-2">
                    <Clock className="w-4 h-4 text-slate-400" />
                    <span>Patient Monitoring History</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Compact timeline of previous sepsis assessments and recorded physiological shifts
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {patientHistory.slice().reverse().map(entry => {
                  const isCrit = entry.risk_tier === 'Critical';
                  const isHi = entry.risk_tier === 'High';

                  return (
                    <div
                      key={entry.prediction_id}
                      className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center space-x-3">
                        <div className="font-mono font-bold text-cyan-300 min-w-[70px]">
                          {entry.timestamp}
                        </div>
                        <div className="flex items-center space-x-2">
                          <span className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                            isCrit ? 'bg-red-500/20 text-red-400 border border-red-500/30' :
                            isHi ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                            'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30'
                          }`}>
                            {entry.risk_tier}
                          </span>
                          <span className="font-mono font-bold text-white">
                            Risk: {Math.round(entry.risk_score)}%
                          </span>
                        </div>
                      </div>

                      <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-x-3">
                        {entry.vitals.hr && <span>HR: {entry.vitals.hr} bpm</span>}
                        {entry.vitals.resp_rate && <span>RR: {entry.vitals.resp_rate}/min</span>}
                        {entry.vitals.map && <span>MAP: {entry.vitals.map} mmHg</span>}
                        {entry.vitals.lactate && <span className="text-red-300 font-bold">Lactate: {entry.vitals.lactate}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

          </div>
        )}

        {/* ───────────────────────────────────────────────────────────── */}
        {/* VIEW: ALERTS & ACKNOWLEDGEMENT (Section 12 & 13)               */}
        {/* ───────────────────────────────────────────────────────────── */}
        {activeTab === 'alerts' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold font-header text-white flex items-center space-x-2">
                  <span>Clinical Alerts &amp; Escalation Log</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono bg-red-500/20 text-red-400 border border-red-500/30 font-semibold">
                    {unreadAlerts.length} Active
                  </span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  New nurse observations and report analyses, alongside model-generated escalations, for physician review
                </p>
              </div>

              {/* Alert Filters */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={alertSeverityFilter}
                  onChange={(e) => setAlertSeverityFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#0D121D] border border-clinical-border/60 text-xs text-slate-300 focus:outline-none focus:border-cyan-400 cursor-pointer"
                >
                  <option value="All">All Severity Levels</option>
                  <option value="Critical">Critical Only</option>
                  <option value="High">High Risk</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Low">Low</option>
                  <option value="Review">Review Needed</option>
                </select>

                <select
                  value={alertStatusFilter}
                  onChange={(e) => setAlertStatusFilter(e.target.value as any)}
                  className="px-3 py-2 rounded-xl bg-[#0D121D] border border-clinical-border/60 text-xs text-slate-300 focus:outline-none focus:border-cyan-400 cursor-pointer"
                >
                  <option value="all">All Alerts</option>
                  <option value="unacknowledged">Unacknowledged Only</option>
                  <option value="acknowledged">Acknowledged Only</option>
                </select>
              </div>
            </div>

            {/* Alerts List */}
            <div className="space-y-4">
              {filteredAlerts.length === 0 ? (
                <div className="p-12 rounded-2xl bg-[#0D121D] border border-clinical-border/40 text-center text-slate-400 space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                  <div className="text-sm font-bold text-white">No alerts match the selected criteria</div>
                  <div className="text-xs">All acute sepsis escalations have been evaluated and acknowledged.</div>
                </div>
              ) : (
                filteredAlerts.map(alert => {
                  const isCritical = alert.risk_level === 'Critical';

                  return (
                    <div
                      key={alert.id}
                      className={`p-5 rounded-2xl bg-[#0D121D] border transition-all ${
                        alert.acknowledged
                          ? 'border-slate-800 opacity-75'
                          : isCritical
                          ? 'border-red-500/50 shadow-lg shadow-red-950/20'
                          : 'border-amber-500/40 shadow-lg shadow-amber-950/20'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800/60">
                        <div className="flex items-center space-x-2.5">
                          <span className={`px-2.5 py-1 rounded-md text-xs font-mono font-bold uppercase ${
                            isCritical ? 'bg-red-500/20 text-red-400 border border-red-500/40' :
                            alert.risk_level === 'High' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40' :
                            alert.risk_level === 'Low' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' :
                            alert.risk_level === 'Review' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' :
                            'bg-yellow-500/20 text-yellow-400 border border-yellow-500/40'
                          }`}>
                            {alert.risk_level}
                          </span>
                          <span className="font-bold text-white text-sm">
                            {alert.patient_name} ({alert.patient_code}) — {alert.room || 'ICU'}
                          </span>
                        </div>

                        <div className="flex items-center space-x-2 text-xs">
                          <span className="text-slate-400 font-mono">
                            Status: <strong className={alert.acknowledged ? 'text-emerald-400' : 'text-red-400'}>
                              {alert.acknowledged ? 'Acknowledged' : 'Awaiting Review'}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <div className="py-3 text-xs text-slate-200 leading-relaxed">
                        {alert.message}
                      </div>

                      {alert.reasons && alert.reasons.length > 0 && (
                        <div className="mb-3 p-3 rounded-xl bg-[#090D16] border border-slate-800/80 text-xs">
                          <div className="text-[10px] font-mono text-slate-400 uppercase mb-1.5">Contributing Signals:</div>
                          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-slate-300">
                            {alert.reasons.map((r, idx) => (
                              <li key={idx} className="flex items-center space-x-1.5">
                                <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                                <span>{r}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Acknowledgement Audit Trail or Action Button */}
                      <div className="pt-3 border-t border-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-xs">
                          {alert.acknowledged ? (
                            <div className="flex items-center space-x-1.5 text-emerald-400 font-medium">
                              <Check className="w-4 h-4" />
                              <span>{alert.action_status || `Acknowledged by ${alert.acknowledged_by || 'Attending Physician'}`}</span>
                            </div>
                          ) : (
                            <div className="flex items-center space-x-1.5 text-amber-400 text-[11px]">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Pending physician review &amp; acknowledgment</span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => handleSelectPatient(alert.patient_id, 'alerts')}
                            className="px-3.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-[#00E5FF] font-semibold text-xs transition-colors cursor-pointer"
                          >
                            View Patient Details
                          </button>
                          {!alert.acknowledged && (
                            <button
                              onClick={() => handleAcknowledgeAlert(alert.id)}
                              className="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors cursor-pointer flex items-center space-x-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Acknowledge</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

      </main>

      {showAddPatient && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" role="presentation">
          <form
            onSubmit={handleCreatePatient}
            className="w-full max-w-xl space-y-4 rounded-2xl border border-clinical-border/50 bg-[#0D121D] p-5 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-patient-title"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="add-patient-title" className="text-lg font-bold text-white">Add patient</h2>
                <p className="mt-1 text-xs text-clinical-muted">Create a patient record before uploading reports or recording symptom analysis.</p>
              </div>
              <button type="button" onClick={() => setShowAddPatient(false)} className="rounded-lg px-2 py-1 text-sm text-slate-300 hover:bg-white/10" aria-label="Close add patient form">×</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-slate-300">
                Full name *
                <input required value={newPatient.name} onChange={(event) => setNewPatient((current) => ({ ...current, name: event.target.value }))} className="w-full rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-white" />
              </label>
              <label className="space-y-1 text-xs text-slate-300">
                Age *
                <input required type="number" min="1" max="125" value={newPatient.age} onChange={(event) => setNewPatient((current) => ({ ...current, age: event.target.value }))} className="w-full rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-white" />
              </label>
              <label className="space-y-1 text-xs text-slate-300">
                Patient ID (optional)
                <input value={newPatient.patient_code} onChange={(event) => setNewPatient((current) => ({ ...current, patient_code: event.target.value }))} className="w-full rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-white" />
              </label>
              <label className="space-y-1 text-xs text-slate-300">
                Gender
                <select value={newPatient.gender} onChange={(event) => setNewPatient((current) => ({ ...current, gender: event.target.value }))} className="w-full rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-white">
                  <option>Other</option><option>Female</option><option>Male</option>
                </select>
              </label>
              <label className="space-y-1 text-xs text-slate-300">
                Department
                <input value={newPatient.department} onChange={(event) => setNewPatient((current) => ({ ...current, department: event.target.value }))} className="w-full rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-white" />
              </label>
              <label className="space-y-1 text-xs text-slate-300">
                Ward / bed
                <input value={newPatient.bed_number} onChange={(event) => setNewPatient((current) => ({ ...current, bed_number: event.target.value }))} className="w-full rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-white" />
              </label>
            </div>
            <label className="block space-y-1 text-xs text-slate-300">
              Relevant medical history (optional)
              <textarea rows={2} value={newPatient.medical_history} onChange={(event) => setNewPatient((current) => ({ ...current, medical_history: event.target.value }))} className="w-full rounded-lg border border-clinical-border/40 bg-black/30 px-3 py-2 text-white" />
            </label>
            {patientFormError && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-950/20 p-2 text-xs text-red-200">{patientFormError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddPatient(false)} className="rounded-lg border border-slate-600 px-3 py-2 text-xs text-white">Cancel</button>
              <button type="submit" disabled={savingPatient} className="rounded-lg bg-clinical-teal px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">
                {savingPatient ? 'Adding patient…' : 'Add patient'}
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
};

export default DoctorDashboard;
