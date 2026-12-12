import { useEffect, useState } from 'react';
import { apiRequest, submitRecord } from '../services/api';
import { Patient, User } from '../types';

interface Handover {
  id: string;
  author: string;
  note: string;
  time: string;
}

export function Handovers({ patients, canWrite }: { patients: Patient[]; canWrite: boolean }) {
  const [selected, select] = useState('');
  const [notes, setNotes] = useState<Handover[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const patientId = selected || patients[0]?.id;
  const path = `/api/patients/${encodeURIComponent(patientId)}/handovers`;
  useEffect(() => {
    if (!patientId) return;
    let active = true;
    setNotes([]);
    setError('');
    const load = () => apiRequest<Handover[]>(path).then(rows => {
      if (active) setNotes(rows);
    }).catch(e => { if (active) setError(e.message); });
    load();
    const id = window.setInterval(load, 30000);
    return () => { active = false; clearInterval(id); };
  }, [path, patientId]);
  if (!patients.length) return null;
  return <section className="paper handover">
    <h3>Shift handover</h3>
    {patients.length > 1 && <select aria-label="Handover patient" disabled={busy} value={patientId}
      onChange={e => {select(e.target.value); setText('');}}>
      {patients.map(p => <option key={p.id} value={p.id}>{p.patient_code} · {p.name}</option>)}
    </select>}
    {patients.length === 1 && <p>{patients[0].patient_code} · {patients[0].name}</p>}
    {canWrite && <form onSubmit={async e => {
      e.preventDefault();
      setBusy(true);
      try {
        setNotes(await submitRecord<Handover[]>(path, {note:text}));
        setText('');
        setError('');
      } catch (err) { setError((err as Error).message); }
      finally { setBusy(false); }
    }}>
      <textarea aria-label="Handover note" value={text} onChange={e => setText(e.target.value)}
        maxLength={10000} placeholder="Updates for the next shift" required disabled={busy}/>
      <button className="action" disabled={busy || !text.trim()}>Save handover</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {notes.map(n => <article key={n.id}>
      <strong>{n.author}</strong> · {new Date(n.time + 'Z').toLocaleString()}<p>{n.note}</p>
    </article>)}
    {!notes.length && !error && <p>No handover entries.</p>}
  </section>;
}

interface AdminData {
  users: (User & {active:boolean})[];
  events: {id:string;actor:string;action:string;time:string}[];
  model: boolean;
  database: string;
  storage: string;
  reports: number;
  predictions: number;
}

export function AccountManagement({ refresh }: { refresh: () => void }) {
  const [data, setData] = useState<AdminData>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    try {
      setData(await apiRequest<AdminData>('/api/admin/overview'));
      setError('');
    } catch (err) { setError((err as Error).message); }
  }
  useEffect(() => { load(); }, []);
  return <section className="paper accounts">
    <h3>Portal accounts {data && '· ' + data.users.length}</h3>
    {error && <p role="alert">{error}</p>}
    {data && <>
      <p>{data.database} · {data.storage} storage · {data.reports} reports · {data.predictions} predictions · Model {data.model ? 'available' : 'unavailable'}</p>
      {data.users.map(u => <article key={u.id}>
        <div><strong>{u.name}</strong> · {u.role}<br/>{u.email}</div>
        {u.role !== 'admin' && <button disabled={busy} onClick={async () => {
          if (!window.confirm(`${u.active ? 'Disable' : 'Enable'} access for ${u.name}?`)) return;
          setBusy(true);
          try {
            await submitRecord('/api/admin/accounts/' + u.id, {active: !u.active}, 'PUT');
            await load();
            refresh();
          } catch (err) { setError((err as Error).message); }
          finally { setBusy(false); }
        }}>{u.active ? 'Disable access' : 'Enable access'}</button>}
      </article>)}
      <h3>Recent activity</h3>
      <button onClick={load}>Refresh activity</button>
      {data.events.map(e => <p key={e.id}>{new Date(e.time+'Z').toLocaleString()} · {e.actor} · {e.action}</p>)}
      {!data.events.length && <p>No activity recorded yet.</p>}
    </>}
  </section>;
}
