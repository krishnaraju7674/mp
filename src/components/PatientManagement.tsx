import React, { useState, useEffect } from 'react';
import { Patient, RiskTier } from '../types';
import { fetchPatients, createPatient, updatePatient } from '../services/api';
import { Search, Plus, UserCheck, Activity, Edit3, Eye, Calendar, Building, FileText, X, Check } from 'lucide-react';

interface PatientManagementProps {
  onSelectPatient: (patientId: string) => void;
  onNavigateVitals: (patientId: string) => void;
}

export const PatientManagement: React.FC<PatientManagementProps> = ({
  onSelectPatient,
  onNavigateVitals
}) => {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRisk, setSelectedRisk] = useState<string>('All');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [editPatientData, setEditPatientData] = useState<Patient | null>(null);

  // New Patient Form State
  const [newPatient, setNewPatient] = useState({
    patient_code: `PT-${Math.floor(1000 + Math.random() * 9000)}`,
    name: '',
    age: 55,
    gender: 'Male',
    contact: '',
    department: 'MICU',
    bed_number: 'Bed 01',
    medical_history: ''
  });

  const loadPatients = async () => {
    setLoading(true);
    const data = await fetchPatients(searchTerm, selectedRisk);
    setPatients(data);
    setLoading(false);
  };

  useEffect(() => {
    loadPatients();
  }, [searchTerm, selectedRisk]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPatient.name) return;
    await createPatient(newPatient);
    setShowAddModal(false);
    setNewPatient({
      patient_code: `PT-${Math.floor(1000 + Math.random() * 9000)}`,
      name: '',
      age: 55,
      gender: 'Male',
      contact: '',
      department: 'MICU',
      bed_number: 'Bed 01',
      medical_history: ''
    });
    loadPatients();
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPatientData) return;
    await updatePatient(editPatientData.id, editPatientData);
    setEditPatientData(null);
    loadPatients();
  };

  return (
    <div className="space-y-6">
      
      {/* Header & Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 glass-panel p-6 rounded-2xl border border-clinical-border/40">
        <div>
          <h1 className="text-xl font-bold font-header text-white">Patient Directory & Record Management</h1>
          <p className="text-xs text-clinical-muted mt-0.5">Manage ICU admissions, patient clinical histories, and risk tiers</p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-clinical-teal to-clinical-cyan text-slate-950 font-bold text-xs shadow-glow-teal flex items-center justify-center space-x-2 transition-all hover:opacity-95"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Patient</span>
        </button>
      </div>

      {/* Search & Risk Filter Toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 glass-panel p-4 rounded-xl border border-clinical-border/30">
        
        {/* Search Bar */}
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by Patient Name or Code (e.g. PT-1002)..."
            className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl pl-10 pr-4 py-2 text-xs text-white placeholder-clinical-muted focus:outline-none focus:border-clinical-teal font-mono"
          />
          <Search className="w-4 h-4 text-clinical-muted absolute left-3 top-2.5 pointer-events-none" />
        </div>

        {/* Risk Filter Chips */}
        <div className="flex items-center space-x-2 w-full sm:w-auto overflow-x-auto">
          {['All', 'High', 'Moderate', 'Low'].map((risk) => (
            <button
              key={risk}
              onClick={() => setSelectedRisk(risk)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all ${
                selectedRisk === risk
                  ? risk === 'High'
                    ? 'bg-clinical-red/20 text-clinical-red border border-clinical-red/40'
                    : risk === 'Moderate'
                    ? 'bg-clinical-amber/20 text-clinical-amber border border-clinical-amber/40'
                    : risk === 'Low'
                    ? 'bg-clinical-emerald/20 text-clinical-emerald border border-clinical-emerald/40'
                    : 'bg-clinical-teal/20 text-clinical-teal border border-clinical-teal/40'
                  : 'bg-clinical-surface text-clinical-muted hover:text-white border border-clinical-border/30'
              }`}
            >
              {risk} Risk
            </button>
          ))}
        </div>
      </div>

      {/* Patient Directory Table */}
      <div className="glass-panel rounded-2xl border border-clinical-border/30 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-clinical-surface border-b border-clinical-border/40 text-clinical-muted font-mono uppercase">
              <tr>
                <th className="px-5 py-3.5">Patient Details</th>
                <th className="px-4 py-3.5">Age / Gender</th>
                <th className="px-4 py-3.5">Admission Date</th>
                <th className="px-4 py-3.5">Unit / Bed</th>
                <th className="px-4 py-3.5">Sepsis Risk Tier</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-clinical-border/20">
              {loading ? (
                <tr>
                  <td colSpan={6} className="text-center py-10 text-clinical-muted font-mono">Loading patient records...</td>
                </tr>
              ) : patients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-10 text-clinical-muted font-mono">No matching patients found.</td>
                </tr>
              ) : (
                patients.map((patient) => (
                  <tr key={patient.id} className="hover:bg-clinical-card/40 transition-colors">
                    
                    {/* Name & ID Code */}
                    <td className="px-5 py-4">
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-xl bg-clinical-teal/10 border border-clinical-teal/30 flex items-center justify-center font-bold text-clinical-teal font-mono">
                          {patient.name.charAt(0)}
                        </div>
                        <div>
                          <span
                            onClick={() => onSelectPatient(patient.id)}
                            className="font-semibold text-white hover:text-clinical-teal cursor-pointer block"
                          >
                            {patient.name}
                          </span>
                          <span className="text-[11px] font-mono text-clinical-muted">{patient.patient_code}</span>
                        </div>
                      </div>
                    </td>

                    {/* Age / Gender */}
                    <td className="px-4 py-4 font-mono text-white">
                      {patient.age} yrs / {patient.gender}
                    </td>

                    {/* Admission Date */}
                    <td className="px-4 py-4 font-mono text-clinical-muted">
                      {new Date(patient.admission_date).toLocaleDateString([], { month: 'short', day: '2-digit', year: 'numeric' })}
                    </td>

                    {/* Department & Bed */}
                    <td className="px-4 py-4 font-mono text-white">
                      <span className="block">{patient.department}</span>
                      <span className="text-[11px] text-clinical-muted">{patient.bed_number}</span>
                    </td>

                    {/* Risk Tier & Score Gauge */}
                    <td className="px-4 py-4">
                      <div className="flex items-center space-x-2">
                        <span className={`px-2.5 py-1 rounded-md font-mono font-bold text-[11px] uppercase border ${
                          patient.current_risk_tier === 'High'
                            ? 'bg-clinical-red/20 text-clinical-red border-clinical-red/40 shadow-glow-red'
                            : patient.current_risk_tier === 'Moderate'
                            ? 'bg-clinical-amber/20 text-clinical-amber border-clinical-amber/40'
                            : patient.current_risk_tier === 'Low'
                            ? 'bg-clinical-emerald/20 text-clinical-emerald border-clinical-emerald/40'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}>
                          {patient.current_risk_tier ? `${patient.current_risk_tier} Risk` : 'Unscored'}
                        </span>
                        {patient.current_risk_score != null && (
                          <span className="font-mono text-xs font-bold text-white">
                            {patient.current_risk_score.toFixed(1)}%
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end space-x-2">
                        
                        <button
                          onClick={() => onNavigateVitals(patient.id)}
                          title="Evaluate New Vitals"
                          className="p-1.5 rounded-lg bg-clinical-teal/10 border border-clinical-teal/30 text-clinical-teal hover:bg-clinical-teal/20 transition-colors"
                        >
                          <Activity className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => onSelectPatient(patient.id)}
                          title="View Patient Detail & Trend"
                          className="p-1.5 rounded-lg bg-clinical-card border border-clinical-border/30 text-white hover:border-clinical-teal transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => setEditPatientData(patient)}
                          title="Edit Patient Details"
                          className="p-1.5 rounded-lg bg-clinical-card border border-clinical-border/30 text-clinical-muted hover:text-white transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add New Patient Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="glass-panel w-full max-w-lg p-6 rounded-2xl border border-clinical-border/60 shadow-2xl space-y-4">
            
            <div className="flex items-center justify-between pb-3 border-b border-clinical-border/30">
              <h3 className="text-base font-bold text-white font-header">Register New Patient Admission</h3>
              <button onClick={() => setShowAddModal(false)} className="text-clinical-muted hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Patient ID Code</label>
                  <input
                    type="text"
                    required
                    value={newPatient.patient_code}
                    onChange={(e) => setNewPatient({ ...newPatient, patient_code: e.target.value })}
                    className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. John Doe"
                    value={newPatient.name}
                    onChange={(e) => setNewPatient({ ...newPatient, name: e.target.value })}
                    className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Age (Years)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={120}
                    value={newPatient.age}
                    onChange={(e) => setNewPatient({ ...newPatient, age: parseInt(e.target.value) || 50 })}
                    className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Gender</label>
                  <select
                    value={newPatient.gender}
                    onChange={(e) => setNewPatient({ ...newPatient, gender: e.target.value })}
                    className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Unit / Dept</label>
                  <input
                    type="text"
                    value={newPatient.department}
                    onChange={(e) => setNewPatient({ ...newPatient, department: e.target.value })}
                    className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Bed Number</label>
                  <input
                    type="text"
                    value={newPatient.bed_number}
                    onChange={(e) => setNewPatient({ ...newPatient, bed_number: e.target.value })}
                    className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Contact Phone</label>
                  <input
                    type="text"
                    placeholder="+1 (555) 000-0000"
                    value={newPatient.contact}
                    onChange={(e) => setNewPatient({ ...newPatient, contact: e.target.value })}
                    className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Medical History / Baseline Conditions</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Hypertension, COPD, Type 2 Diabetes..."
                  value={newPatient.medical_history}
                  onChange={(e) => setNewPatient({ ...newPatient, medical_history: e.target.value })}
                  className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl p-3 text-xs text-white"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl bg-clinical-surface border border-clinical-border/40 text-xs text-clinical-muted hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-clinical-teal to-clinical-cyan text-slate-950 font-bold text-xs shadow-glow-teal"
                >
                  Register Patient
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Patient Modal */}
      {editPatientData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="glass-panel w-full max-w-lg p-6 rounded-2xl border border-clinical-border/60 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-clinical-border/30">
              <h3 className="text-base font-bold text-white font-header">Edit Patient Record ({editPatientData.patient_code})</h3>
              <button onClick={() => setEditPatientData(null)} className="text-clinical-muted hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Patient Name</label>
                <input
                  type="text"
                  value={editPatientData.name}
                  onChange={(e) => setEditPatientData({ ...editPatientData, name: e.target.value })}
                  className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Department</label>
                  <input
                    type="text"
                    value={editPatientData.department}
                    onChange={(e) => setEditPatientData({ ...editPatientData, department: e.target.value })}
                    className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Bed Number</label>
                  <input
                    type="text"
                    value={editPatientData.bed_number}
                    onChange={(e) => setEditPatientData({ ...editPatientData, bed_number: e.target.value })}
                    className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-clinical-muted uppercase mb-1">Medical History</label>
                <textarea
                  rows={2}
                  value={editPatientData.medical_history || ''}
                  onChange={(e) => setEditPatientData({ ...editPatientData, medical_history: e.target.value })}
                  className="w-full bg-clinical-surface border border-clinical-border/40 rounded-xl p-3 text-xs text-white"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditPatientData(null)}
                  className="px-4 py-2 rounded-xl bg-clinical-surface border border-clinical-border/40 text-xs text-clinical-muted hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-clinical-teal to-clinical-cyan text-slate-950 font-bold text-xs shadow-glow-teal"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
