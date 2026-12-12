import React, { useState, useEffect, useCallback } from 'react';
import { User, UserRole, Patient, PredictionResult, AlertItem } from './types';
import {
  fetchDashboardSummary, acknowledgeAlert, fetchAlerts, fetchPatients, apiFetch
} from './services/api';
import { Sidebar } from './components/Sidebar';
import { LoginModal } from './components/LoginModal';
import { Dashboard } from './components/Dashboard';
import { PatientManagement } from './components/PatientManagement';
import { ClinicalDataEntry } from './components/ClinicalDataEntry';
import { PredictionResult as PredictionView } from './components/PredictionResult';
import { PatientMonitoring } from './components/PatientMonitoring';
import { AlertSystem } from './components/AlertSystem';
import { ReportsModule } from './components/ReportsModule';
import { AdminModule } from './components/AdminModule';
import { AboutSepsis } from './components/AboutSepsis';
import { GeminiBrainChat } from './components/GeminiBrainChat';
import { GeminiAssistantModule } from './components/GeminiAssistantModule';
import { DatasetPipelineModule } from './components/DatasetPipelineModule';
import { MedicalCalculatorsModule } from './components/MedicalCalculatorsModule';
import { CommandBar } from './components/CommandBar';
import { Search } from 'lucide-react';
import { DesignProHero } from './components/designpro/DesignProHero';
import { Welcome } from './components/Welcome';
import { NurseDashboard } from './components/NurseDashboard';
import { DoctorDashboard } from './components/DoctorDashboard';
import { PatientPortal } from './components/PatientPortal';

