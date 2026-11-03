import React, { useEffect, useState } from 'react';
import { Activity, LogOut, UserRound } from 'lucide-react';
import { fetchLinkedPatient } from '../services/api';
import { Patient, User } from '../types';
import { MedicalReportPanel } from './MedicalReportPanel';

interface PatientPortalProps {
  user: User;
  onLogout: () => void;
}

export const PatientPortal: React.FC<PatientPortalProps> = ({ user, onLogout }) => {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchLinkedPatient()
      .then((linkedPatient) => {
        if (active) setPatient(linkedPatient);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load your linked patient record.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#0A0E14] text-[#E6EDF3]">
      <header className="border-b border-clinical-border/30 bg-[#0D121D] px-4 py-4 sm:px-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-clinical-teal/40 bg-clinical-teal/10 p-2 text-clinical-teal">
              <UserRound className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white">Patient Portal</h1>
              <p className="text-xs text-clinical-muted">Signed in as {user.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 rounded-lg border border-clinical-border/40 px-3 py-2 text-xs text-white hover:border-clinical-teal/50"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8">
        {loading ? (
          <div className="flex items-center gap-2 rounded-xl border border-clinical-border/30 bg-[#0D121D] p-5 text-sm text-clinical-muted">
            <Activity className="h-4 w-4 animate-spin text-clinical-teal" /> Loading your linked record…
          </div>
        ) : error ? (
          <p role="alert" className="rounded-xl border border-red-500/40 bg-red-950/30 p-4 text-sm text-red-200">{error}</p>
        ) : patient ? (
          <>
            <section className="rounded-2xl border border-clinical-border/40 bg-[#0D121D] p-5">
              <h2 className="text-lg font-bold text-white">{patient.name}</h2>
              <p className="mt-1 text-xs text-clinical-muted">
                Patient record {patient.patient_code} · Age {patient.age} · {patient.gender}
              </p>
              <p className="mt-2 text-xs text-clinical-muted">
                Admitted {new Date(patient.admission_date).toLocaleDateString()} · {patient.department}
              </p>
            </section>
            <MedicalReportPanel patientId={patient.id} readOnly patient={patient} />
          </>
        ) : null}
      </main>

      <footer className="border-t border-clinical-border/20 px-4 py-4 text-center text-[10px] text-clinical-muted">
        Clinical decision-support information is for review with your care team and is not a diagnosis.
      </footer>
    </div>
  );
};
