import React, { useEffect, useState } from 'react';
import { Activity, HeartPulse, FileText, LogOut, UserRound, RefreshCw } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { apiRequest, submitRecord, fetchLinkedPatient, fetchOverview, fetchMedicalReports, fetchSymptomAssessments, PatientOverview } from '../services/api';
import { User, Patient, MedicalReport, SymptomAssessment } from '../types';
import { Brand } from './Welcome';
import { MedicalReportPanel } from './MedicalReportPanel';

const sections = [
  ['Overview', Activity], ['Vitals', HeartPulse], ['Reports', FileText], ['Profile', UserRound],
] as const;

const measures = [
  ['hr', 'Heart rate', 'bpm'], ['spo2', 'Oxygen saturation', '%'],
  ['temp', 'Temperature', '°C'], ['resp_rate', 'Respiratory rate', '/min'],
  ['sbp', 'Systolic pressure', 'mmHg'], ['dbp', 'Diastolic pressure', 'mmHg'],
] as const;

function date(value: string) {
  return new Date(/Z$|[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z').toLocaleString();
}

type RecordData = PatientOverview & { patient: Patient; reports: MedicalReport[]; assessments: SymptomAssessment[] };

export function PatientPortal({user, onLogout}: {user: User; onLogout: () => void}) {
  const [data, setData] = useState<RecordData>();
  const [section, select] = useState('Overview');
  const [metric, setMetric] = useState(0);
  const [error, setError] = useState('');
  const [reload, refresh] = useState(0);
  const [pending, setPending] = useState<'email' | 'record'>();
  const [busy, setBusy] = useState(false);
  const verifierKey = 'portal-verifier-' + user.id;
  const [sent, setSent] = useState(() => !!localStorage.getItem(verifierKey));
  const [link, setLink] = useState('');
  async function sendVerification() {
    setBusy(true);
    try {
      const result = await submitRecord<{verifier:string}>('/api/patient/request-verification', {});
      localStorage.setItem(verifierKey, result.verifier);
      setSent(true);
      setError('');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function verify(code: string) {
    setBusy(true);
    try {
      const verifier = localStorage.getItem(verifierKey);
      if (!verifier || !code) throw new Error('Use the email link on the device that requested it.');
      await submitRecord('/api/patient/verify-email', {code, verifier});
      localStorage.removeItem(verifierKey);
      setError('');
      refresh(n => n+1);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('code');
    if (code && localStorage.getItem(verifierKey)) {
      url.searchParams.delete('code');
      window.history.replaceState(null, '', url);
      void verify(code);
    }
  }, [verifierKey]);
  useEffect(() => {
    let active = true;
    let timer: number;
    async function load() {
      try {
        const status = await apiRequest<{linked:boolean; verified:boolean}>('/api/patient/link-status');
        if (!active) return;
        if (!status.linked) {
          setData(undefined);
          setPending(status.verified ? 'record' : 'email');
          return;
        }
        setPending(undefined);
        const patient = await fetchLinkedPatient();
        const [overview, reports, assessments] = await Promise.all([
          fetchOverview(), fetchMedicalReports(patient.id), fetchSymptomAssessments(patient.id),
        ]);
        if (active) {
          setData({patient, ...overview, reports, assessments});
          setError('');
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Unable to load your records.');
      } finally {
        if (active) timer = window.setTimeout(load, 60000);
      }
    }
    load();
    return () => { active = false; window.clearTimeout(timer); };
  }, [reload]);

  const patient = data?.patient;
  const latest = data?.readings[0];
  const [key, title, unit] = measures[metric];
  const overview = section === 'Overview';
  return <div className="portal">
    <header><Brand/><button onClick={onLogout}><LogOut size={17}/> Sign out</button></header>
    <main>
      <div className="patient-head"><div><p>Patient Portal</p><h1>{data?.display_name || patient?.name || user.name}</h1>
        <p>{patient?.patient_code} · {user.email}</p></div>
        <button aria-label="Refresh records" onClick={() => refresh(n => n+1)}><RefreshCw size={18}/></button>
      </div>
      {data && <nav>{sections.map(([name, Icon]) => <button key={name} aria-pressed={section === name}
        onClick={() => {select(name); window.scrollTo(0,0);}}><Icon size={18}/>{name}</button>)}</nav>}
      {error && <p role="alert">{error} {data && 'Showing previously loaded records.'}</p>}
      {pending && <section className="paper">
        {pending === 'email' ? <>
          <h2>Verify your email</h2>
          <p>Confirm ownership of {user.email} before viewing medical records.</p>
          <button className="action" disabled={busy} onClick={sendVerification}>{sent ? 'Resend verification email' : 'Send verification email'}</button>
          {sent && <>
            <p>Open the email on this device in the same browser. On Android, copy the link address after opening it and paste it below.</p>
            <form className="profile-form" onSubmit={e => {
              e.preventDefault();
              void verify(new URLSearchParams(link.split('?')[1] || '').get('code') || '');
            }}>
              <label>Verification link<input type="url" required value={link} onChange={e => setLink(e.target.value)}/></label>
              <button className="action" disabled={busy}>Verify email</button>
            </form>
          </>}
        </> : <>
          <h2>Waiting for your record</h2>
          <p>Your email is verified. When your nurse saves the same email on your record, it will appear here automatically.</p>
          <button onClick={() => refresh(n => n+1)}>Check again</button>
        </>}
      </section>}
      {!pending && !data && !error && <p>Loading your health record…</p>}
      {data && patient && <>
        {overview && data.notifications?.length > 0 && <section className="paper">
          <h3>Notifications</h3>
          {data.notifications.map(n => <p key={n.id}>{date(n.time)} · {n.message}</p>)}
          <button onClick={async () => {
            try {
              await submitRecord('/api/patient/notifications/read', {});
              refresh(n => n+1);
            } catch (err) { setError((err as Error).message); }
          }}>Mark all as read</button>
        </section>}
        {(overview || section === 'Vitals') && <>
          <h2>Latest measurements</h2>
          {latest ? <>
            <p>{date(latest.timestamp)}</p>
            <div className="measures">{measures.map(([field,label,suffix],i) =>
              <button key={field} aria-pressed={metric === i} onClick={() => setMetric(i)}>
                {label}<strong>{latest[field] ?? '—'} <small>{suffix}</small></strong>
              </button>)}</div>
            <section className="paper"><h3>{title} · {unit}</h3>
              <ResponsiveContainer width="100%" height={215}>
                <LineChart data={[...data.readings].reverse()} margin={{right:20,top:18}}>
                  <CartesianGrid vertical={false} stroke="#e0eaf6"/>
                  <XAxis dataKey="timestamp" tickFormatter={v => date(v).split(',')[0]} minTickGap={40} fontSize={11}/>
                  <YAxis domain={['auto','auto']} width={40} fontSize={12}/>
                  <Tooltip labelFormatter={date}/>
                  <Line dataKey={key} name={title} stroke="#1664ec" strokeWidth={3} dot={{r:3}}/>
                </LineChart>
              </ResponsiveContainer>
              {section === 'Vitals' && data.readings.map(row => <p key={row.id}>{date(row.timestamp)} · {row[key] ?? '—'} {unit}</p>)}
            </section>
          </> : <p>No measurements recorded yet.</p>}
        </>}
        {overview && <section className="paper"><h3>Recent updates</h3>
          {!data.reports.length && !data.assessments.length && <p>No updates yet.</p>}
          {data.reports.slice(0,3).map(r => <button key={r.id} onClick={() => select('Reports')}><FileText size={16}/>{r.original_filename} · {date(r.created_at)}</button>)}
          {data.assessments.slice(0,3).map(a => <p key={a.id}>{date(a.created_at)} · {a.symptom_labels.join(', ')} — {a.result.summary}</p>)}
        </section>}
        {section === 'Reports' && <MedicalReportPanel patientId={patient.id} readOnly liveRefresh patient={patient}/>}
        {section === 'Profile' && <section className="paper"><h3>My details</h3>
          <form className="profile-form" onSubmit={async event => {
            event.preventDefault();
            const display_name = new FormData(event.currentTarget).get('display_name');
            try {
              await submitRecord('/api/patient/profile', {display_name}, 'PUT');
              refresh(n => n+1);
            } catch (err) { setError((err as Error).message); }
          }}>
            <label>Display name<input name="display_name" defaultValue={data.display_name} maxLength={80} required/></label>
            <button className="action">Save name</button>
          </form>
          <p>{patient.name} · {patient.age} years · {patient.gender} · {patient.contact || 'No phone recorded'}</p>
          <p>Admitted {date(patient.admission_date)} · {patient.department} · {patient.bed_number}</p>
          <h3>Medical history</h3><p>{patient.medical_history || 'No history recorded.'}</p>
        </section>}
        {(overview || section === 'Profile') && <section className="paper"><h3>My care team</h3>
          {data.team.map((member,i) => <p key={i}>{member.name} · {member.role} · {member.department}</p>)}
          {!data.team.length && <p>No assigned clinicians yet.</p>}
        </section>}
      </>}
      {section === 'Profile' && <section className="paper"><h3>Learn about sepsis</h3>
        <a className="text-blue-700" href="https://www.cdc.gov/sepsis/about/index.html" target="_blank" rel="noreferrer">CDC patient guide to sepsis ↗</a>
      </section>}
      <p>Review your results with your care team. This research prototype does not provide a diagnosis.</p>
    </main>
  </div>;
}
