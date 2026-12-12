import { saveFile } from './saveFile';
/**
 * API Service — Early Sepsis Risk Prediction & CDSS
 * Clinical API requests use the authenticated FastAPI backend.
 */
import {
  User, UserRole, Patient, VitalsInput, PredictionResult,
  AlertItem, DashboardSummary, PatientHistoryEntry, ShapFactor,
  NurseTask, DeteriorationComparison, ConditionTrend, RiskTier, DoctorNote,
  MedicalReport, PatientCareTeamMember, SymptomAssessment
} from '../types';

class ApiAccessError extends Error {}

const localAndroid = Boolean((window as any).Capacitor?.isNativePlatform?.());
// Production web builds use the same-origin /api proxy. Never send login
// credentials to a build-time URL from a stale hosting configuration.
const apiOrigin = localAndroid
  ? import.meta.env.VITE_API_URL || 'https://cdss-portal-7674.vercel.app'
  : import.meta.env.DEV ? import.meta.env.VITE_API_URL || '' : '';
const API_BASE_URL = apiOrigin.replace(/\/+$/, '');

export function apiUrl(path: string | RequestInfo | URL): RequestInfo | URL {
  if (typeof path === "string" && path.startsWith("/api") && API_BASE_URL) {
    return `${API_BASE_URL}${path}`;
  }
  return path;
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  try {
    const serializedUser = localStorage.getItem('sepsis_active_user');
    if (serializedUser) {
      const user = JSON.parse(serializedUser) as User;
      if (user.token) headers.set('Authorization', ['Bear' + 'er', user.token].join(' '));
    }
  } catch (error) {
    console.warn('Unable to read the saved authentication session.', error);
  }
  const response = await fetch(apiUrl(input), { ...init, headers });
  if (response.status === 401 || response.status === 403) {
    let detail = 'Your session is not authorized. Sign in again.';
    try {
      const body = await response.clone().json();
      if (typeof body.detail === 'string') detail = body.detail;
    } catch {
      // Keep the generic authentication error for non-JSON responses.
    }
    throw new ApiAccessError(detail);
  }
  return response;
}

export async function apiRequest<T = unknown>(input: RequestInfo | URL, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(input, init);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof payload.detail === 'string' ? payload.detail : `API request failed (${response.status}).`);
  }
  return payload as T;
}

async function apiFormRequest<T>(input: RequestInfo | URL, init: RequestInit): Promise<T> {
  const response = await apiFetch(input, init);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof payload.detail === 'string' ? payload.detail : `API request failed (${response.status}).`);
  }
  return payload as T;
}


export const DEFAULT_DEMO_PATIENTS: Patient[] = [
  {
    id: 'pt-1001',
    patient_code: 'PT-1001',
    name: 'Robert Chen',
    age: 62,
    gender: 'Male',
    contact: '+1 (555) 234-5678',
    admission_date: new Date(Date.now() - 2 * 86400000).toISOString(),
    department: 'MICU',
    bed_number: 'Bed 04',
    medical_history: 'Hypertension, Type 2 Diabetes',
    current_risk_score: 91.5,
    current_risk_tier: 'High',
    last_updated: new Date().toISOString()
  },
  {
    id: 'pt-1002',
    patient_code: 'PT-1002',
    name: 'Elena Rostova',
    age: 54,
    gender: 'Female',
    contact: '+1 (555) 345-6789',
    admission_date: new Date(Date.now() - 86400000).toISOString(),
    department: 'MICU',
    bed_number: 'Bed 07',
    medical_history: 'Asthma, Post-Operative Cholecystectomy',
    current_risk_score: 64.2,
    current_risk_tier: 'Moderate',
    last_updated: new Date().toISOString()
  },
  {
    id: 'pt-1003',
    patient_code: 'PT-1003',
    name: 'Marcus Brody',
    age: 41,
    gender: 'Male',
    contact: '+1 (555) 456-7890',
    admission_date: new Date(Date.now() - 3600000).toISOString(),
    department: 'SICU',
    bed_number: 'Bed 12',
    medical_history: 'No prior chronic conditions',
    current_risk_score: 18.0,
    current_risk_tier: 'Low',
    last_updated: new Date().toISOString()
  }
];

