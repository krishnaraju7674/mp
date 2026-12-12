import { AccountManagement } from './CareUpdates';
import React, { useState, useEffect } from 'react';
import { UserPlus, Trash2, Database, Users, Wifi, WifiOff, Server, HardDrive, Activity, HeartPulse } from 'lucide-react';
import {
  assignPatientCareTeamMember,
  createDoctorAccount,
  deleteDoctorAccount,
  fetchAllUsers,
  fetchClinicalUsers,
  fetchPatientCareTeam,
  fetchPatients,
  getConnectionStatus,
  removePatientCareTeamMember,
} from '../services/api';
import { Patient, PatientCareTeamMember, User } from '../types';

export const AdminModule: React.FC = () => {
  const [revision, setRevision] = useState(0);
  const [doctors, setDoctors] = useState<User[]>([]);
  const [showAddDoctor, setShowAddDoctor] = useState(false);
  const [newDoc, setNewDoc] = useState({ name: '', email: '', password: '', department: 'ICU / Critical Care' });
  const [error, setError] = useState('');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [clinicalUsers, setClinicalUsers] = useState<User[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [careTeam, setCareTeam] = useState<PatientCareTeamMember[]>([]);
  const [savingAssignment, setSavingAssignment] = useState(false);

  // Connection status
  const [connStatus, setConnStatus] = useState<{
    mode: 'live' | 'unavailable';
    tablesReady: boolean;
    patientsCount: number;
    predictionsCount: number;
  } | null>(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [users, patientRecords, staff, status] = await Promise.all([
          fetchAllUsers(),
          fetchPatients(),
          fetchClinicalUsers(),
          getConnectionStatus(),
        ]);
        setDoctors(users);
        setPatients(patientRecords);
        setSelectedPatientId((current) => current || patientRecords[0]?.id || '');
        setClinicalUsers(staff);
        setConnStatus(status);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Unable to load administrator data.');
      }
    };
    loadData();
  }, [revision]);

  useEffect(() => {
    if (!selectedPatientId) {
      setCareTeam([]);
      return;
    }
    let active = true;
    fetchPatientCareTeam(selectedPatientId)
      .then((members) => {
        if (active) setCareTeam(members);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load the patient care team.');
      });
    return () => {
      active = false;
    };
  }, [selectedPatientId]);

  const handleAddDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await createDoctorAccount(newDoc);
      setRevision(n => n + 1);
      setShowAddDoctor(false);
      setNewDoc({ name: '', email: '', password: '', department: 'ICU / Critical Care' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create this account.');
    }
  };

  const handleDeleteDoctor = async (id: string) => {
    setError('');
    try {
      await deleteDoctorAccount(id);
      setRevision(n => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove this account.');
    }
  };

  const handleAssignClinician = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedPatientId || !selectedUserId) return;
    setError('');
    setSavingAssignment(true);
    try {
      await assignPatientCareTeamMember(selectedPatientId, selectedUserId);
      setCareTeam(await fetchPatientCareTeam(selectedPatientId));
      setSelectedUserId('');
    } catch (assignmentError) {
      setError(assignmentError instanceof Error ? assignmentError.message : 'Unable to assign this clinician.');
    } finally {
      setSavingAssignment(false);
    }
  };

  const handleRemoveClinician = async (userId: string) => {
    if (!selectedPatientId) return;
    setError('');
    try {
      await removePatientCareTeamMember(selectedPatientId, userId);
      setCareTeam(await fetchPatientCareTeam(selectedPatientId));
    } catch (assignmentError) {
      setError(assignmentError instanceof Error ? assignmentError.message : 'Unable to remove this clinician.');
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 glass-panel p-6 rounded-2xl border border-purple-500/40">
        <div className="flex items-center space-x-3">
          <div className="p-3 rounded-xl bg-purple-500/20 text-purple-400 border border-purple-500/40">
            <HeartPulse className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold font-header text-white">Clinical staff administration</h1>
            <p className="text-xs text-clinical-muted mt-0.5">Administrator-only physician account management and backend status</p>
          </div>
        </div>

        <button
          onClick={() => setShowAddDoctor(true)}
          className="px-4 py-2.5 rounded-xl bg-purple-600 text-white font-bold text-xs shadow-glow-teal flex items-center justify-center space-x-2 hover:bg-purple-500 transition-all"
        >
          <UserPlus className="w-4 h-4" />
          <span>Register Physician</span>
        </button>
      </div>

      {/* Database Connection Status Card */}
      <div className={`glass-panel p-5 rounded-2xl border ${connStatus?.mode === 'live' ? 'border-emerald-500/40' : 'border-amber-500/40'}`}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center space-x-2">
            {connStatus?.mode === 'live' ? (
              <Wifi className="w-5 h-5 text-emerald-400" />
            ) : (
              <WifiOff className="w-5 h-5 text-amber-400" />
            )}
            <h3 className="text-sm font-bold text-white">
              Backend Connection — {connStatus?.mode === 'live' ? 'LIVE (FastAPI)' : 'UNAVAILABLE'}
            </h3>
          </div>
          <span className={`px-2 py-1 rounded-full text-[10px] font-mono font-bold ${
            connStatus?.mode === 'live' 
              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
              : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
          }`}>
            {connStatus?.mode === 'live' ? '● CONNECTED' : '○ OFFLINE'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-clinical-surface border border-clinical-border/20">
            <div className="flex items-center gap-2 text-clinical-muted text-[10px] font-mono uppercase mb-1">
              <Server className="w-3 h-3" /> Backend
            </div>
            <div className={`text-xs font-bold ${connStatus?.mode === 'live' ? 'text-emerald-400' : 'text-amber-400'}`}>
              {connStatus?.mode === 'live' ? 'FastAPI / SQLAlchemy' : 'Unavailable'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-clinical-surface border border-clinical-border/20">
            <div className="flex items-center gap-2 text-clinical-muted text-[10px] font-mono uppercase mb-1">
              <HardDrive className="w-3 h-3" /> Tables
            </div>
            <div className={`text-xs font-bold ${connStatus?.tablesReady ? 'text-emerald-400' : 'text-amber-400'}`}>
              {connStatus?.tablesReady ? 'Database available' : 'Unavailable'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-clinical-surface border border-clinical-border/20">
            <div className="flex items-center gap-2 text-clinical-muted text-[10px] font-mono uppercase mb-1">
              <Users className="w-3 h-3" /> Patients
            </div>
            <div className="text-xs font-bold text-white">{connStatus?.patientsCount ?? '—'} Records</div>
          </div>

          <div className="p-3 rounded-xl bg-clinical-surface border border-clinical-border/20">
            <div className="flex items-center gap-2 text-clinical-muted text-[10px] font-mono uppercase mb-1">
              <Activity className="w-3 h-3" /> Predictions today
            </div>
            <div className="text-xs font-bold text-white">{connStatus?.predictionsCount ?? '—'} Records</div>
          </div>
        </div>

        {connStatus?.mode === 'unavailable' && (
          <div role="alert" className="mt-3 p-3 rounded-xl bg-amber-500/5 border border-amber-500/20 text-amber-300 text-xs">
            The authenticated backend could not be reached. Clinical records are not loaded from browser storage.
          </div>
        )}
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">{error}</div>}

      <section className="glass-panel space-y-4 rounded-2xl border border-clinical-border/30 p-6">
        <div>
          <h2 className="text-sm font-bold text-white">Patient care-team assignments</h2>
          <p className="mt-1 text-xs text-clinical-muted">
            Only assigned doctors and nurses can access a patient record. Existing records remain restricted until assigned.
          </p>
        </div>
        {patients.length === 0 ? (
          <p className="text-xs text-clinical-muted">No patient records are available to assign.</p>
        ) : (
          <>
            <label className="block space-y-1 text-[10px] uppercase text-clinical-muted">
              Patient record
              <select
                value={selectedPatientId}
                onChange={(event) => setSelectedPatientId(event.target.value)}
                className="block w-full rounded-lg border border-clinical-border/40 bg-clinical-surface px-3 py-2 text-xs text-white"
              >
                {patients.map((patient) => (
                  <option key={patient.id} value={patient.id}>{patient.name} · {patient.patient_code}</option>
                ))}
              </select>
            </label>
            <form onSubmit={handleAssignClinician} className="flex flex-col gap-2 sm:flex-row">
              <select
                required
                value={selectedUserId}
                onChange={(event) => setSelectedUserId(event.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-clinical-border/40 bg-clinical-surface px-3 py-2 text-xs text-white"
              >
                <option value="">Select a doctor or nurse</option>
                {clinicalUsers
                  .filter((member) => !careTeam.some((assigned) => assigned.user_id === member.id))
                  .map((member) => (
                    <option key={member.id} value={member.id}>{member.name} · {member.role} · {member.email}</option>
                  ))}
              </select>
              <button
                type="submit"
                disabled={!selectedUserId || savingAssignment}
                className="rounded-lg bg-purple-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {savingAssignment ? 'Assigning…' : 'Assign clinician'}
              </button>
            </form>
            <ul className="divide-y divide-clinical-border/20">
              {careTeam.map((member) => (
                <li key={member.user_id} className="flex items-center justify-between gap-3 py-2">
                  <span className="text-xs text-white">
                    {member.name} <span className="text-clinical-muted">· {member.role} · {member.email}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveClinician(member.user_id)}
                    className="rounded p-1.5 text-clinical-red hover:bg-clinical-red/10"
                    title="Remove clinician from patient care team"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
              {careTeam.length === 0 && <li className="py-2 text-xs text-clinical-muted">No clinicians assigned yet.</li>}
            </ul>
          </>
        )}
      </section>

      {/* Physician accounts */}
      <div className="grid grid-cols-1 gap-6">
        
        {/* Doctor Staff Accounts Table */}
        <div className="glass-panel p-6 rounded-2xl border border-clinical-border/30 lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between border-b border-clinical-border/30 pb-3">
            <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
              <Users className="w-4 h-4 text-purple-400" />
              <span>Registered Physician Accounts ({doctors.length})</span>
            </h3>
            <span className="text-xs font-mono text-clinical-muted">FastAPI account store</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-clinical-surface border-b border-clinical-border/40 text-clinical-muted font-mono uppercase">
                <tr>
                  <th className="px-4 py-3">Physician Name</th>
                  <th className="px-4 py-3">Email Address</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-clinical-border/20">
                {doctors.map((doc) => (
                  <tr key={doc.id} className="hover:bg-clinical-card/40 transition-colors">
                    <td className="px-4 py-3 font-semibold text-white">{doc.name}</td>
                    <td className="px-4 py-3 font-mono text-clinical-teal">{doc.email}</td>
                    <td className="px-4 py-3 font-mono text-clinical-muted">{doc.department}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleDeleteDoctor(doc.id)}
                        className="p-1.5 rounded bg-clinical-red/10 text-clinical-red hover:bg-clinical-red/20 transition-colors"
                        title="Disable doctor access"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      <AccountManagement key={revision} refresh={() => setRevision(n => n+1)}/>
      {/* Add Doctor Modal */}
      {showAddDoctor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="glass-panel w-full max-w-md p-6 rounded-2xl border border-purple-500/60 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white font-header">Register Physician Account</h3>
            
            <form onSubmit={handleAddDoctor} className="space-y-3">
              <div>
                <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Doctor Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Dr. Alex Vance, MD"
                  value={newDoc.name}
                  onChange={(e) => setNewDoc({ ...newDoc, name: e.target.value })}
                  className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Hospital Email</label>
                <input
                  type="email"
                  required
                  placeholder="doctor@hospital.org"
                  value={newDoc.email}
                  onChange={(e) => setNewDoc({ ...newDoc, email: e.target.value })}
                  className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Temporary Password</label>
                <input
                  type="password"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={newDoc.password}
                  onChange={(e) => setNewDoc({ ...newDoc, password: e.target.value })}
                  className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Department</label>
                <input
                  type="text"
                  value={newDoc.department}
                  onChange={(e) => setNewDoc({ ...newDoc, department: e.target.value })}
                  className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white font-mono"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddDoctor(false)}
                  className="px-4 py-2 rounded-xl bg-clinical-surface text-xs text-clinical-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-purple-600 text-white font-bold text-xs"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
