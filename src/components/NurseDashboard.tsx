import React, { useState, useEffect, useMemo } from 'react';
import {
  User, Patient, VitalsInput, AlertItem,
  NurseTask, RiskTier, ConditionTrend, DeteriorationComparison, ShapFactor, PatientHistoryEntry
} from '../types';
import {
  getLocalNurseTasks, completeNurseTask, createNurseTask, acknowledgeAlert,
  computeDeterioration, createPatient, predictSepsisRisk, fetchPatients,
  fetchAlerts, fetchPatientHistory
} from '../services/api';
import {
  Activity, AlertTriangle, CheckCircle2, Clock, Users,
  HeartPulse, ShieldAlert, ArrowUpRight, ArrowDownRight,
  Minus, Plus, Search, Filter, RefreshCw, ChevronRight,
  Check, Bell, LogOut, ArrowLeft, Stethoscope, Bed,
  Thermometer, Wind, Droplets, AlertOctagon, Info, FileText
} from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MedicalReportPanel } from './MedicalReportPanel';

interface NurseDashboardProps {
  currentUser: User;
  onLogout: () => void;
  initialTab?: 'dashboard' | 'patients' | 'add-patient' | 'patient-detail' | 'alerts' | 'tasks' | 'symptom-analysis' | 'clinical-reports' | 'report-comparison';
  selectedPatientId?: string;
  onSelectPatient?: (patientId: string) => void;
  onNavigateTab?: (tab: string) => void;
}

const vitalTrendOptions = [
  { key: 'hr', label: 'HR', name: 'Heart rate', unit: 'bpm' },
  { key: 'resp_rate', label: 'RR', name: 'Respiratory rate', unit: '/min' },
  { key: 'map', label: 'MAP', name: 'Mean arterial pressure', unit: 'mmHg' },
  { key: 'spo2', label: 'SpO₂', name: 'Oxygen saturation', unit: '%' },
  { key: 'lactate', label: 'Lactate', name: 'Lactate', unit: 'mmol/L' },
] as const;