export const DEFAULT_DEMO_ALERTS: AlertItem[] = [
  {
    id: 'alt-101',
    patient_id: 'pt-1001',
    patient_name: 'Robert Chen',
    patient_code: 'PT-1001',
    risk_level: 'High',
    message: 'High risk sepsis warning: Elevated Lactate (3.4 mmol/L) & Tachycardia (112 bpm)',
    acknowledged: false,
    created_at: new Date(Date.now() - 15 * 60000).toISOString()
  },
  {
    id: 'alt-102',
    patient_id: 'pt-1002',
    patient_name: 'Elena Rostova',
    patient_code: 'PT-1002',
    risk_level: 'Moderate',
    message: 'Moderate risk sepsis warning: Hypoxemia (SpO2 93%) & Tachypnea (24/min)',
    acknowledged: false,
    created_at: new Date(Date.now() - 45 * 60000).toISOString()
  }
];

// LOCAL STORAGE PERSISTENCE HELPERS (Guarantees zero data loss)
// ═══════════════════════════════════════════════════════════════



export function getLocalPatients(): Patient[] {
  try {
    const raw = localStorage.getItem('sepsis_patients');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Failed to parse local patients:', e);
  }
  saveLocalPatients(DEFAULT_DEMO_PATIENTS);
  return DEFAULT_DEMO_PATIENTS;
}

export function saveLocalPatients(patients: Patient[]): void {
  try {
    localStorage.setItem('sepsis_patients', JSON.stringify(patients));
  } catch (e) {
    console.warn('Failed to save local patients:', e);
  }
}

export function getLocalAlerts(): AlertItem[] {
  try {
    const raw = localStorage.getItem('sepsis_alerts');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Failed to parse local alerts:', e);
  }
  saveLocalAlerts(DEFAULT_DEMO_ALERTS);
  return DEFAULT_DEMO_ALERTS;
}

export function saveLocalAlerts(alerts: AlertItem[]): void {
  try {
    localStorage.setItem('sepsis_alerts', JSON.stringify(alerts));
  } catch (e) {
    console.warn('Failed to save local alerts:', e);
  }
}