export const App: React.FC = () => {
  // Authentication session state — Persisted in localStorage for real practitioner login sessions
  const [user, setUser] = useState<User | null>(null);

  // Navigation — Defaults to dashboard if logged in, hero if logged out
  const [activeTab, setActiveTab] = useState<string>(() => {
    return 'hero';
  });
  const [commandBarOpen, setCommandBarOpen] = useState<boolean>(false);

  // Login Modal visibility & targeted role state
  const [showLoginModal, setShowLoginModal] = useState<boolean>(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'
  );
  const [initialLoginRole, setInitialLoginRole] = useState<UserRole>('doctor');

  // Patient selection
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');

  // Active prediction
  const [activePrediction, setActivePrediction] = useState<PredictionResult | null>(null);

  // Global Alerts
  const [alerts, setAlerts] = useState<AlertItem[]>([]);

  useEffect(() => {
    const restoreSession = async () => {
      const rawSession = localStorage.getItem('sepsis_active_user');
      if (!rawSession) {
        return;
      }
      try {
        let activeUser = JSON.parse(rawSession) as User;
        if (!activeUser.token) throw new Error('Saved session has no access token.');
        const response = await apiFetch('/api/auth/me');
        if (!response.ok) throw new Error('Unable to verify session.');
        const verifiedUser = await response.json() as User;
        activeUser = { ...verifiedUser, token: activeUser.token };
        localStorage.setItem('sepsis_active_user', JSON.stringify(activeUser));
        setUser(activeUser);
        setActiveTab(activeUser.role === 'patient' ? 'patient-portal' : 'dashboard');
      } catch (error) {
        console.warn('Saved session could not be verified; signing out.', error);
        localStorage.removeItem('sepsis_active_user');
      }
    };
    restoreSession();
  }, []);

  // ─── Data Loading ──────────────────────────────────────────
  const reloadSummary = useCallback(async () => {
    if (!user || user.role === 'patient') return;
    try {
      setAlerts(await fetchAlerts());
    } catch {
      setAlerts([]);
    }
  }, [user]);

  useEffect(() => {
    reloadSummary();
    const timer = window.setInterval(reloadSummary, 30000);
    return () => window.clearInterval(timer);
  }, [activeTab, reloadSummary]);

  useEffect(() => { window.scrollTo(0, 0); }, [activeTab]);

  // ─── Set default selected patient ──────────────────────────
  useEffect(() => {
    const loadDefaultPatient = async () => {
      if (user && user.role !== 'patient' && !selectedPatientId) {
        const patients = await fetchPatients();
        if (patients.length > 0) {
          setSelectedPatientId(patients[0].id);
        }
      }
    };
    loadDefaultPatient().catch(() => setSelectedPatientId(''));
  }, [selectedPatientId, user]);

  // ─── Handlers ──────────────────────────────────────────────
  const handleLogout = () => {
    localStorage.removeItem('sepsis_active_user');
    setUser(null);
    setShowLoginModal(false);
    setSelectedPatientId('');
    setActivePrediction(null);
    setAlerts([]);
    setActiveTab('hero');
  };

  const handleOpenLogin = (role: UserRole = 'doctor') => {
    setInitialLoginRole(role);
    setShowLoginModal(true);
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    await acknowledgeAlert(alertId);
    setAlerts(prev => prev.map(a => a.id === alertId ? { ...a, acknowledged: true } : a));
  };

  const handleSelectPatient = (patientId: string) => {
    setSelectedPatientId(patientId);
    setActiveTab('patient-detail');
  };

  const handleNavigateVitals = (patientId?: string) => {
    if (patientId) setSelectedPatientId(patientId);
    setActiveTab('vitals-entry');
  };

  const handlePredictionComplete = (result: PredictionResult, patientId: string) => {
    setSelectedPatientId(patientId);
    setActivePrediction(result);
    setActiveTab('prediction-output');
    reloadSummary();
  };

  // ─── Login Modal Popup ─────────────────────────────────────
  if (showLoginModal) {
    return (
      <LoginModal
        initialRole={initialLoginRole}
        onLoginSuccess={(u) => {
          const authenticatedUser = { ...u };
          localStorage.setItem('sepsis_active_user', JSON.stringify(authenticatedUser));
          setSelectedPatientId('');
          setActivePrediction(null);
          setAlerts([]);
          setUser(authenticatedUser);
          setShowLoginModal(false);
          setActiveTab(authenticatedUser.role === 'patient' ? 'patient-portal' : 'dashboard');
        }}
        onBackToHero={() => {
          setShowLoginModal(false);
          setActiveTab('hero');
        }}
      />
    );
  }

  if (user?.role === 'patient') {
    return <PatientPortal user={user} onLogout={handleLogout} />;
  }

  if (!user) return <Welcome open={handleOpenLogin} />;

  const isHeroView = activeTab === 'hero' || activeTab === 'hero-designpro';

  return (
    <div className="workspace">

      {/* Vertical Left Sidebar */}
      {user && (
        <Sidebar
          currentUser={user}
          onLogout={handleLogout}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          alerts={alerts}
          onAcknowledgeAlert={handleAcknowledgeAlert}
          onOpenSearch={() => setCommandBarOpen(true)}
        />
      )}

      {/* Main Content Area */}
      <main className="workspace-main">
        {activeTab === 'dashboard' && <div className="greeting">
          <div>
            <p>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
            <h1>Welcome, {user.name}</h1>
            <p>{user.department || user.role}</p>
          </div>
          <img src="/team.png" alt=""/>
        </div>}
        {activeTab === 'hero-designpro' && (
          <div className={user ? '' : '-mx-4 sm:-mx-6 lg:-mx-8 -my-6'}>
            <DesignProHero
              onAction={() => handleOpenLogin('doctor')}
              onSignIn={(role) => handleOpenLogin(role || 'doctor')}
            />
          </div>
        )}

        {/* ── NURSE EXPERIENCE: DEDICATED NURSE DASHBOARD ── */}
        {user?.role === 'nurse' && !isHeroView && activeTab !== 'about' && (
          <NurseDashboard
            currentUser={user}
            onLogout={handleLogout}
            initialTab={
              activeTab === 'patients' ? 'patients' :
              activeTab === 'add-patient' || activeTab === 'vitals-entry' ? 'add-patient' :
              activeTab === 'symptom-analysis' ? 'symptom-analysis' :
              activeTab === 'clinical-reports' ? 'clinical-reports' :
              activeTab === 'report-comparison' ? 'report-comparison' :
              activeTab === 'alerts' ? 'alerts' :
              activeTab === 'tasks' ? 'tasks' :
              activeTab === 'patient-detail' ? 'patient-detail' : 'dashboard'
            }
            selectedPatientId={selectedPatientId}
            onSelectPatient={handleSelectPatient}
            onNavigateTab={setActiveTab}
          />
        )}

        {/* ── DOCTOR EXPERIENCE: DEDICATED PHYSICIAN DASHBOARD ── */}
        {user?.role === 'doctor' && !isHeroView && activeTab !== 'about' && (
          <DoctorDashboard
            currentUser={user}
            onLogout={handleLogout}
            initialTab={
              activeTab === 'patients' ? 'patients' :
              activeTab === 'alerts' ? 'alerts' :
              activeTab === 'symptom-analysis' ? 'symptom-analysis' :
              activeTab === 'clinical-reports' ? 'clinical-reports' :
              activeTab === 'report-comparison' ? 'report-comparison' :
              activeTab === 'patient-detail' ? 'patient-detail' : 'dashboard'
            }
            selectedPatientId={selectedPatientId}
            onSelectPatient={handleSelectPatient}
            onNavigateTab={setActiveTab}
          />
        )}

        {/* ── GENERAL / CLINICAL RESEARCH SUITE (Other Roles) ── */}
        {user?.role !== 'nurse' && user?.role !== 'doctor' && (
          <>
            {activeTab === 'dashboard' && (
              <Dashboard
                currentUser={user}
                onSelectPatient={handleSelectPatient}
                onNavigateTab={setActiveTab}
              />
            )}

            {activeTab === 'patients' && (
              <PatientManagement
                onSelectPatient={handleSelectPatient}
                onNavigateVitals={handleNavigateVitals}
              />
            )}

            {activeTab === 'vitals-entry' && (
              <ClinicalDataEntry
                selectedPatientId={selectedPatientId}
                onPredictionComplete={handlePredictionComplete}
              />
            )}

            {activeTab === 'ai-assistant' && <GeminiAssistantModule />}
            {activeTab === 'dataset-pipeline' && <DatasetPipelineModule />}
            {activeTab === 'calculators' && <MedicalCalculatorsModule />}

            {activeTab === 'prediction-output' && (
              activePrediction && selectedPatientId ? (
                <PredictionView
                  result={activePrediction}
                  patient={{
                    id: selectedPatientId,
                    patient_code: '', name: '', age: 0, gender: '',
                    admission_date: '', department: '', bed_number: ''
                  }}
                  onNavigateHistory={() => setActiveTab('patient-detail')}
                  onNavigateReport={() => setActiveTab('reports')}
                />
              ) : (
                <Dashboard onSelectPatient={handleSelectPatient} onNavigateTab={setActiveTab} />
              )
            )}

            {activeTab === 'patient-detail' && (
              selectedPatientId ? (
                <PatientMonitoring
                  patientId={selectedPatientId}
                  onNavigateVitals={() => setActiveTab('vitals-entry')}
                  onNavigateReport={() => setActiveTab('reports')}
                />
              ) : (
                <PatientManagement onSelectPatient={handleSelectPatient} onNavigateVitals={handleNavigateVitals} />
              )
            )}

            {activeTab === 'alerts' && (
              <AlertSystem
                alerts={alerts}
                onAcknowledgeAlert={handleAcknowledgeAlert}
                onSelectPatient={handleSelectPatient}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsModule patientId={selectedPatientId} />
            )}

            {(activeTab === 'nurse' || activeTab === 'admin') && <AdminModule />}
          </>
        )}

        {activeTab === 'about' && <AboutSepsis />}
      </main>

      {/* Footer */}
      <footer className="w-full border-t border-clinical-border/20 py-4 px-6 text-center text-xs font-mono text-clinical-muted bg-[#0A0E14]">
        <span>Sepsis Clinical Decision Support System © 2026 | Clinical decision support only</span>
      </footer>

      {/* Floating Gemini Brain AI Assistant */}
      <GeminiBrainChat />

      {/* Universal Search Command Bar (Ctrl + K) */}
      <CommandBar
        role={user.role}
        onOpen={() => setCommandBarOpen(true)}
        isOpen={commandBarOpen}
        onClose={() => setCommandBarOpen(false)}
        onNavigateTab={(t) => setActiveTab(t)}
      />

    </div>
  );
};

export default App;
