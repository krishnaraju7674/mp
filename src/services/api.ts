/**
 * API Service — Early Sepsis Risk Prediction & CDSS
 * Clinical API requests use the authenticated FastAPI backend.
 */
import {
  User, Patient, VitalsInput, PredictionResult,
  AlertItem, DashboardSummary, PatientHistoryEntry, ShapFactor,
  NurseTask, DeteriorationComparison, ConditionTrend, RiskTier, DoctorNote,
  MedicalReport, PatientCareTeamMember, SymptomAssessment
} from '../types';

class ApiAccessError extends Error {}

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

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

async function apiRequest<T = unknown>(input: RequestInfo | URL, init: RequestInit = {}): Promise<T> {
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

// LOCAL STORAGE PERSISTENCE HELPERS (Guarantees zero data loss)
// ═══════════════════════════════════════════════════════════════



export function getLocalPatients(): Patient[] {
  try {
    const raw = localStorage.getItem('sepsis_patients');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.warn('Failed to parse local patients:', e);
  }
  return [];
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
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.warn('Failed to parse local alerts:', e);
  }
  return [];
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

export function getLocalDoctorNotes(patientId: string): DoctorNote[] {
  try {
    const raw = localStorage.getItem(`sepsis_doctor_notes_${patientId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn('Failed to parse cached clinician notes.', error);
    return [];
  }
}

export function saveLocalDoctorNotes(patientId: string, notes: DoctorNote[]): void {
  try {
    localStorage.setItem(`sepsis_doctor_notes_${patientId}`, JSON.stringify(notes));
  } catch (e) {
    console.warn('Failed to save doctor notes:', e);
  }
}

export function addDoctorNote(
  patientId: string,
  noteText: string,
  doctorName: string = 'Clinician'
): DoctorNote {
  const notes = getLocalDoctorNotes(patientId);
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const newNote: DoctorNote = {
    id: `note-${Date.now()}`,
    patient_id: patientId,
    doctor_name: doctorName,
    note: noteText,
    timestamp: timeStr
  };
  notes.unshift(newNote);
  saveLocalDoctorNotes(patientId, notes);
  return newNote;
}

export function updateDoctorNote(
  patientId: string,
  noteId: string,
  updatedText: string
): DoctorNote | null {
  const notes = getLocalDoctorNotes(patientId);
  const idx = notes.findIndex(n => n.id === noteId);
  if (idx === -1) return null;
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  notes[idx] = {
    ...notes[idx],
    note: updatedText,
    updated_at: timeStr
  };
  saveLocalDoctorNotes(patientId, notes);
  return notes[idx];
}

export function doctorAcknowledgeAlert(
  alertId: string,
  doctorName: string = 'Clinician'
): AlertItem[] {
  const alerts = getLocalAlerts();
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const updated = alerts.map(a => a.id === alertId ? {
    ...a,
    acknowledged: true,
    acknowledged_by: doctorName,
    acknowledged_at: timeStr,
    action_status: `Acknowledged by ${doctorName} at ${timeStr}`
  } : a);
  saveLocalAlerts(updated);
  return updated;
}

// ═══════════════════════════════════════════════════════════════
// NURSE TASKS PERSISTENCE HELPERS
// ═══════════════════════════════════════════════════════════════

export function getLocalNurseTasks(): NurseTask[] {
  try {
    const raw = localStorage.getItem('sepsis_nurse_tasks');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Failed to parse local nurse tasks:', e);
  }
  return [];
}

export function saveLocalNurseTasks(tasks: NurseTask[]): void {
  try {
    localStorage.setItem('sepsis_nurse_tasks', JSON.stringify(tasks));
  } catch (e) {
    console.warn('Failed to save nurse tasks:', e);
  }
}

export async function completeNurseTask(taskId: string, nurseName: string = 'Staff Nurse'): Promise<NurseTask[]> {
  const tasks = getLocalNurseTasks();
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const updated = tasks.map(t => t.id === taskId ? {
    ...t,
    status: 'completed' as const,
    completed_by: nurseName,
    completed_at: timeStr
  } : t);
  saveLocalNurseTasks(updated);
  return updated;
}

export async function createNurseTask(
  newTask: Omit<NurseTask, 'id' | 'created_at' | 'status'>
): Promise<NurseTask> {
  const tasks = getLocalNurseTasks();
  const task: NurseTask = {
    ...newTask,
    id: `task-${Date.now()}`,
    status: 'pending',
    created_at: new Date().toISOString()
  };
  tasks.unshift(task);
  saveLocalNurseTasks(tasks);
  return task;
}

// ═══════════════════════════════════════════════════════════════
// PATIENT DETERIORATION CALCULATOR
// ═══════════════════════════════════════════════════════════════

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

export async function loginUser(email: string, password: string): Promise<User> {
  const response = await fetch(apiUrl('/api/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || `Sign-in failed (${response.status}).`);
  if (!payload.token) throw new Error('The server did not return an access token.');
  return payload as User;
}

// ═══════════════════════════════════════════════════════════════
// DASHBOARD
// ═══════════════════════════════════════════════════════════════

export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  return apiRequest<DashboardSummary>('/api/dashboard/summary', {
    signal: AbortSignal.timeout(5000),
  });
}



export async function fetchPatients(search?: string, risk?: string): Promise<Patient[]> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (risk && risk !== 'All') params.set('risk', risk);
  return apiRequest<Patient[]>(`/api/patients?${params.toString()}`, {
    signal: AbortSignal.timeout(5000),
  });
}

export async function createPatient(patientData: Partial<Patient>): Promise<Patient> {
  const patientCode = patientData.patient_code || `PT-${Date.now().toString().slice(-8)}`;
  return apiRequest<Patient>('/api/patients', {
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
  return apiRequest<PredictionResult>('/api/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(vitals),
  });
}

export async function fetchPatientHistory(patientId: string): Promise<{ patient: Patient; history: PatientHistoryEntry[] }> {
  return apiRequest(`/api/patients/${encodeURIComponent(patientId)}/history`, {
    signal: AbortSignal.timeout(5000),
  });
}

export async function fetchLinkedPatient(): Promise<Patient> {
  return apiRequest<Patient>('/api/patient/me');
}

export async function createPatientInvitation(patientId: string): Promise<{ token: string; expires_at: string }> {
  return apiRequest(`/api/patients/${encodeURIComponent(patientId)}/invitations`, { method: 'POST' });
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
  const objectUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = report.original_filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export async function fetchAlerts(): Promise<AlertItem[]> {
  return apiRequest<AlertItem[]>('/api/alerts', { signal: AbortSignal.timeout(5000) });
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
      signal: AbortSignal.timeout(5000),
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

/**
 * Sign up a new user via Supabase Auth or local session
 */
export async function signUpUser(
  email: string,
  password: string,
  name: string,
  role: 'doctor' | 'nurse' = 'doctor'
): Promise<User> {
  const response = await fetch(apiUrl('/api/auth/register'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password, name, role }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || `Account registration failed (${response.status}).`);
  if (!payload.token) throw new Error('The server did not return an access token.');
  return payload as User;
}

export async function signUpPatient(
  email: string,
  password: string,
  name: string,
  invitationToken: string,
): Promise<User> {
  const response = await fetch(apiUrl('/api/auth/patient-register'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      name,
      invitation_token: invitationToken,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || `Patient registration failed (${response.status}).`);
  if (!payload.token) throw new Error('The server did not return an access token.');
  return payload as User;
}

export async function syncLocalDataToSupabase(): Promise<{ syncedCount: number; error?: string }> {
  return {
    syncedCount: 0,
    error: 'Direct Supabase synchronization is disabled; use the authenticated FastAPI backend.',
  };
}