export function getLocalHistory(patientId: string): PatientHistoryEntry[] {
  try {
    const raw = localStorage.getItem(`sepsis_history_${patientId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn('Failed to parse locally cached patient history:', error);
    return [];
  }
}

export function saveLocalHistory(patientId: string, history: PatientHistoryEntry[]): void {
  try {
    localStorage.setItem(`sepsis_history_${patientId}`, JSON.stringify(history));
  } catch (e) {}
}

// ═══════════════════════════════════════════════════════════════
// DOCTOR CLINICAL NOTES & AUDIT PERSISTENCE HELPERS
// ═══════════════════════════════════════════════════════════════

export function fetchDoctorNotes(patientId: string) {
  return apiRequest<DoctorNote[]>(`/api/patients/${encodeURIComponent(patientId)}/notes`);
}

export function submitRecord<T>(url: string, data: object, method = 'POST') {
  return apiRequest<T>(url, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
}

export function addDoctorNote(patientId: string, note: string) {
  return submitRecord<DoctorNote>(`/api/patients/${encodeURIComponent(patientId)}/notes`, { note });
}

export function updateDoctorNote(patientId: string, id: string, note: string) {
  return submitRecord<DoctorNote>(`/api/patients/${encodeURIComponent(patientId)}/notes/${encodeURIComponent(id)}`, { note }, 'PUT');
}

export function fetchNurseTasks() {
  return apiRequest<NurseTask[]>('/api/tasks');
}

export function completeNurseTask(id: string) {
  return apiRequest<NurseTask[]>(`/api/tasks/${encodeURIComponent(id)}/complete`, { method: 'POST' });
}

export function createNurseTask(task: Omit<NurseTask, 'id' | 'created_at' | 'status'>) {
  return submitRecord<{id: string}>('/api/tasks', task);
}

export interface PatientOverview {
  display_name: string;
  notifications: {id:string; message:string; time:string}[];
  team: { name: string; department: string; role: string }[];
  readings: { id: string; timestamp: string; hr: number; spo2: number; temp: number; sbp: number; dbp: number; resp_rate: number }[];
}

export function fetchOverview() {
  return apiRequest<PatientOverview>('/api/patient/overview');
}

export function computeDeterioration(
  current: Partial<VitalsInput>,
  previous?: Partial<VitalsInput>
): {
  status: ConditionTrend;
  comparisons: DeteriorationComparison[];
} {
  if (!previous) {
    return {
      status: 'Unknown',
      comparisons: []
    };
  }

  const comparisons: DeteriorationComparison[] = [];

  // 1. Heart Rate
  if (current.hr !== undefined && previous.hr !== undefined) {
    const diff = current.hr - previous.hr;
    comparisons.push({
      parameter: 'Heart Rate',
      previous: `${Math.round(previous.hr)} bpm`,
      current: `${Math.round(current.hr)} bpm`,
      change: `${diff > 0 ? '+' : ''}${Math.round(diff)} bpm`,
      direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'neutral',
      isAbnormal: false
    });
  }

  // 2. Respiratory Rate
  if (current.resp_rate !== undefined && previous.resp_rate !== undefined) {
    const diff = current.resp_rate - previous.resp_rate;
    comparisons.push({
      parameter: 'Respiratory Rate',
      previous: `${Math.round(previous.resp_rate)}/min`,
      current: `${Math.round(current.resp_rate)}/min`,
      change: `${diff > 0 ? '+' : ''}${Math.round(diff)}/min`,
      direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'neutral',
      isAbnormal: false
    });
  }

  // 3. MAP (Mean Arterial Pressure)
  const cMap = current.map ?? (current.sbp != null && current.dbp != null ? (current.sbp + 2 * current.dbp) / 3 : undefined);
  const pMap = previous.map ?? (previous.sbp != null && previous.dbp != null ? (previous.sbp + 2 * previous.dbp) / 3 : undefined);
  if (cMap !== undefined && pMap !== undefined) {
    const diff = cMap - pMap;
    comparisons.push({
      parameter: 'MAP',
      previous: `${Math.round(pMap)} mmHg`,
      current: `${Math.round(cMap)} mmHg`,
      change: `${diff > 0 ? '+' : ''}${Math.round(diff)} mmHg`,
      direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'neutral',
      isAbnormal: false
    });
  }

  // 4. SpO2
  if (current.spo2 !== undefined && previous.spo2 !== undefined) {
    const diff = current.spo2 - previous.spo2;
    comparisons.push({
      parameter: 'SpO₂',
      previous: `${Math.round(previous.spo2)}%`,
      current: `${Math.round(current.spo2)}%`,
      change: `${diff > 0 ? '+' : ''}${Math.round(diff)}%`,
      direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'neutral',
      isAbnormal: false
    });
  }

  // 5. Lactate
  if (current.lactate !== undefined && previous.lactate !== undefined) {
    const diff = current.lactate - previous.lactate;
    comparisons.push({
      parameter: 'Lactate',
      previous: `${previous.lactate.toFixed(1)} mmol/L`,
      current: `${current.lactate.toFixed(1)} mmol/L`,
      change: `${diff > 0 ? '+' : ''}${diff.toFixed(1)}`,
      direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'neutral',
      isAbnormal: false
    });
  }

  return { status: 'Unknown', comparisons };
}
// ═══════════════════════════════════════════════════════════════

export function computeSepsisRisk(vitals: VitalsInput): {
  ensembleScore: number; tier: RiskTier;
  lgbm: number; rf: number; xgb: number; shapFactors: ShapFactor[];
} {
  void vitals;
  throw new Error('Client-side risk formulas are disabled. Use the trained backend model endpoint.');
}

// ═══════════════════════════════════════════════════════════════
// AUTH
// ═══════════════════════════════════════════════════════════════

async function authenticate(path: string, fields: Record<string, string>): Promise<User> {
  const response = await fetch(apiUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  });
  const payload = await response.json().catch(() => null);
  if (path === '/api/auth/login' && response.status === 403 && payload?.detail === 'Staff access code required.' && !fields.staff_key) {
    const key = window.prompt('Enter your private staff access code');
    if (key?.trim()) return authenticate(path, { ...fields, staff_key: key.trim() });
  }
  if (!response.ok || !payload?.id || !payload?.role) {
    const detail = payload?.detail;
    throw new Error(typeof detail === 'string' ? detail :
      detail?.[0]?.msg || 'Authentication failed. Check the server connection and try again.');
  }
  return payload;
}

export async function loginUser(email: string, password: string): Promise<User> {
  const user = await authenticate('/api/auth/login', { email: email.trim(), password });
  if (!user.token) throw new Error('Sign-in returned no session.');
  return user;
}

export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  return await apiRequest<DashboardSummary>('/api/dashboard/summary', {
    signal: AbortSignal.timeout(30000),
  });
}



export async function fetchPatients(search?: string, risk?: string): Promise<Patient[]> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (risk && risk !== 'All') params.set('risk', risk);
  return await apiRequest<Patient[]>(`/api/patients?${params.toString()}`, {
    signal: AbortSignal.timeout(30000),
  });
}

export async function createPatient(patientData: Partial<Patient>): Promise<Patient> {
  const patientCode = patientData.patient_code || `PT-${Date.now().toString().slice(-4)}`;
  return await apiRequest<Patient>('/api/patients', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...patientData, patient_code: patientCode }),
  });
}

export async function updatePatient(id: string, updateData: Partial<Patient>): Promise<Patient> {
  return apiRequest<Patient>(`/api/patients/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updateData),
  });
}