export const NurseDashboard: React.FC<NurseDashboardProps> = ({
  currentUser,
  onLogout,
  initialTab = 'dashboard',
  selectedPatientId: propSelectedPatientId,
  onSelectPatient: propOnSelectPatient,
  onNavigateTab
}) => {
  // Navigation
  type NurseTab = 'dashboard' | 'patients' | 'add-patient' | 'patient-detail' | 'alerts' | 'tasks' | 'symptom-analysis' | 'clinical-reports' | 'report-comparison';
  const [activeTab, setActiveTabState] = useState<NurseTab>(initialTab);
  const setActiveTab = (tab: NurseTab) => {
    setActiveTabState(tab);
    onNavigateTab?.(tab);
  };

  useEffect(() => {
    setActiveTabState(initialTab);
  }, [initialTab]);

  // Data state
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientsLoaded, setPatientsLoaded] = useState(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [tasks, setTasks] = useState<NurseTask[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>(propSelectedPatientId || '');
  const [loadError, setLoadError] = useState('');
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
  const [acknowledgingAlertId, setAcknowledgingAlertId] = useState<string | null>(null);
  const [selectedActionStatus, setSelectedActionStatus] = useState<string>('Physician notified');

  // New Patient Form State
  const [newPatientForm, setNewPatientForm] = useState({
    patient_code: `P${Date.now().toString().slice(-6)}`,
    name: '',
    age: '',
    gender: 'Male',
    bed_number: 'ICU-',
    // Vitals
    hr: '',
    sbp: '',
    dbp: '',
    map: '',
    resp_rate: '',
    temp: '',
    spo2: '',
    // Labs
    wbc: '',
    lactate: '',
    creatinine: '',
    platelets: '',
    bilirubin: ''
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [predictionModalResult, setPredictionModalResult] = useState<{
    score: number;
    tier: RiskTier;
    status: ConditionTrend | 'Not available';
    factors: ShapFactor[];
    patient: Patient;
  } | null>(null);

  // Update Patient Vitals Form State (inside Patient Detail)
  const [updateVitalsForm, setUpdateVitalsForm] = useState({
    hr: '',
    sbp: '',
    dbp: '',
    map: '',
    resp_rate: '',
    temp: '',
    spo2: '',
    lactate: '',
    wbc: '',
    creatinine: '',
    platelets: '',
    bilirubin: '',
  });
  const [isRecalculating, setIsRecalculating] = useState<boolean>(false);
  const [updateSuccessMsg, setUpdateSuccessMsg] = useState<string>('');

  // New Bedside Task Modal
  const [showNewTaskModal, setShowNewTaskModal] = useState<boolean>(false);
  const [newTaskInput, setNewTaskInput] = useState({
    patient_id: '',
    task: '',
    due_time: '',
    priority: 'high' as const
  });

  // Selected patient history & vitals
  const [selectedPatientHistory, setSelectedPatientHistory] = useState<PatientHistoryEntry[]>([]);
  const [selectedVitalTrendKey, setSelectedVitalTrendKey] = useState<'hr' | 'resp_rate' | 'map' | 'spo2' | 'lactate'>('hr');

  // ─── INITIAL LOAD ──────────────────────────────────────────
  const refreshData = async () => {
    try {
    setLoadError('');
    const [loadedPatients, loadedAlerts] = await Promise.all([fetchPatients(), fetchAlerts()]);
    const loadedTasks = getLocalNurseTasks();
    setPatients(loadedPatients);
    setAlerts(loadedAlerts);
    setTasks(loadedTasks);
    setLoadError('');
    setLastRefreshedTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

    if (propSelectedPatientId && loadedPatients.some((patient) => patient.id === propSelectedPatientId)) {
      setSelectedPatientId(propSelectedPatientId);
    } else if (loadedPatients.length > 0 && !loadedPatients.some((patient) => patient.id === selectedPatientId)) {
      setSelectedPatientId(loadedPatients[0].id);
    }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to load clinical records.');
    } finally {
      setPatientsLoaded(true);
    }
  };

  useEffect(() => {
    refreshData();
  }, []);

  // Load history when selectedPatientId changes
  useEffect(() => {
    if (selectedPatientId) {
      let active = true;
      fetchPatientHistory(selectedPatientId).then(({ history }) => {
        if (!active) return;
        setSelectedPatientHistory(history);
          if (history.length > 0) {
          const latest = history[history.length - 1].vitals;
            setUpdateVitalsForm({
              hr: latest.hr !== undefined ? String(latest.hr) : '',
              sbp: latest.sbp !== undefined ? String(latest.sbp) : '',
              dbp: latest.dbp !== undefined ? String(latest.dbp) : '',
              map: latest.map !== undefined ? String(Math.round(latest.map)) : '',
              resp_rate: latest.resp_rate !== undefined ? String(latest.resp_rate) : '',
              temp: latest.temp !== undefined ? String(latest.temp) : '',
              spo2: latest.spo2 !== undefined ? String(latest.spo2) : '',
              lactate: latest.lactate !== undefined ? String(latest.lactate) : '',
              wbc: latest.wbc !== undefined ? String(latest.wbc) : '',
              creatinine: latest.creatinine !== undefined ? String(latest.creatinine) : '',
              platelets: latest.platelets !== undefined ? String(latest.platelets) : '',
              bilirubin: latest.bilirubin !== undefined ? String(latest.bilirubin) : '',
            });
          }
        }).catch((error) => {
        if (active) {
          setSelectedPatientHistory([]);
          setLoadError(error instanceof Error ? error.message : 'Unable to load patient history.');
        }
      });
      return () => { active = false; };
    }
  }, [selectedPatientId, activeTab]);

  // Handle prop changes
  useEffect(() => {
    if (propSelectedPatientId) {
      setSelectedPatientId(propSelectedPatientId);
    }
  }, [propSelectedPatientId]);

  // Dynamic MAP calculation in New Patient Form
  useEffect(() => {
    const s = parseFloat(newPatientForm.sbp);
    const d = parseFloat(newPatientForm.dbp);
    if (!isNaN(s) && !isNaN(d) && s > 0 && d > 0) {
      const calculatedMap = Math.round((s + 2 * d) / 3);
      setNewPatientForm(prev => ({ ...prev, map: String(calculatedMap) }));
    }
  }, [newPatientForm.sbp, newPatientForm.dbp]);

  // Dynamic MAP calculation in Update Vitals Form
  useEffect(() => {
    const s = parseFloat(updateVitalsForm.sbp);
    const d = parseFloat(updateVitalsForm.dbp);
    if (!isNaN(s) && !isNaN(d) && s > 0 && d > 0) {
      const calculatedMap = Math.round((s + 2 * d) / 3);
      setUpdateVitalsForm(prev => ({ ...prev, map: String(calculatedMap) }));
    }
  }, [updateVitalsForm.sbp, updateVitalsForm.dbp]);

  // ─── COMPUTED METRICS ──────────────────────────────────────
  const activeAlerts = useMemo(() => alerts.filter(a => !a.acknowledged), [alerts]);
  const pendingTasks = useMemo(() => tasks.filter(t => t.status === 'pending'), [tasks]);
  const completedTasks = useMemo(() => tasks.filter(t => t.status === 'completed'), [tasks]);

  const highOrCriticalCount = useMemo(() => {
    return patients.filter(p => p.current_risk_tier === 'Critical' || p.current_risk_tier === 'High').length;
  }, [patients]);

  // Sorted patients by urgency (Critical -> High -> Moderate -> Low)
  const sortedPatients = useMemo(() => {
    const urgencyOrder: Record<string, number> = {
      Critical: 4,
      High: 3,
      Moderate: 2,
      Low: 1
    };
    return [...patients].sort((a, b) => {
      const scoreA = (a.current_risk_tier ? urgencyOrder[a.current_risk_tier] : 0) * 1000 + (a.current_risk_score || 0);
      const scoreB = (b.current_risk_tier ? urgencyOrder[b.current_risk_tier] : 0) * 1000 + (b.current_risk_score || 0);
      return scoreB - scoreA;
    });
  }, [patients]);

  // Filtered patients for Patients Tab
  const filteredPatients = useMemo(() => {
    return sortedPatients.filter(p => {
      const matchesSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.patient_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.bed_number.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesRisk =
        riskFilter === 'All' ||
        (p.current_risk_tier && p.current_risk_tier.toLowerCase() === riskFilter.toLowerCase());

      const matchesTrend =
        trendFilter === 'All' ||
        (p.condition_trend && p.condition_trend.toLowerCase() === trendFilter.toLowerCase());

      return matchesSearch && matchesRisk && matchesTrend;
    });
  }, [sortedPatients, searchQuery, riskFilter, trendFilter]);

  // Current Patient Detail
  const currentPatient = useMemo(() => {
    return patients.find(p => p.id === selectedPatientId) || patients[0] || null;
  }, [patients, selectedPatientId]);

  // Latest observation and previous observation for current patient
  const latestHistEntry = useMemo(() => {
    if (selectedPatientHistory.length === 0) return null;
    return selectedPatientHistory[selectedPatientHistory.length - 1];
  }, [selectedPatientHistory]);

  const prevHistEntry = useMemo(() => {
    if (selectedPatientHistory.length < 2) return null;
    return selectedPatientHistory[selectedPatientHistory.length - 2];
  }, [selectedPatientHistory]);

  const selectedVitalTrend = vitalTrendOptions.find(
    (option) => option.key === selectedVitalTrendKey,
  ) || vitalTrendOptions[0];
  const vitalTrendData = selectedPatientHistory
    .map((entry) => ({
      timestamp: entry.timestamp,
      value: entry.vitals?.[selectedVitalTrendKey],
    }))
    .filter((entry) => typeof entry.value === 'number' && Number.isFinite(entry.value));

  // Deterioration Comparison
  const deteriorationData = useMemo(() => {
    if (!latestHistEntry || !prevHistEntry) return { status: 'Not available' as const, comparisons: [] };
    return computeDeterioration(latestHistEntry.vitals || {}, prevHistEntry?.vitals);
  }, [latestHistEntry, prevHistEntry]);

  // Abnormal findings summary list
  const abnormalFindings = useMemo(() => {
    if (!latestHistEntry?.vitals) return [];
    const v = latestHistEntry.vitals;
    const list: Array<{ label: string; value: string; abnormal: boolean }> = [];

    if (v.resp_rate !== undefined && (v.resp_rate > 22 || v.resp_rate < 12)) {
      list.push({ label: 'Respiratory Rate', value: `${v.resp_rate}/min ↑`, abnormal: true });
    }
    if (v.temp !== undefined && (v.temp > 38.0 || v.temp < 36.0)) {
      list.push({ label: 'Temperature', value: `${v.temp}°C ↑`, abnormal: true });
    }
    if (v.hr !== undefined && (v.hr > 95 || v.hr < 60)) {
      list.push({ label: 'Heart Rate', value: `${v.hr} bpm ↑`, abnormal: true });
    }
    const mapVal = v.map || (v.sbp && v.dbp ? (v.sbp + 2 * v.dbp) / 3 : undefined);
    if (mapVal !== undefined && mapVal < 65) {
      list.push({ label: 'MAP', value: `${Math.round(mapVal)} mmHg ↓`, abnormal: true });
    }
    if (v.spo2 !== undefined && v.spo2 < 95) {
      list.push({ label: 'SpO₂', value: `${v.spo2}% ↓`, abnormal: true });
    }
    if (v.lactate !== undefined && v.lactate >= 2.0) {
      list.push({ label: 'Lactate', value: `${v.lactate} mmol/L ↑`, abnormal: true });
    }
    if (v.wbc !== undefined && (v.wbc > 12.0 || v.wbc < 4.0)) {
      list.push({ label: 'WBC', value: `${v.wbc} x10³/µL ↑`, abnormal: true });
    }
    if (v.creatinine !== undefined && v.creatinine > 1.5) {
      list.push({ label: 'Creatinine', value: `${v.creatinine} mg/dL ↑`, abnormal: true });
    }
    if (v.platelets !== undefined && v.platelets < 150) {
      list.push({ label: 'Platelets', value: `${v.platelets} x10³/µL ↓`, abnormal: true });
    }

    return list;
  }, [latestHistEntry]);

  // Risk change computation
  const riskChange = useMemo(() => {
    const curr = latestHistEntry?.risk_score ?? currentPatient?.current_risk_score ?? null;
    const prev = prevHistEntry?.risk_score ?? null;
    const diff = curr == null || prev == null ? null : Number((curr - prev).toFixed(1));
    const diffStr = diff == null ? 'Not available' : `${diff >= 0 ? '+' : ''}${diff}%`;
    return { current: curr, previous: prev, diff, diffStr };
  }, [latestHistEntry, prevHistEntry, currentPatient]);

  // ─── HANDLERS ──────────────────────────────────────────────
  const handleViewPatient = (patientId: string) => {
    setSelectedPatientId(patientId);
    if (propOnSelectPatient) propOnSelectPatient(patientId);
    setActiveTab('patient-detail');
  };

  const handleOpenAcknowledge = (alertId: string) => {
    setAcknowledgingAlertId(alertId);
    setSelectedActionStatus('Physician notified');
  };

  const handleConfirmAcknowledge = async (alertId: string) => {
    const nurseName = currentUser.name || 'Nurse Sarah Jenkins, RN';
    await acknowledgeAlert(alertId, nurseName, selectedActionStatus);
    setAcknowledgingAlertId(null);
    refreshData();
  };

  const handleCompleteTask = async (taskId: string) => {
    const nurseName = currentUser.name || 'Nurse Staff';
    const updated = await completeNurseTask(taskId, nurseName);
    setTasks(updated);
  };

  const handleCreateTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskInput.task.trim() || !newTaskInput.due_time.trim()) return;

    const patient = patients.find(p => p.id === newTaskInput.patient_id);
    await createNurseTask({
      patient_id: newTaskInput.patient_id,
      patient_name: patient?.name || 'Patient',
      room: patient?.bed_number || 'ICU',
      task: newTaskInput.task,
      due_time: newTaskInput.due_time,
      priority: newTaskInput.priority
    });

    setShowNewTaskModal(false);
    setNewTaskInput({
      patient_id: patients[0]?.id || '',
      task: '',
      due_time: '',
      priority: 'high'
    });
    refreshData();
  };

  // Validate and Submit New Patient Sepsis Analysis
  const handleAnalyzeSepsisRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};

    // Basic Info Validations
    if (!newPatientForm.patient_code.trim()) errors.patient_code = 'Please enter Patient ID';
    if (!newPatientForm.name.trim()) errors.name = 'Please enter Patient Name';
    const ageNum = parseInt(newPatientForm.age, 10);
    if (!newPatientForm.age || isNaN(ageNum) || ageNum <= 0 || ageNum > 125) {
      errors.age = 'Please enter a valid age between 1 and 125';
    }
    if (!newPatientForm.bed_number.trim() || newPatientForm.bed_number === 'ICU-') {
      errors.bed_number = 'Please enter Room / Ward / Bed Number';
    }

    // Vitals Validations
    const hrNum = parseFloat(newPatientForm.hr);
    if (!newPatientForm.hr || isNaN(hrNum)) errors.hr = 'Please enter Heart Rate';
    else if (hrNum < 20 || hrNum > 260) errors.hr = 'Heart rate must be between 20 and 260 bpm';

    const sbpNum = parseFloat(newPatientForm.sbp);
    if (!newPatientForm.sbp || isNaN(sbpNum)) errors.sbp = 'Please enter Systolic BP';
    else if (sbpNum < 30 || sbpNum > 300) errors.sbp = 'Systolic BP must be between 30 and 300 mmHg';

    const dbpNum = parseFloat(newPatientForm.dbp);
    if (!newPatientForm.dbp || isNaN(dbpNum)) errors.dbp = 'Please enter Diastolic BP';
    else if (dbpNum < 20 || dbpNum > 200) errors.dbp = 'Diastolic BP must be between 20 and 200 mmHg';

    const respNum = parseFloat(newPatientForm.resp_rate);
    if (!newPatientForm.resp_rate || isNaN(respNum)) errors.resp_rate = 'Please enter Respiratory Rate';
    else if (respNum < 4 || respNum > 60) errors.resp_rate = 'Respiratory Rate must be between 4 and 60 breaths/min';

    const tempNum = parseFloat(newPatientForm.temp);
    if (!newPatientForm.temp || isNaN(tempNum)) errors.temp = 'Please enter Temperature';
    else if (tempNum < 30 || tempNum > 45) errors.temp = 'Temperature must be between 30.0°C and 45.0°C';

    const spo2Num = parseFloat(newPatientForm.spo2);
    if (!newPatientForm.spo2 || isNaN(spo2Num)) errors.spo2 = 'Please enter SpO₂';
    else if (spo2Num < 0 || spo2Num > 100) errors.spo2 = 'SpO₂ must be between 0 and 100';

    // Lab Validations (Model Required)
    const lactateNum = parseFloat(newPatientForm.lactate);
    if (!newPatientForm.lactate || isNaN(lactateNum)) errors.lactate = 'Please enter Serum Lactate (Model Feature)';
    else if (lactateNum < 0.1 || lactateNum > 30) errors.lactate = 'Lactate must be between 0.1 and 30.0 mmol/L';

    const wbcNum = parseFloat(newPatientForm.wbc);
    if (!newPatientForm.wbc || isNaN(wbcNum)) errors.wbc = 'Please enter WBC Count (Model Feature)';
    else if (wbcNum < 0.1 || wbcNum > 100) errors.wbc = 'WBC must be between 0.1 and 100 x10³/µL';

    const creatinineNum = parseFloat(newPatientForm.creatinine);
    if (!newPatientForm.creatinine || isNaN(creatinineNum)) errors.creatinine = 'Please enter Serum Creatinine';
    else if (creatinineNum < 0.1 || creatinineNum > 25) errors.creatinine = 'Creatinine must be between 0.1 and 25 mg/dL';

    const plateletsNum = parseFloat(newPatientForm.platelets);
    if (!newPatientForm.platelets || isNaN(plateletsNum)) errors.platelets = 'Please enter Platelet Count';
    else if (plateletsNum < 1 || plateletsNum > 1500) errors.platelets = 'Platelets must be between 1 and 1500 x10³/µL';

    const bilirubinNum = parseFloat(newPatientForm.bilirubin);
    if (!newPatientForm.bilirubin || !Number.isFinite(bilirubinNum) || bilirubinNum < 0) {
      errors.bilirubin = 'Enter the measured total bilirubin value.';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }
    setFormErrors({});
    setIsSubmitting(true);

    try {
      const newPatientRecord = await createPatient({
        patient_code: newPatientForm.patient_code.toUpperCase(),
        name: newPatientForm.name,
        age: ageNum,
        gender: newPatientForm.gender,
        bed_number: newPatientForm.bed_number,
        department: 'MICU Bedside',
        admission_date: new Date().toISOString()
      });
      const calculatedMap = parseFloat(newPatientForm.map) || (sbpNum + 2 * dbpNum) / 3;

      const vitalsInput: VitalsInput = {
        patient_id: newPatientRecord.id,
        hr: hrNum,
        sbp: sbpNum,
        dbp: dbpNum,
        map: calculatedMap,
        resp_rate: respNum,
        temp: tempNum,
        spo2: spo2Num,
        lactate: lactateNum,
        wbc: wbcNum,
        creatinine: creatinineNum,
        platelets: plateletsNum,
        bilirubin: bilirubinNum
      };

      const prediction = await predictSepsisRisk(vitalsInput);
      const ensembleScore = prediction.risk_score;
      const tier = prediction.risk_tier;
      const shapFactors = prediction.shap_top_factors;

      // Determine initial condition
      const status = 'Not available';

      const newPatientObj: Patient = {
        ...newPatientRecord,
        current_risk_score: ensembleScore,
        current_risk_tier: tier,
        last_updated: prediction.created_at
      };

      setSelectedPatientId(newPatientRecord.id);

      // 5. Open prediction result modal
      setPredictionModalResult({
        score: ensembleScore,
        tier,
        status,
        factors: shapFactors,
        patient: newPatientObj
      });

      refreshData();
    } catch (err) {
      console.error('Error analyzing sepsis risk:', err);
      setFormErrors({
        general: err instanceof Error ? err.message : 'Prediction service unavailable; no model score was created.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Recalculate Risk on Patient Detail
  const handleRecalculateRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPatient) return;
    setIsRecalculating(true);

    try {
      const requiredFields = Object.entries(updateVitalsForm);
      if (requiredFields.some(([, value]) => value.trim() === '' || !Number.isFinite(Number(value)))) {
        throw new Error('Enter all required vital and laboratory values; missing measurements are not filled with defaults.');
      }
      const hr = Number(updateVitalsForm.hr);
      const sbp = Number(updateVitalsForm.sbp);
      const dbp = Number(updateVitalsForm.dbp);
      const mapVal = Number(updateVitalsForm.map) || (sbp + 2 * dbp) / 3;
      const resp_rate = Number(updateVitalsForm.resp_rate);
      const temp = Number(updateVitalsForm.temp);
      const spo2 = Number(updateVitalsForm.spo2);
      const lactate = Number(updateVitalsForm.lactate);
      const wbc = Number(updateVitalsForm.wbc);
      const creatinine = Number(updateVitalsForm.creatinine);
      const platelets = Number(updateVitalsForm.platelets);

      const newVitals: VitalsInput = {
        patient_id: currentPatient.id,
        hr, sbp, dbp, map: mapVal, resp_rate, temp, spo2,
        lactate, wbc, creatinine, platelets, bilirubin: Number(updateVitalsForm.bilirubin)
      };

      await predictSepsisRisk(newVitals);

      setUpdateSuccessMsg('New observation stored & risk recalculated!');
      setTimeout(() => setUpdateSuccessMsg(''), 3500);
      refreshData();

      // Refresh history for view
      const { history } = await fetchPatientHistory(currentPatient.id);
      setSelectedPatientHistory(history);
    } catch (err) {
      console.error('Failed to recalculate risk:', err);
    } finally {
      setIsRecalculating(false);
    }
  };

  // ─── COLOR HELPERS ─────────────────────────────────────────
  const getTierColorClass = (tier?: string) => {
    switch (tier) {
      case 'Critical':
        return 'bg-red-500/20 text-red-300 border-red-500/40';
      case 'High':
        return 'bg-orange-500/20 text-orange-300 border-orange-500/40';
      case 'Moderate':
        return 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40';
      case 'Low':
        return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
      default:
        return 'bg-slate-500/20 text-slate-300 border-slate-500/40';
    }
  };

  const getTierBadgeBg = (tier?: string) => {
    switch (tier) {
      case 'Critical': return 'bg-red-600 text-white';
      case 'High': return 'bg-orange-500 text-white';
      case 'Moderate': return 'bg-yellow-500 text-slate-950 font-bold';
      case 'Low': return 'bg-emerald-600 text-white';
      default: return 'bg-slate-600 text-white';
    }
  };

  const getTrendIcon = (trend?: ConditionTrend) => {
    switch (trend) {
      case 'Deteriorating':
        return <span className="flex items-center text-rose-400 font-semibold text-xs"><ArrowUpRight className="w-3.5 h-3.5 mr-0.5" /> Deteriorating</span>;
      case 'Improving':
        return <span className="flex items-center text-emerald-400 font-semibold text-xs"><ArrowDownRight className="w-3.5 h-3.5 mr-0.5" /> Improving</span>;
      case 'Stable':
        return <span className="flex items-center text-slate-300 font-medium text-xs"><Minus className="w-3.5 h-3.5 mr-0.5 text-slate-400" /> Stable</span>;
      default:
        return <span className="text-slate-400 text-xs">Not available</span>;
    }
  };

  return (
    <div className="space-y-6 animate-fade-in font-sans pb-12">

      {/* ── 1. HEADER / TOP NAVIGATION ── */}
      <header className="rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 p-5 shadow-2xl backdrop-blur-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-700/50">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shadow-[0_0_20px_rgba(147,51,234,0.35)] shrink-0">
              <HeartPulse className="w-6 h-6 text-white animate-pulse" />
            </div>
            {loadError && (
              <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                {loadError}
              </div>
            )}
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-[11px] font-mono font-bold tracking-wider uppercase text-purple-400">
                  Early Sepsis Risk Prediction & CDSS
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-400/30">
                  RN Portal
                </span>
              </div>
              <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
                Nurse Dashboard
              </h1>
            </div>
          </div>

          <div className="flex items-center space-x-3 self-end md:self-center">
            {/* Last updated indicator */}
            <div className="hidden sm:flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-slate-300">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>Last updated: <strong>{lastRefreshedTime}</strong></span>
              <button
                onClick={refreshData}
                title="Refresh observations"
                className="ml-1 p-1 hover:text-white transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Notification Bell */}
            <div className="relative">
              <button
                onClick={() => setShowNotificationDropdown(!showNotificationDropdown)}
                className="relative p-2.5 rounded-xl bg-slate-800 border border-slate-700 hover:bg-slate-700/70 text-slate-200 transition-colors cursor-pointer"
                title="Bedside Notifications"
              >
                <Bell className="w-5 h-5" />
                {activeAlerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center animate-pulse">
                    {activeAlerts.length}
                  </span>
                )}
              </button>

              {/* Notification Dropdown */}
              {showNotificationDropdown && (
                <div className="absolute right-0 mt-2 w-80 md:w-96 rounded-2xl bg-[#0D1527] border border-slate-700 shadow-2xl p-4 z-50 animate-fade-in space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-700">
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <AlertOctagon className="w-4 h-4 text-rose-400" />
                      Active Bedside Alerts ({activeAlerts.length})
                    </h4>
                    <button
                      onClick={() => { setActiveTab('alerts'); setShowNotificationDropdown(false); }}
                      className="text-[11px] text-purple-400 hover:underline cursor-pointer"
                    >
                      View All
                    </button>
                  </div>

                  {activeAlerts.length === 0 ? (
                    <p className="text-xs text-slate-400 py-3 text-center">No unacknowledged bedside alarms.</p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                      {activeAlerts.slice(0, 4).map(alert => (
                        <div key={alert.id} className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${getTierBadgeBg(alert.risk_level)}`}>
                              {alert.risk_level.toUpperCase()}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">{alert.room || 'ICU'}</span>
                          </div>
                          <p className="text-slate-200 font-medium text-[11px] line-clamp-2">{alert.message}</p>
                          <div className="flex items-center justify-between pt-1">
                            <button
                              onClick={() => { handleViewPatient(alert.patient_id); setShowNotificationDropdown(false); }}
                              className="text-[11px] text-cyan-400 hover:underline cursor-pointer"
                            >
                              View Patient
                            </button>
                            <button
                              onClick={() => handleConfirmAcknowledge(alert.id)}
                              className="text-[11px] px-2 py-0.5 rounded bg-purple-600/80 hover:bg-purple-600 text-white font-medium cursor-pointer"
                            >
                              Acknowledge
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Nurse Profile Badge */}
            <div className="flex items-center space-x-2.5 px-3.5 py-1.5 rounded-xl bg-slate-800/90 border border-slate-700">
              <div className="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-300 border border-purple-400/30 flex items-center justify-center font-bold text-xs">
                RN
              </div>
              <div className="text-left hidden sm:block">
                <div className="text-xs font-bold text-white leading-tight">
                  {currentUser.name || 'Nurse Sarah Jenkins, RN'}
                </div>
                <div className="text-[10px] text-slate-400">
                  {currentUser.department || 'ICU Bedside Care'}
                </div>
              </div>
            </div>

            {/* Logout */}
            <button
              onClick={onLogout}
              className="p-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition-colors cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Horizontal Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
          <nav className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'dashboard', label: 'Dashboard', icon: Activity },
              { id: 'patients', label: 'Patients', icon: Users, badge: patients.length },
              { id: 'add-patient', label: '+ Add New Patient', icon: Plus, highlight: true },
              { id: 'alerts', label: 'Alerts', icon: AlertTriangle, alertBadge: activeAlerts.length },
              { id: 'tasks', label: 'Tasks', icon: CheckCircle2, taskBadge: pendingTasks.length },
            ].map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as NurseTab)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center space-x-2 transition-all cursor-pointer ${
                    tab.highlight
                      ? isActive
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/20 border border-emerald-400/50'
                        : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40'
                      : isActive
                        ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/30 border border-purple-400'
                        : 'bg-slate-800/70 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/60'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-700 text-slate-200">
                      {tab.badge}
                    </span>
                  )}
                  {tab.alertBadge !== undefined && tab.alertBadge > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-rose-500 text-white font-bold">
                      {tab.alertBadge}
                    </span>
                  )}
                  {tab.taskBadge !== undefined && tab.taskBadge > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-500 text-slate-900 font-black">
                      {tab.taskBadge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Quick Active Patient Selector if in detail view */}
          {activeTab === 'patient-detail' && currentPatient && (
            <div className="flex items-center space-x-2 text-xs text-purple-300 bg-purple-950/40 px-3 py-1.5 rounded-xl border border-purple-500/30">
              <Bed className="w-3.5 h-3.5" />
              <span>Viewing: <strong>{currentPatient.patient_code} ({currentPatient.name})</strong></span>
            </div>
          )}
        </div>
      </header>

      {/* Safety Notice Banner */}
      <div className="px-4 py-2.5 rounded-2xl bg-amber-950/30 border border-amber-500/30 flex items-center justify-between text-xs text-amber-200/90 shadow-sm">
        <div className="flex items-center space-x-2">
          <Info className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            <strong>Clinical Safety Notice:</strong> This system provides clinical decision support and does not replace professional clinical judgment. All values are displayed as <strong>Predicted Sepsis Risk</strong>.
          </span>
        </div>
        <span className="hidden sm:inline-block font-mono text-[11px] text-amber-400/80">Sepsis-3 Criteria</span>
      </div>

      {/* ── 2. TAB: DASHBOARD OVERVIEW ── */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          
          {/* 4 Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: Assigned Patients */}
            <div
              onClick={() => setActiveTab('patients')}
              className="p-5 rounded-2xl bg-slate-900/80 border border-slate-700/60 hover:border-purple-500/50 transition-all cursor-pointer shadow-lg group"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Assigned Patients</span>
                <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 group-hover:scale-110 transition-transform">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="text-3xl font-black text-white mt-2">{patients.length}</div>
              <div className="text-[11px] text-slate-400 mt-1 flex items-center">
                <span>Active ICU monitoring pod</span>
              </div>
            </div>

            {/* Card 2: High / Critical Risk */}
            <div
              onClick={() => { setRiskFilter('Critical'); setActiveTab('patients'); }}
              className="p-5 rounded-2xl bg-slate-900/80 border border-rose-500/30 hover:border-rose-500/60 transition-all cursor-pointer shadow-lg group"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-rose-300 uppercase tracking-wider">High / Critical Risk</span>
                <div className="p-2 rounded-xl bg-rose-500/20 text-rose-400 group-hover:scale-110 transition-transform">
                  <ShieldAlert className="w-5 h-5" />
                </div>
              </div>
              <div className="text-3xl font-black text-rose-400 mt-2">{highOrCriticalCount}</div>
              <div className="text-[11px] text-rose-300/80 mt-1 flex items-center">
                <span>Requires immediate assessment</span>
              </div>
            </div>

            {/* Card 3: Active Alerts */}
            <div
              onClick={() => setActiveTab('alerts')}
              className="p-5 rounded-2xl bg-slate-900/80 border border-amber-500/30 hover:border-amber-500/60 transition-all cursor-pointer shadow-lg group"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-300 uppercase tracking-wider">Active Alerts</span>
                <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 group-hover:scale-110 transition-transform">
                  <AlertTriangle className="w-5 h-5" />
                </div>
              </div>
              <div className="text-3xl font-black text-amber-400 mt-2">{activeAlerts.length}</div>
              <div className="text-[11px] text-amber-300/80 mt-1 flex items-center">
                <span>Unacknowledged bedside alarms</span>
              </div>
            </div>

            {/* Card 4: Tasks Due */}
            <div
              onClick={() => setActiveTab('tasks')}
              className="p-5 rounded-2xl bg-slate-900/80 border border-cyan-500/30 hover:border-cyan-500/60 transition-all cursor-pointer shadow-lg group"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-cyan-300 uppercase tracking-wider">Tasks Due</span>
                <div className="p-2 rounded-xl bg-cyan-500/20 text-cyan-400 group-hover:scale-110 transition-transform">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </div>
              <div className="text-3xl font-black text-cyan-400 mt-2">{pendingTasks.length}</div>
              <div className="text-[11px] text-cyan-300/80 mt-1 flex items-center">
                <span>Pending bedside nursing actions</span>
              </div>
            </div>
          </div>

          {/* Main Dashboard Section: Patient Priority List */}
          <div className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-white flex items-center gap-2">
                  <Activity className="w-5 h-5 text-purple-400" />
                  Patient Priority List
                </h2>
                <p className="text-xs text-slate-400">
                  Patients automatically sorted by clinical urgency &mdash; Critical and High-Risk patients appear first.
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setActiveTab('add-patient')}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-1.5 shadow-md cursor-pointer transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Patient</span>
                </button>
              </div>
            </div>

            {/* Priority Table */}
            <div className="overflow-x-auto rounded-2xl border border-slate-700/60">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-800/80 text-slate-300 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-700">
                  <tr>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Patient ID / Name</th>
                    <th className="py-3 px-4">Room / Bed</th>
                    <th className="py-3 px-4">Sepsis Risk</th>
                    <th className="py-3 px-4">Risk Level</th>
                    <th className="py-3 px-4">Condition Trend</th>
                    <th className="py-3 px-4">Last Updated</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {sortedPatients.map((p, idx) => (
                    <tr
                      key={p.id}
                      className={`hover:bg-slate-800/40 transition-colors ${
                        p.current_risk_tier === 'Critical' ? 'bg-rose-950/10' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 font-bold">
                        <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${getTierBadgeBg(p.current_risk_tier)}`}>
                          #{idx + 1} {p.current_risk_tier?.toUpperCase() || 'LOW'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-white">{p.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{p.patient_code} • {p.age}y / {p.gender}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-medium text-slate-200">
                        {p.bed_number}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center space-x-2">
                          <span className="font-mono font-black text-sm text-white">
                            {p.current_risk_score != null ? `${p.current_risk_score}%` : 'N/A'}
                          </span>
                          <div className="w-16 bg-slate-800 rounded-full h-2 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                p.current_risk_score == null ? 'bg-slate-600' :
                                p.current_risk_score >= 85 ? 'bg-rose-500' :
                                (p.current_risk_score || 0) >= 70 ? 'bg-amber-500' :
                                (p.current_risk_score || 0) >= 35 ? 'bg-yellow-400' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${p.current_risk_score == null ? 0 : p.current_risk_score}%` }}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-300 font-semibold mb-1">Bilirubin (mg/dL)</label>
                            <input
                              type="number"
                              step="0.1"
                              value={updateVitalsForm.bilirubin}
                              onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, bilirubin: e.target.value })}
                              className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getTierColorClass(p.current_risk_tier)}`}>
                          {p.current_risk_tier || 'Unscored'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        {getTrendIcon(p.condition_trend)}
                      </td>
                      <td className="py-3.5 px-4 text-slate-400 font-mono text-[11px]">
                        {p.last_updated || '10 min ago'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => handleViewPatient(p.id)}
                          className="px-3 py-1.5 rounded-xl bg-purple-600/80 hover:bg-purple-600 text-white font-bold text-xs shadow transition-all cursor-pointer"
                        >
                          View Patient
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Active Alerts & Pending Tasks Split Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Active Alerts Box */}
            <div className="p-5 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-700/60">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400" />
                  Active Bedside Alerts
                </h3>
                <button
                  onClick={() => setActiveTab('alerts')}
                  className="text-xs text-purple-400 hover:underline cursor-pointer"
                >
                  View all ({activeAlerts.length})
                </button>
              </div>

              {activeAlerts.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2 opacity-80" />
                  No pending alarms. All patients monitored within parameters.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeAlerts.slice(0, 3).map(alert => (
                    <div
                      key={alert.id}
                      className="p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${getTierBadgeBg(alert.risk_level)}`}>
                          {alert.risk_level.toUpperCase()} ALERT
                        </span>
                        <span className="text-xs font-mono text-slate-300 font-bold">
                          {alert.patient_code} • {alert.room || 'ICU'}
                        </span>
                      </div>
                      <p className="text-xs text-white font-medium">{alert.message}</p>
                      
                      {alert.reasons && alert.reasons.length > 0 && (
                        <div className="text-[11px] text-slate-300 bg-slate-900/60 p-2 rounded-xl space-y-0.5">
                          <span className="font-semibold text-slate-400">Contributing factors:</span>
                          <ul className="list-disc list-inside text-slate-300 pl-1">
                            {alert.reasons.slice(0, 2).map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="flex items-center justify-end space-x-2 pt-1">
                        <button
                          onClick={() => handleViewPatient(alert.patient_id)}
                          className="px-2.5 py-1 rounded-lg text-xs text-slate-300 hover:text-white bg-slate-700/60 hover:bg-slate-700 cursor-pointer"
                        >
                          View Patient
                        </button>
                        <button
                          onClick={() => handleOpenAcknowledge(alert.id)}
                          className="px-3 py-1 rounded-lg text-xs font-bold text-white bg-purple-600 hover:bg-purple-500 cursor-pointer"
                        >
                          Acknowledge
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pending Tasks Box */}
            <div className="p-5 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-700/60">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-cyan-400" />
                  Pending Nursing Tasks
                </h3>
                <button
                  onClick={() => setActiveTab('tasks')}
                  className="text-xs text-purple-400 hover:underline cursor-pointer"
                >
                  Manage tasks ({pendingTasks.length})
                </button>
              </div>

              {pendingTasks.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  <Check className="w-8 h-8 text-emerald-400 mx-auto mb-2 opacity-80" />
                  All scheduled bedside tasks completed.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pendingTasks.slice(0, 4).map(task => (
                    <div
                      key={task.id}
                      className="p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="font-mono text-xs font-bold text-purple-300">
                            {task.room}
                          </span>
                          <span className="text-xs text-white font-semibold">
                            {task.patient_name}
                          </span>
                          <span className="text-[10px] text-amber-400 font-mono bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                            Due: {task.due_time}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300">{task.task}</p>
                      </div>

                      <button
                        onClick={() => handleCompleteTask(task.id)}
                        className="px-3 py-1.5 rounded-xl bg-cyan-600/80 hover:bg-cyan-600 text-white text-xs font-bold shrink-0 cursor-pointer transition-all shadow"
                      >
                        Mark Complete
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>

        </div>
      )}

      {/* ── 3. TAB: PATIENTS (SEARCH & TRIAGE DIRECTORY) ── */}
      {activeTab === 'patients' && (
        <div className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-black text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-purple-400" />
                Assigned Patients Directory
              </h2>
              <p className="text-xs text-slate-400">
                Search, filter by risk level or condition trend, and open patient bedside charts.
              </p>
            </div>

            <button
              onClick={() => setActiveTab('add-patient')}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-2 shadow-lg cursor-pointer self-start md:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>+ Add New Patient</span>
            </button>
          </div>

          {/* Search & Filter Bar */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Patient ID, Name, Room..."
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* Risk Tier Filter */}
            <div className="flex items-center space-x-1.5 bg-slate-800 p-1 rounded-xl border border-slate-700">
              {['All', 'Critical', 'High', 'Moderate', 'Low'].map(r => (
                <button
                  key={r}
                  onClick={() => setRiskFilter(r)}
                  className={`flex-1 py-1 text-[11px] font-bold rounded-lg transition-colors cursor-pointer ${
                    riskFilter === r ? 'bg-purple-600 text-white shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            {/* Condition Trend Filter */}
            <div className="flex items-center space-x-1.5 bg-slate-800 p-1 rounded-xl border border-slate-700">
              {['All', 'Deteriorating', 'Stable', 'Improving'].map(t => (
                <button
                  key={t}
                  onClick={() => setTrendFilter(t)}
                  className={`flex-1 py-1 text-[11px] font-bold rounded-lg transition-colors cursor-pointer ${
                    trendFilter === t ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Patients Priority List */}
          <div className="overflow-x-auto rounded-2xl border border-slate-700/60">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-800/80 text-slate-300 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-700">
                <tr>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Room / Bed</th>
                  <th className="py-3 px-4">Predicted Sepsis Risk</th>
                  <th className="py-3 px-4">Risk Category</th>
                  <th className="py-3 px-4">Trend</th>
                  <th className="py-3 px-4">Last Updated</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredPatients.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400 text-xs">
                      No patients found matching the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredPatients.map((p, index) => (
                    <tr key={p.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 font-bold">
                        <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${getTierBadgeBg(p.current_risk_tier)}`}>
                          #{index + 1}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-white">{p.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{p.patient_code} • {p.age}y / {p.gender}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-medium text-slate-200">
                        {p.bed_number}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-mono font-black text-sm text-white">
                          {p.current_risk_score != null ? `${p.current_risk_score.toFixed(1)}%` : 'N/A'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getTierColorClass(p.current_risk_tier)}`}>
                          {p.current_risk_tier || 'Unscored'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        {getTrendIcon(p.condition_trend)}
                      </td>
                      <td className="py-3.5 px-4 text-slate-400 font-mono text-[11px]">
                        {p.last_updated || 'Just now'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => handleViewPatient(p.id)}
                          className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs cursor-pointer shadow transition-all"
                        >
                          View Patient
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── 4. TAB: ADD NEW PATIENT & ML PREDICTION ── */}
      {activeTab === 'add-patient' && (
        <div className="max-w-4xl mx-auto p-6 md:p-8 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-2xl space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-700/60">
            <div>
              <span className="text-[11px] font-mono text-emerald-400 font-bold uppercase">Rapid Triage Admission</span>
              <h2 className="text-xl font-black text-white flex items-center gap-2 mt-0.5">
                <Plus className="w-5 h-5 text-emerald-400" />
                Add New Patient & Calculate Sepsis Risk
              </h2>
            </div>
            <button
              onClick={() => setActiveTab('dashboard')}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <form onSubmit={handleAnalyzeSepsisRisk} className="space-y-6">
            {formErrors.general && (
              <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                {formErrors.general}
              </p>
            )}
            
            {/* 1. Basic Patient Information */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold text-purple-300 uppercase tracking-wider flex items-center gap-1.5">
                <Users className="w-4 h-4 text-purple-400" />
                1. Basic Patient Information
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Patient ID *</label>
                  <input
                    type="text"
                    value={newPatientForm.patient_code}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, patient_code: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-purple-500"
                    placeholder="P104"
                  />
                  {formErrors.patient_code && <p className="text-[10px] text-rose-400 mt-1">{formErrors.patient_code}</p>}
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Patient Name *</label>
                  <input
                    type="text"
                    value={newPatientForm.name}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white focus:outline-none focus:border-purple-500"
                    placeholder="Full patient name"
                  />
                  {formErrors.name && <p className="text-[10px] text-rose-400 mt-1">{formErrors.name}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Age *</label>
                  <input
                    type="number"
                    value={newPatientForm.age}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, age: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-purple-500"
                    placeholder="55"
                  />
                  {formErrors.age && <p className="text-[10px] text-rose-400 mt-1">{formErrors.age}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Gender *</label>
                  <select
                    value={newPatientForm.gender}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, gender: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Room / Ward / Bed Number *</label>
                  <input
                    type="text"
                    value={newPatientForm.bed_number}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, bed_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-purple-500"
                    placeholder="ICU-12"
                  />
                  {formErrors.bed_number && <p className="text-[10px] text-rose-400 mt-1">{formErrors.bed_number}</p>}
                </div>
              </div>
            </div>

            {/* 2. Enter Patient Vital Signs */}
            <div className="space-y-3 pt-3 border-t border-slate-700/60">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                  <HeartPulse className="w-4 h-4 text-cyan-400" />
                  2. Enter Patient Vital Signs (Model Required)
                </h3>
                <span className="text-[11px] text-slate-400">MAP is auto-calculated</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Heart Rate (bpm) *</label>
                  <input
                    type="number"
                    value={newPatientForm.hr}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, hr: e.target.value })}
                    placeholder="e.g. 108"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                  />
                  {formErrors.hr && <p className="text-[10px] text-rose-400 mt-1">{formErrors.hr}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Systolic BP (mmHg) *</label>
                  <input
                    type="number"
                    value={newPatientForm.sbp}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, sbp: e.target.value })}
                    placeholder="e.g. 92"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                  />
                  {formErrors.sbp && <p className="text-[10px] text-rose-400 mt-1">{formErrors.sbp}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Diastolic BP (mmHg) *</label>
                  <input
                    type="number"
                    value={newPatientForm.dbp}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, dbp: e.target.value })}
                    placeholder="e.g. 58"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                  />
                  {formErrors.dbp && <p className="text-[10px] text-rose-400 mt-1">{formErrors.dbp}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">MAP (mmHg) [Auto]</label>
                  <input
                    type="number"
                    value={newPatientForm.map}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, map: e.target.value })}
                    placeholder="Auto"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800/60 border border-cyan-500/40 text-xs text-cyan-300 font-mono font-bold focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Respiratory Rate (/min) *</label>
                  <input
                    type="number"
                    value={newPatientForm.resp_rate}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, resp_rate: e.target.value })}
                    placeholder="e.g. 27"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                  />
                  {formErrors.resp_rate && <p className="text-[10px] text-rose-400 mt-1">{formErrors.resp_rate}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Temperature (°C) *</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newPatientForm.temp}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, temp: e.target.value })}
                    placeholder="e.g. 38.7"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                  />
                  {formErrors.temp && <p className="text-[10px] text-rose-400 mt-1">{formErrors.temp}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">SpO₂ (%) *</label>
                  <input
                    type="number"
                    value={newPatientForm.spo2}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, spo2: e.target.value })}
                    placeholder="e.g. 91"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                  />
                  {formErrors.spo2 && <p className="text-[10px] text-rose-400 mt-1">{formErrors.spo2}</p>}
                </div>
              </div>
            </div>

            {/* 3. Enter Important Laboratory Values (Model Required Only) */}
            <div className="space-y-3 pt-3 border-t border-slate-700/60">
              <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                <Droplets className="w-4 h-4 text-amber-400" />
                3. Enter Important Laboratory Values (Model Required Features Only)
              </h3>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Serum Lactate (mmol/L) *</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newPatientForm.lactate}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, lactate: e.target.value })}
                    placeholder="e.g. 3.1"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                  {formErrors.lactate && <p className="text-[10px] text-rose-400 mt-1">{formErrors.lactate}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">WBC Count (x10³/µL) *</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newPatientForm.wbc}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, wbc: e.target.value })}
                    placeholder="e.g. 16.8"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                  {formErrors.wbc && <p className="text-[10px] text-rose-400 mt-1">{formErrors.wbc}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Creatinine (mg/dL) *</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newPatientForm.creatinine}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, creatinine: e.target.value })}
                    placeholder="e.g. 1.8"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                  {formErrors.creatinine && <p className="text-[10px] text-rose-400 mt-1">{formErrors.creatinine}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Platelets (x10³/µL) *</label>
                  <input
                    type="number"
                    value={newPatientForm.platelets}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, platelets: e.target.value })}
                    placeholder="e.g. 130"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                  {formErrors.platelets && <p className="text-[10px] text-rose-400 mt-1">{formErrors.platelets}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Bilirubin (mg/dL) *</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newPatientForm.bilirubin}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, bilirubin: e.target.value })}
                    placeholder="e.g. 1.1"
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-4 border-t border-slate-700/60 flex items-center justify-end space-x-3">
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs shadow-xl shadow-purple-600/30 flex items-center space-x-2 cursor-pointer transition-all disabled:opacity-50"
              >
                <Activity className="w-4 h-4" />
                <span>{isSubmitting ? 'Running ML Inference...' : 'Analyze Sepsis Risk'}</span>
              </button>
            </div>

          </form>

          {/* Prediction Result Modal */}
          {predictionModalResult && (
            <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
              <div className="max-w-md w-full rounded-3xl bg-[#0F172A] border border-slate-700 p-6 shadow-2xl space-y-5 animate-scale-in">
                <div className="text-center space-y-2">
                  <span className="text-[11px] font-mono uppercase text-slate-400 tracking-wider">Prediction Result</span>
                  <h3 className="text-xl font-black text-white">
                    Predicted Sepsis Risk
                  </h3>
                </div>

                {/* Prominent Score Card */}
                <div className={`p-6 rounded-2xl border text-center space-y-1.5 ${getTierColorClass(predictionModalResult.tier)}`}>
                  <div className="text-5xl font-black font-mono tracking-tight">
                    {predictionModalResult.score}%
                  </div>
                  <div className="text-sm font-black tracking-wider uppercase">
                    {predictionModalResult.tier} RISK
                  </div>
                  <div className="text-xs font-semibold pt-1">
                    Status: <strong className="underline">{predictionModalResult.status}</strong>
                  </div>
                </div>

                {/* AI / SHAP Explanation: Why is this patient at risk? */}
                <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700 space-y-2 text-xs">
                  <h4 className="font-bold text-white flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    Why is this patient at risk?
                  </h4>
                  <p className="text-slate-400 text-[11px]">
                    Major contributing clinical factors identified by the model:
                  </p>
                  <ul className="space-y-1.5 pt-1">
                    {predictionModalResult.factors.slice(0, 5).map((f, i) => (
                      <li key={i} className="flex items-start space-x-2 text-slate-200">
                        <span className="text-rose-400 font-bold">•</span>
                        <span>
                          <strong>{f.factor}</strong> &mdash; <span className="text-slate-300">{f.value}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-center space-x-3 pt-2">
                  <button
                    onClick={() => {
                      setPredictionModalResult(null);
                      handleViewPatient(predictionModalResult.patient.id);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs shadow-lg cursor-pointer transition-all"
                  >
                    View Patient Bedside Chart
                  </button>
                  <button
                    onClick={() => {
                      setPredictionModalResult(null);
                      setActiveTab('dashboard');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs cursor-pointer"
                  >
                    Priority List
                  </button>
                </div>
              </div>
            </div>
          )}

        </div>
      )}

      {/* ── 5. TAB: PATIENT DETAILS ── */}
      {(activeTab === 'symptom-analysis' || activeTab === 'clinical-reports' || activeTab === 'report-comparison') && (
        <section className="space-y-5">
          <header className="flex flex-col gap-3 rounded-2xl border border-purple-500/30 bg-[#0F172A]/90 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-bold text-white">
                {activeTab === 'symptom-analysis' ? 'Symptom Analysis' : activeTab === 'report-comparison' ? 'Compare Reports' : 'Clinical Report'}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Patient: {currentPatient?.name || 'No patient selected'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {patients.length > 0 && (
                <select
                  aria-label="Select patient for clinical review"
                  value={currentPatient?.id || ''}
                  onChange={(event) => {
                    setSelectedPatientId(event.target.value);
                    propOnSelectPatient?.(event.target.value);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                >
                  {patients.map((patient) => (
                    <option key={patient.id} value={patient.id}>{patient.name} · {patient.patient_code}</option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('patients')}
                className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-white hover:border-purple-400"
              >
                Back to patients
              </button>
            </div>
          </header>
          {currentPatient ? (
            <MedicalReportPanel
              patientId={currentPatient.id}
              canManageAccess
              patient={currentPatient}
              section={activeTab === 'symptom-analysis' ? 'symptoms' : activeTab === 'report-comparison' ? 'comparison' : 'reports'}
            />
          ) : !patientsLoaded ? (
            <p role="status" className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-xs text-slate-400">
              Loading patients so this report or symptom analysis can be securely linked to a patient…
            </p>
          ) : patients.length > 0 ? (
            <p role="alert" className="rounded-xl border border-red-500/30 bg-red-950/20 p-4 text-xs text-red-100">
              {loadError || 'Patient records could not be selected.'} Return to the patient list and select a patient before continuing.
            </p>
          ) : (
            <div className="flex flex-col gap-3 rounded-xl border border-slate-700 bg-slate-900 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-400">
                {loadError || 'Add or select a patient before opening this section. Reports and symptom assessments must be linked to a patient record.'}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('add-patient')}
                className="shrink-0 rounded-lg border border-purple-400/50 px-3 py-2 text-xs font-semibold text-purple-200 hover:bg-purple-500/10"
              >
                Add patient
              </button>
            </div>
          )}
        </section>
      )}

      {activeTab === 'patient-detail' && currentPatient && (
        <div className="space-y-6">

          {/* Patient Header Bar */}
          <div className="p-5 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center space-x-4">
              <button
                onClick={() => setActiveTab('dashboard')}
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
                title="Back to Priority List"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-mono font-bold text-purple-400">
                    {currentPatient.patient_code}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                    Room: {currentPatient.bed_number}
                  </span>
                </div>
                <h2 className="text-2xl font-black text-white">
                  {currentPatient.name}
                </h2>
                <p className="text-xs text-slate-400">
                  {currentPatient.age} years old • {currentPatient.gender} • Admitted: {new Date(currentPatient.admission_date).toLocaleDateString()}
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-3">
              <div className="text-right">
                <div className="text-[10px] text-slate-400 uppercase font-mono">Admission Dept</div>
                <div className="text-xs font-bold text-slate-200">{currentPatient.department || 'MICU Bedside'}</div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('clinical-reports')}
                className="px-3 py-2 rounded-xl border border-purple-400/40 text-purple-200 font-bold text-xs hover:bg-purple-500/10 flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" />
                Clinical Report
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('report-comparison')}
                className="px-3 py-2 rounded-xl border border-purple-400/40 text-purple-200 font-bold text-xs hover:bg-purple-500/10 flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" />
                Compare Reports
              </button>
              <button
                onClick={() => {
                  // Jump down to update form
                  const elem = document.getElementById('update-vitals-section');
                  elem?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold text-xs shadow-lg cursor-pointer"
              >
                Update Vitals
              </button>
            </div>
          </div>

          {/* Current Sepsis Risk & Trajectory Card */}
          <div className="grid grid-cols-1 md:grid-cols-3 items-stretch gap-5">
            
            {/* Sepsis Risk Metric */}
            <div className={`min-w-0 overflow-hidden p-6 rounded-3xl border shadow-xl space-y-4 md:col-span-2 ${getTierColorClass(currentPatient.current_risk_tier)}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider">Current Sepsis Risk</span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-black uppercase ${getTierBadgeBg(currentPatient.current_risk_tier)}`}>
                  {currentPatient.current_risk_tier || 'Unscored'}
                </span>
              </div>
              <div className="min-w-0">
                <span className="block max-w-full truncate text-4xl sm:text-5xl lg:text-6xl font-black font-mono tabular-nums tracking-tight text-white">
                  {currentPatient.current_risk_score != null ? `${currentPatient.current_risk_score.toFixed(1)}%` : 'N/A'}
                </span>
                <span className="mt-1 block text-sm sm:text-base font-bold text-white/90">
                  {currentPatient.current_risk_tier?.toUpperCase() || 'UNSCORED'}
                </span>
              </div>

              {/* Trajectory comparison */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-3 pt-3 border-t border-white/10 text-xs">
                <div className="min-w-0">
                  <span className="text-white/70 block text-[11px]">Previous Risk</span>
                  <span className="block break-words font-mono font-bold tabular-nums text-white text-sm">{riskChange.previous == null ? 'N/A' : `${riskChange.previous.toFixed(1)}%`}</span>
                </div>
                <div className="min-w-0">
                  <span className="text-white/70 block text-[11px]">Current Risk</span>
                  <span className="block break-words font-mono font-bold tabular-nums text-white text-sm">{riskChange.current == null ? 'N/A' : `${riskChange.current.toFixed(1)}%`}</span>
                </div>
                <div className="min-w-0">
                  <span className="text-white/70 block text-[11px]">Change</span>
                  <span className={`block break-words font-mono font-bold tabular-nums text-sm ${riskChange.diff != null && riskChange.diff > 0 ? 'text-red-300' : 'text-slate-300'}`}>
                    {riskChange.diffStr}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-white/70 block text-[11px]">Status</span>
                  <span className="block break-words font-bold text-white text-sm">{currentPatient.condition_trend || 'Not available'}</span>
                </div>
              </div>
            </div>

            {/* Abnormal Findings Quick Card */}
            <div className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-3">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-400" />
                Reference-range display checks
              </h3>
              <p className="text-[11px] text-slate-400">
                Generic rules flag selected values for attention; they are not validated alerts, diagnoses, or treatment guidance.
              </p>

              {!latestHistEntry?.vitals ? (
                <div className="py-4 text-center text-xs text-slate-400">
                  No latest observation data is available.
                </div>
              ) : abnormalFindings.length === 0 ? (
                <div className="py-4 text-center text-xs text-emerald-400">
                  No entered values were flagged by these generic display checks.
                </div>
              ) : (
                <div className="space-y-1.5 pt-1">
                  {abnormalFindings.map((item, i) => (
                    <div key={i} className="flex items-center justify-between p-2 rounded-xl bg-slate-800/80 text-xs">
                      <span className="text-slate-300 font-medium">{item.label}</span>
                      <span className="font-mono font-bold text-rose-300">{item.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>

          {/* Current Vital Signs Cards */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              Current Vital Signs
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
              {/* HR */}
              {(() => {
                const hr = latestHistEntry?.vitals?.hr ?? 80;
                const abnormal = hr > 95 || hr < 60;
                return (
                  <div className={`p-4 rounded-2xl bg-slate-900/80 border ${abnormal ? 'border-rose-500/50 bg-rose-950/10' : 'border-slate-700/60'} shadow`}>
                    <div className="text-[11px] text-slate-400 font-medium">Heart Rate</div>
                    <div className="flex items-baseline space-x-1.5 mt-1">
                      <span className={`text-2xl font-black font-mono ${abnormal ? 'text-rose-400' : 'text-white'}`}>
                        {hr}
                      </span>
                      <span className="text-[11px] text-slate-400">bpm</span>
                      {hr > 95 && <span className="text-rose-400 font-bold text-sm">↑</span>}
                    </div>
                  </div>
                );
              })()}

              {/* BP */}
              {(() => {
                const sbp = latestHistEntry?.vitals?.sbp ?? 120;
                const dbp = latestHistEntry?.vitals?.dbp ?? 80;
                const abnormal = sbp < 90;
                return (
                  <div className={`p-4 rounded-2xl bg-slate-900/80 border ${abnormal ? 'border-rose-500/50 bg-rose-950/10' : 'border-slate-700/60'} shadow`}>
                    <div className="text-[11px] text-slate-400 font-medium">Blood Pressure</div>
                    <div className="flex items-baseline space-x-1.5 mt-1">
                      <span className={`text-2xl font-black font-mono ${abnormal ? 'text-rose-400' : 'text-white'}`}>
                        {sbp}/{dbp}
                      </span>
                      <span className="text-[11px] text-slate-400">mmHg</span>
                      {sbp < 90 && <span className="text-rose-400 font-bold text-sm">↓</span>}
                    </div>
                  </div>
                );
              })()}

              {/* MAP */}
              {(() => {
                const v = latestHistEntry?.vitals;
                const mapVal = Math.round(v?.map || ((v?.sbp || 120) + 2 * (v?.dbp || 80)) / 3);
                const abnormal = mapVal < 65;
                return (
                  <div className={`p-4 rounded-2xl bg-slate-900/80 border ${abnormal ? 'border-rose-500/50 bg-rose-950/10' : 'border-slate-700/60'} shadow`}>
                    <div className="text-[11px] text-slate-400 font-medium">MAP</div>
                    <div className="flex items-baseline space-x-1.5 mt-1">
                      <span className={`text-2xl font-black font-mono ${abnormal ? 'text-rose-400' : 'text-white'}`}>
                        {mapVal}
                      </span>
                      <span className="text-[11px] text-slate-400">mmHg</span>
                      {mapVal < 65 && <span className="text-rose-400 font-bold text-sm">↓</span>}
                    </div>
                  </div>
                );
              })()}

              {/* Resp Rate */}
              {(() => {
                const rr = latestHistEntry?.vitals?.resp_rate ?? 18;
                const abnormal = rr > 22 || rr < 12;
                return (
                  <div className={`p-4 rounded-2xl bg-slate-900/80 border ${abnormal ? 'border-rose-500/50 bg-rose-950/10' : 'border-slate-700/60'} shadow`}>
                    <div className="text-[11px] text-slate-400 font-medium">Resp. Rate</div>
                    <div className="flex items-baseline space-x-1.5 mt-1">
                      <span className={`text-2xl font-black font-mono ${abnormal ? 'text-rose-400' : 'text-white'}`}>
                        {rr}
                      </span>
                      <span className="text-[11px] text-slate-400">/min</span>
                      {rr > 22 && <span className="text-rose-400 font-bold text-sm">↑</span>}
                    </div>
                  </div>
                );
              })()}

              {/* Temperature */}
              {(() => {
                const temp = latestHistEntry?.vitals?.temp ?? 37.0;
                const abnormal = temp > 38.0 || temp < 36.0;
                return (
                  <div className={`p-4 rounded-2xl bg-slate-900/80 border ${abnormal ? 'border-rose-500/50 bg-rose-950/10' : 'border-slate-700/60'} shadow`}>
                    <div className="text-[11px] text-slate-400 font-medium">Temperature</div>
                    <div className="flex items-baseline space-x-1.5 mt-1">
                      <span className={`text-2xl font-black font-mono ${abnormal ? 'text-rose-400' : 'text-white'}`}>
                        {temp}
                      </span>
                      <span className="text-[11px] text-slate-400">°C</span>
                      {temp > 38.0 && <span className="text-rose-400 font-bold text-sm">↑</span>}
                    </div>
                  </div>
                );
              })()}

              {/* SpO2 */}
              {(() => {
                const spo2 = latestHistEntry?.vitals?.spo2 ?? 98;
                const abnormal = spo2 < 95;
                return (
                  <div className={`p-4 rounded-2xl bg-slate-900/80 border ${abnormal ? 'border-rose-500/50 bg-rose-950/10' : 'border-slate-700/60'} shadow`}>
                    <div className="text-[11px] text-slate-400 font-medium">SpO₂</div>
                    <div className="flex items-baseline space-x-1.5 mt-1">
                      <span className={`text-2xl font-black font-mono ${abnormal ? 'text-rose-400' : 'text-white'}`}>
                        {spo2}
                      </span>
                      <span className="text-[11px] text-slate-400">%</span>
                      {spo2 < 95 && <span className="text-rose-400 font-bold text-sm">↓</span>}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Patient Deterioration Monitor */}
          <div className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Activity className="w-4 h-4 text-rose-400" />
                  Patient Deterioration Monitor
                </h3>
                <p className="text-xs text-slate-400">
                  Compares latest bedside observation with previous baseline to identify acute physiological worsening.
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <span className="text-xs text-slate-400">Overall Condition:</span>
                <span className={`px-3 py-1 rounded-xl text-xs font-black uppercase ${
                  deteriorationData.status === 'Deteriorating' ? 'bg-rose-500 text-white animate-pulse' :
                  deteriorationData.status === 'Improving' ? 'bg-emerald-500 text-white' : 'bg-slate-700 text-slate-200'
                }`}>
                  {deteriorationData.status}
                </span>
              </div>
            </div>

            {deteriorationData.comparisons.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">
                Initial baseline recorded. Enter a second observation to enable direct deterioration tracking.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-1">
                {deteriorationData.comparisons.map((c, i) => (
                  <div
                    key={i}
                    className={`p-3.5 rounded-2xl bg-slate-800/80 border ${
                      c.isAbnormal ? 'border-rose-500/40 bg-rose-950/10' : 'border-slate-700'
                    }`}
                  >
                    <div className="text-[11px] text-slate-400 font-medium">{c.parameter}</div>
                    <div className="text-sm font-mono font-bold text-white mt-1">
                      {c.previous} &rarr; <span className={c.isAbnormal ? 'text-rose-400' : 'text-slate-200'}>{c.current}</span>
                    </div>
                    <div className="text-[11px] font-mono mt-1 flex items-center">
                      <span className={`font-semibold ${c.direction === 'up' ? 'text-rose-400' : c.direction === 'down' ? 'text-cyan-400' : 'text-slate-400'}`}>
                        {c.change} {c.direction === 'up' ? '↑' : c.direction === 'down' ? '↓' : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sepsis Risk Trend Graph & Vital Sign Trends */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Risk Trend Line Graph */}
            <div className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Activity className="w-4 h-4 text-purple-400" />
                  Sepsis Risk Trend Over Time
                </h3>
                <span className="text-[11px] text-slate-400 font-mono">
                  {currentPatient.condition_trend === 'Deteriorating' ? 'Increasing' : currentPatient.condition_trend === 'Improving' ? 'Decreasing' : currentPatient.condition_trend === 'Stable' ? 'Stable' : 'Not available'}
                </span>
              </div>

              <div className="h-56 w-full">
                {selectedPatientHistory.length === 0 ? (
                  <div className="flex h-full items-center justify-center rounded-xl border border-slate-700/60 bg-slate-900/40 px-4 text-center text-xs text-slate-400">
                    No sepsis predictions are recorded for this patient yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={selectedPatientHistory}
                      margin={{ top: 12, right: 12, left: 0, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.16)" />
                      <XAxis
                        dataKey="timestamp"
                        tickFormatter={(value: string) => value.split(',')[0]}
                        interval="preserveStartEnd"
                        minTickGap={24}
                        tick={{ fill: '#94A3B8', fontSize: 10 }}
                        tickLine={false}
                        axisLine={{ stroke: '#475569' }}
                      />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 25, 50, 75, 100]}
                        tickFormatter={(value: number) => `${value}%`}
                        width={48}
                        tick={{ fill: '#94A3B8', fontSize: 10 }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip
                        labelFormatter={(label) => `Recorded: ${label}`}
                        formatter={(value) => [`${Number(value).toFixed(1)}%`, 'Model output']}
                        contentStyle={{
                          backgroundColor: '#0B1220',
                          borderColor: '#64748B',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="risk_score"
                        name="Model output"
                        stroke="#C084FC"
                        strokeWidth={2.5}
                        dot={{ r: 3, fill: '#C084FC', strokeWidth: 0 }}
                        activeDot={{ r: 5, stroke: '#E9D5FF', strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
              <p className="text-[10px] leading-relaxed text-slate-500">
                Stored benchmark model output (0–100%), not a diagnosis or calibrated clinical risk.
              </p>
            </div>

            {/* Vital Signs Trend Quick View */}
            <div className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <HeartPulse className="w-4 h-4 text-cyan-400" />
                  Vital Sign Trends
                </h3>
                <div className="flex flex-wrap items-center justify-end gap-1">
                  {vitalTrendOptions.map(v => (
                    <button
                      key={v.key}
                      onClick={() => setSelectedVitalTrendKey(v.key)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                        selectedVitalTrendKey === v.key ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>{selectedVitalTrend.name}</span>
                <span>Unit: {selectedVitalTrend.unit}</span>
              </div>
              <div className="h-56 w-full">
                {vitalTrendData.length === 0 ? (
                  <div className="flex h-full items-center justify-center rounded-xl border border-slate-700/60 bg-slate-900/40 px-4 text-center text-xs text-slate-400">
                    {selectedPatientHistory.length === 0
                      ? 'No observations are recorded for this patient yet.'
                      : `No ${selectedVitalTrend.name.toLowerCase()} values are recorded in this patient history.`}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={vitalTrendData}
                      margin={{ top: 12, right: 12, left: 0, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.16)" />
                      <XAxis
                        dataKey="timestamp"
                        tickFormatter={(value: string) => value.split(',')[0]}
                        interval="preserveStartEnd"
                        minTickGap={24}
                        tick={{ fill: '#94A3B8', fontSize: 10 }}
                        tickLine={false}
                        axisLine={{ stroke: '#475569' }}
                      />
                      <YAxis
                        domain={['auto', 'auto']}
                        width={52}
                        tick={{ fill: '#94A3B8', fontSize: 10 }}
                        tickLine={false}
                        axisLine={false}
                        label={{
                          value: selectedVitalTrend.unit,
                          angle: -90,
                          position: 'insideLeft',
                          fill: '#94A3B8',
                          fontSize: 10,
                        }}
                      />
                      <Tooltip
                        labelFormatter={(label) => `Recorded: ${label}`}
                        formatter={(value) => [`${Number(value).toLocaleString()} ${selectedVitalTrend.unit}`, selectedVitalTrend.name]}
                        contentStyle={{
                          backgroundColor: '#0B1220',
                          borderColor: '#0891B2',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="value"
                        name={selectedVitalTrend.name}
                        stroke="#22D3EE"
                        strokeWidth={2.5}
                        dot={{ r: 3, fill: '#22D3EE', strokeWidth: 0 }}
                        activeDot={{ r: 5, stroke: '#CFFAFE', strokeWidth: 2 }}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

          </div>

          {/* Model Labs & SHAP Explanation */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Important Laboratory Results */}
            <div className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-3">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Droplets className="w-4 h-4 text-amber-400" />
                Important Model Laboratory Values
              </h3>
              <p className="text-[11px] text-slate-400">
                Only lab tests strictly required by the trained sepsis prediction model are displayed.
              </p>

              {(() => {
                const v = latestHistEntry?.vitals;
                const labs = [
                  { label: 'Serum Lactate', value: v?.lactate != null ? `${v.lactate} mmol/L` : 'Not recorded', abnormal: v?.lactate != null && v.lactate >= 2.0 },
                  { label: 'White Blood Cells (WBC)', value: v?.wbc != null ? `${v.wbc} x10³/µL` : 'Not recorded', abnormal: v?.wbc != null && v.wbc > 12.0 },
                  { label: 'Serum Creatinine', value: v?.creatinine != null ? `${v.creatinine} mg/dL` : 'Not recorded', abnormal: v?.creatinine != null && v.creatinine > 1.5 },
                  { label: 'Platelet Count', value: v?.platelets != null ? `${v.platelets} x10³/µL` : 'Not recorded', abnormal: v?.platelets != null && v.platelets < 150 },
                  { label: 'Total Bilirubin', value: v?.bilirubin !== undefined && v?.bilirubin !== null ? `${v.bilirubin} mg/dL` : 'Not recorded', abnormal: v?.bilirubin != null && v.bilirubin > 1.5 }
                ];

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    {labs.map((l, i) => (
                      <div key={i} className={`p-3 rounded-2xl bg-slate-800/80 border ${l.abnormal ? 'border-amber-500/50' : 'border-slate-700'}`}>
                        <div className="text-[11px] text-slate-400">{l.label}</div>
                        <div className={`text-base font-mono font-bold mt-1 ${l.abnormal ? 'text-amber-300' : 'text-white'}`}>
                          {l.value} {l.abnormal && '↑'}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* Why Is This Patient High Risk? */}
            <div className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-3">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 text-purple-400" />
                Model explanation (when available)
              </h3>
              <p className="text-[11px] text-slate-400">
                Model-derived explanations are shown only when available for the latest prediction.
              </p>

              <div className="p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700 space-y-2">
                <div className="text-xs font-semibold text-purple-300">
                  {riskChange.previous == null || riskChange.current == null
                    ? 'A comparison between two model predictions is not available.'
                    : `Prediction changed from ${riskChange.previous}% to ${riskChange.current}% between recorded observations.`}
                </div>
                <ul className="space-y-1.5 text-xs">
                  {(latestHistEntry?.shap_top_factors || []).slice(0, 5).map((factor, idx) => (
                    <li key={idx} className="flex items-start space-x-2 text-slate-200">
                      <span className="text-purple-400 font-bold">•</span>
                      <span>
                        <strong className="text-white">{factor.factor}</strong> &mdash; {factor.value}
                      </span>
                    </li>
                  ))}
                  {latestHistEntry?.shap_top_factors?.length ? null : (
                    <li className="text-slate-400">No model-derived explanation is available for this observation.</li>
                  )}
                </ul>
              </div>
            </div>

          </div>

          {/* Update Patient Data & Recalculate Risk */}
          <div id="update-vitals-section" className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-emerald-400" />
                  Update Patient Data
                </h3>
                <p className="text-xs text-slate-400">
                  Enter newly measured vital signs & labs to recalculate risk. Previous observations remain preserved in history.
                </p>
              </div>

              {updateSuccessMsg && (
                <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-xl border border-emerald-500/30">
                  {updateSuccessMsg}
                </span>
              )}
            </div>

            <form onSubmit={handleRecalculateRisk} className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-300 font-semibold mb-1">HR (bpm)</label>
                  <input
                    type="number"
                    value={updateVitalsForm.hr}
                    onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, hr: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 font-semibold mb-1">SBP (mmHg)</label>
                  <input
                    type="number"
                    value={updateVitalsForm.sbp}
                    onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, sbp: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 font-semibold mb-1">DBP (mmHg)</label>
                  <input
                    type="number"
                    value={updateVitalsForm.dbp}
                    onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, dbp: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 font-semibold mb-1">MAP [Auto]</label>
                  <input
                    type="number"
                    value={updateVitalsForm.map}
                    onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, map: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800/60 border border-cyan-500/40 text-xs text-cyan-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 font-semibold mb-1">RR (/min)</label>
                  <input
                    type="number"
                    value={updateVitalsForm.resp_rate}
                    onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, resp_rate: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 font-semibold mb-1">Temp (°C)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={updateVitalsForm.temp}
                    onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, temp: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 font-semibold mb-1">SpO₂ (%)</label>
                  <input
                    type="number"
                    value={updateVitalsForm.spo2}
                    onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, spo2: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 font-semibold mb-1">Lactate (mmol/L)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={updateVitalsForm.lactate}
                    onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, lactate: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 font-semibold mb-1">WBC (x10³/µL)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={updateVitalsForm.wbc}
                    onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, wbc: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 font-semibold mb-1">Creatinine (mg/dL)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={updateVitalsForm.creatinine}
                    onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, creatinine: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 font-semibold mb-1">Platelets</label>
                  <input
                    type="number"
                    value={updateVitalsForm.platelets}
                    onChange={(e) => setUpdateVitalsForm({ ...updateVitalsForm, platelets: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={isRecalculating}
                    className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg cursor-pointer transition-all disabled:opacity-50"
                  >
                    {isRecalculating ? 'Recalculating...' : 'Recalculate Risk'}
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Patient Monitoring History Timeline */}
          <div className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Clock className="w-4 h-4 text-purple-400" />
              Patient Monitoring History Timeline
            </h3>

            <div className="space-y-2 pt-1">
              {selectedPatientHistory.slice().reverse().map((h, idx) => (
                <div key={idx} className="p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center space-x-3">
                    <span className="text-xs font-mono font-bold text-cyan-300 min-w-[70px]">{h.timestamp}</span>
                    <span className="text-xs font-bold text-white">Risk: <strong className="font-mono text-sm">{h.risk_score}%</strong></span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${getTierBadgeBg(h.risk_tier)}`}>
                      {h.risk_tier}
                    </span>
                  </div>
                  {h.vitals && (
                    <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-x-3">
                      {h.vitals.hr && <span>HR: {h.vitals.hr} bpm</span>}
                      {h.vitals.resp_rate && <span>RR: {h.vitals.resp_rate}/min</span>}
                      {h.vitals.map && <span>MAP: {h.vitals.map} mmHg</span>}
                      {h.vitals.lactate && <span className="text-rose-300 font-bold">Lactate: {h.vitals.lactate}</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

        </div>
      )}

      {/* ── 6. TAB: ALERTS ── */}
      {activeTab === 'alerts' && (
        <div className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-700/60">
            <div>
              <h2 className="text-xl font-black text-white flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-400" />
                Bedside Sepsis Alarms & Acknowledgements
              </h2>
              <p className="text-xs text-slate-400">
                Generated only for clinically meaningful risk escalations or acute deterioration.
              </p>
            </div>

            {/* Severity Filter */}
            <div className="flex items-center space-x-2 bg-slate-800 p-1 rounded-xl border border-slate-700">
              {['All', 'Critical', 'High', 'Moderate'].map(s => (
                <button
                  key={s}
                  onClick={() => setAlertSeverityFilter(s)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    alertSeverityFilter === s ? 'bg-purple-600 text-white shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Alerts List */}
          <div className="space-y-3">
            {alerts
              .filter(a => alertSeverityFilter === 'All' || a.risk_level.toLowerCase() === alertSeverityFilter.toLowerCase())
              .map(alert => (
                <div
                  key={alert.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    alert.acknowledged
                      ? 'bg-slate-900/50 border-slate-800 opacity-70'
                      : alert.risk_level === 'Critical'
                        ? 'bg-rose-950/20 border-rose-500/40 shadow-lg'
                        : 'bg-slate-800/80 border-slate-700'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center space-x-2.5">
                      <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${getTierBadgeBg(alert.risk_level)}`}>
                        {alert.risk_level.toUpperCase()} ALERT
                      </span>
                      <span className="font-mono text-xs font-bold text-white">
                        {alert.patient_code} ({alert.patient_name})
                      </span>
                      <span className="text-xs text-slate-400 font-mono">
                        Room: {alert.room || 'ICU'}
                      </span>
                    </div>

                    <span className="text-[11px] text-slate-400 font-mono">
                      {new Date(alert.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  <p className="text-sm font-semibold text-white mt-2">
                    {alert.message}
                  </p>

                  {/* Possible Reasons */}
                  {alert.reasons && alert.reasons.length > 0 && (
                    <div className="mt-2 p-2.5 rounded-xl bg-slate-900/60 text-xs text-slate-300">
                      <span className="font-semibold text-slate-400">Possible Reason:</span>
                      <ul className="list-disc list-inside mt-0.5 space-y-0.5 pl-1">
                        {alert.reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Footer status & actions */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 mt-2 border-t border-slate-700/50">
                    <div className="text-xs">
                      {alert.acknowledged ? (
                        <div className="flex items-center space-x-2 text-emerald-400 font-medium">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            Acknowledged by <strong>{alert.acknowledged_by || 'Nurse'}</strong> at {alert.acknowledged_at || '12:30 PM'}
                            {alert.action_status && ` • Action: ${alert.action_status}`}
                          </span>
                        </div>
                      ) : (
                        <span className="text-rose-400 font-bold flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                          New Unacknowledged Alert
                        </span>
                      )}
                    </div>

                    <div className="flex items-center space-x-2 self-end sm:self-auto">
                      <button
                        onClick={() => handleViewPatient(alert.patient_id)}
                        className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-semibold text-xs cursor-pointer"
                      >
                        View Patient
                      </button>

                      {!alert.acknowledged && (
                        <button
                          onClick={() => handleOpenAcknowledge(alert.id)}
                          className="px-4 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs shadow-md cursor-pointer"
                        >
                          Acknowledge
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline Acknowledgement Form */}
                  {acknowledgingAlertId === alert.id && (
                    <div className="mt-3 p-3.5 rounded-xl bg-slate-900 border border-purple-500/40 space-y-2 animate-fade-in">
                      <label className="block text-xs font-bold text-purple-300">
                        Select Action Status to Confirm Response:
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <select
                          value={selectedActionStatus}
                          onChange={(e) => setSelectedActionStatus(e.target.value)}
                          className="flex-1 px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white focus:outline-none focus:border-purple-500"
                        >
                          <option value="Patient assessed">Patient assessed</option>
                          <option value="Physician notified">Physician notified</option>
                          <option value="Vitals rechecked">Vitals rechecked</option>
                          <option value="Monitoring increased">Monitoring increased</option>
                          <option value="Patient already under treatment">Patient already under treatment</option>
                          <option value="Other">Other</option>
                        </select>
                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => handleConfirmAcknowledge(alert.id)}
                            className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer"
                          >
                            Confirm Acknowledge
                          </button>
                          <button
                            onClick={() => setAcknowledgingAlertId(null)}
                            className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-400 text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                </div>
              ))}
          </div>
        </div>
      )}

      {/* ── 7. TAB: TASKS ── */}
      {activeTab === 'tasks' && (
        <div className="space-y-6">
          
          <div className="p-6 rounded-3xl bg-[#0F172A]/90 border border-slate-700/60 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-700/60">
              <div>
                <h2 className="text-xl font-black text-white flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-cyan-400" />
                  Nursing Tasks
                </h2>
                <p className="text-xs text-slate-400">
                  Track bedside actions: vital rechecks, assessments, physician notices, and repeat lab reviews.
                </p>
              </div>

              <button
                onClick={() => setShowNewTaskModal(true)}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs flex items-center space-x-1.5 shadow-md cursor-pointer self-start sm:self-auto"
              >
                <Plus className="w-4 h-4" />
                <span>+ Add Bedside Task</span>
              </button>
            </div>

            {/* Pending Tasks */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
                Pending Tasks ({pendingTasks.length})
              </h3>

              {pendingTasks.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 bg-slate-900/50 rounded-2xl border border-slate-800">
                  No pending bedside tasks. All actions up to date.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pendingTasks.map(task => (
                    <div
                      key={task.id}
                      className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="font-mono text-xs font-bold text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                            {task.room}
                          </span>
                          <span className="text-xs font-bold text-white">
                            {task.patient_name}
                          </span>
                          <span className="text-[11px] text-amber-400 font-mono font-semibold">
                            Due: {task.due_time}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200">{task.task}</p>
                      </div>

                      <button
                        onClick={() => handleCompleteTask(task.id)}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 text-white text-xs font-bold shadow-md cursor-pointer transition-all self-end sm:self-auto"
                      >
                        Mark Complete
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Completed Tasks */}
            <div className="space-y-3 pt-4 border-t border-slate-700/60">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Completed Tasks ({completedTasks.length})
              </h3>

              {completedTasks.length === 0 ? (
                <p className="text-xs text-slate-500">No completed tasks recorded yet today.</p>
              ) : (
                <div className="space-y-2">
                  {completedTasks.slice(0, 5).map(task => (
                    <div
                      key={task.id}
                      className="p-3 rounded-2xl bg-slate-900/50 border border-slate-800 text-xs flex items-center justify-between opacity-80"
                    >
                      <div className="flex items-center space-x-2 text-slate-400">
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span className="line-through text-slate-300">{task.task}</span>
                        <span>({task.patient_name} • {task.room})</span>
                      </div>
                      <span className="text-[11px] text-slate-500 font-mono">
                        Completed by {task.completed_by || 'Nurse'} at {task.completed_at || '12:00 PM'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>

          {/* Add Bedside Task Modal */}
          {showNewTaskModal && (
            <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="max-w-md w-full rounded-3xl bg-[#0F172A] border border-slate-700 p-6 shadow-2xl space-y-4 animate-scale-in">
                <div className="flex items-center justify-between pb-2 border-b border-slate-700">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Plus className="w-4 h-4 text-cyan-400" />
                    Create Bedside Nursing Task
                  </h3>
                  <button
                    onClick={() => setShowNewTaskModal(false)}
                    className="text-xs text-slate-400 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>

                <form onSubmit={handleCreateTaskSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Assign to Patient</label>
                    <select
                      value={newTaskInput.patient_id}
                      onChange={(e) => setNewTaskInput({ ...newTaskInput, patient_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white focus:outline-none"
                    >
                      {patients.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.bed_number} &mdash; {p.patient_code} ({p.name})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Task Description</label>
                    <input
                      type="text"
                      value={newTaskInput.task}
                      onChange={(e) => setNewTaskInput({ ...newTaskInput, task: e.target.value })}
                      placeholder="e.g. Recheck vitals & SpO2 in 20 mins"
                      className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white focus:outline-none"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">Due Time</label>
                      <input
                        type="text"
                        value={newTaskInput.due_time}
                        onChange={(e) => setNewTaskInput({ ...newTaskInput, due_time: e.target.value })}
                        placeholder="e.g. 01:45 PM"
                        className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white font-mono focus:outline-none"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">Priority</label>
                      <select
                        value={newTaskInput.priority}
                        onChange={(e: any) => setNewTaskInput({ ...newTaskInput, priority: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white focus:outline-none"
                      >
                        <option value="critical">Critical</option>
                        <option value="high">High</option>
                        <option value="moderate">Moderate</option>
                        <option value="normal">Normal</option>
                      </select>
                    </div>
                  </div>

                  <div className="pt-2 flex items-center justify-end space-x-2">
                    <button
                      type="button"
                      onClick={() => setShowNewTaskModal(false)}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 text-xs text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs cursor-pointer shadow"
                    >
                      Add Task
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

        </div>
      )}

    </div>
  );
};

export default NurseDashboard;