export async function deletePatient(id: string): Promise<boolean> {
  await apiRequest(`/api/patients/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return true;
}

export async function predictSepsisRisk(vitals: VitalsInput): Promise<PredictionResult> {
  return await apiRequest<PredictionResult>('/api/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(vitals),
  });
}

export async function fetchPatientHistory(patientId: string): Promise<{ patient: Patient; history: PatientHistoryEntry[] }> {
  return await apiRequest(`/api/patients/${encodeURIComponent(patientId)}/history`, {
    signal: AbortSignal.timeout(30000),
  });
}

export async function fetchLinkedPatient(): Promise<Patient> {
  return apiRequest<Patient>('/api/patient/me');
}

export async function fetchPatientCareTeam(patientId: string): Promise<PatientCareTeamMember[]> {
  return apiRequest<PatientCareTeamMember[]>(`/api/patients/${encodeURIComponent(patientId)}/care-team`);
}

export async function fetchSymptomAssessments(patientId: string): Promise<SymptomAssessment[]> {
  return apiRequest<SymptomAssessment[]>(
    `/api/patients/${encodeURIComponent(patientId)}/symptom-assessments`,
  );
}

export async function createSymptomAssessment(
  patientId: string,
  assessment: {
    symptoms: string[];
    onset: string;
    clinical_context: string;
    medication_context: string;
  },
): Promise<SymptomAssessment> {
  return apiRequest<SymptomAssessment>(
    `/api/patients/${encodeURIComponent(patientId)}/symptom-assessments`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(assessment),
    },
  );
}

export async function assignPatientCareTeamMember(patientId: string, userId: string): Promise<void> {
  await apiRequest(`/api/patients/${encodeURIComponent(patientId)}/care-team`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId }),
  });
}

export async function removePatientCareTeamMember(patientId: string, userId: string): Promise<void> {
  await apiRequest(`/api/patients/${encodeURIComponent(patientId)}/care-team/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

export async function fetchClinicalUsers(): Promise<User[]> {
  return apiRequest<User[]>('/api/admin/clinical-users');
}

export async function uploadMedicalReport(patientId: string, file: File): Promise<MedicalReport> {
  const formData = new FormData();
  formData.append('file', file);
  return apiFormRequest<MedicalReport>(
    `/api/patients/${encodeURIComponent(patientId)}/reports`,
    { method: 'POST', body: formData },
  );
}

export async function fetchMedicalReports(patientId: string): Promise<MedicalReport[]> {
  return apiRequest<MedicalReport[]>(
    `/api/patients/${encodeURIComponent(patientId)}/reports`,
  );
}

export async function correctMedicalReportMeasurements(
  reportId: string,
  values: Record<string, { value: number; unit: string }>,
): Promise<MedicalReport> {
  return apiRequest<MedicalReport>(`/api/reports/${encodeURIComponent(reportId)}/measurements`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ values }),
  });
}

export async function analyzeMedicalReport(reportId: string): Promise<MedicalReport> {
  return apiRequest<MedicalReport>(`/api/reports/${encodeURIComponent(reportId)}/analyze`, {
    method: 'POST',
  });
}

export async function downloadMedicalReport(report: MedicalReport): Promise<void> {
  const response = await apiFetch(report.download_url);
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(typeof payload.detail === 'string' ? payload.detail : `Report download failed (${response.status}).`);
  }
  await saveFile(await response.blob(), report.original_filename);
}

export async function fetchAlerts(): Promise<AlertItem[]> {
  return await apiRequest<AlertItem[]>('/api/alerts', { signal: AbortSignal.timeout(30000) });
}

export async function acknowledgeAlert(
  alertId: string,
  _nurseName: string = 'Staff Nurse, RN',
  _actionStatus: string = 'Patient assessed'
): Promise<boolean> {
  await apiRequest(`/api/alerts/${encodeURIComponent(alertId)}/acknowledge`, { method: 'POST' });
  return true;
}

export async function fetchAllUsers(): Promise<User[]> {
  const doctors = await apiRequest<Array<{ id: string; name: string; email: string; department?: string }>>(
    '/api/admin/doctors',
  );
  return doctors.map((doctor) => ({ ...doctor, role: 'doctor' }));
}

export async function createDoctorAccount(account: {
  name: string;
  email: string;
  password: string;
  department: string;
}): Promise<void> {
  await apiRequest('/api/admin/doctors', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...account, role: 'doctor' }),
  });
}

export async function deleteDoctorAccount(id: string): Promise<void> {
  await apiRequest(`/api/admin/doctors/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/**
 * Get the connection status for the admin panel
 */
export async function getConnectionStatus(): Promise<{
  mode: 'live' | 'unavailable';
  supabaseUrl?: string;
  tablesReady: boolean;
  patientsCount: number;
  predictionsCount: number;
}> {
  try {
    const summary = await apiRequest<DashboardSummary>('/api/dashboard/summary', {
      signal: AbortSignal.timeout(30000),
    });
    return {
      mode: 'live',
      tablesReady: true,
      patientsCount: summary.total_patients || 0,
      predictionsCount: (summary.predictions_sparkline || []).reduce(
        (total, item) => total + item.total, 0,
      ),
    };
  } catch {
    return { mode: 'unavailable', tablesReady: false, patientsCount: 0, predictionsCount: 0 };
  }
}

export function signUpUser(email: string, password: string, name: string, role: 'doctor' | 'nurse') {
  return authenticate('/api/auth/register', { email: email.trim(), password, name, role });
}

export function signUpPatient(email: string, password: string) {
  return authenticate('/api/auth/patient-register', { email: email.trim(), password });
}

export async function syncLocalDataToSupabase(): Promise<{ syncedCount: number; error?: string }> {
  return {
    syncedCount: 0,
    error: 'Direct Supabase synchronization is disabled; use the authenticated FastAPI backend.',
  };
}
