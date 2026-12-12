import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Download } from 'lucide-react';

interface Release {
  versionCode: number;
  versionName: string;
  notes: string;
}

const updates = registerPlugin<{
  version(): Promise<{ code: number }>;
  download(options: { url: string }): Promise<void>;
}>('AppUpdates');
const base = 'https://mvgvswtwpjavpqboboop.supabase.co/storage/v1/object/public/cdss-android';
const snoozeKey = 'cdss-update-later';

export function AndroidDownload() {
  const [release, setRelease] = useState<Release>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(base + '/latest.json?t=' + Date.now(), { signal: controller.signal, cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (Number.isSafeInteger(data?.versionCode) && data.versionCode > 0 &&
            typeof data.versionName === 'string') setRelease(data);
      }).catch(() => {});
    return () => controller.abort();
  }, []);
  if (!release) return null;
  return <a className="android-download" href={base + '/SepsisCDSS-' + release.versionCode + '.apk?download=1'}>
    <Download size={19}/> Download Android app <small>APK · v{release.versionName}</small>
  </a>;
}

export function AppUpdate() {
  const [release, setRelease] = useState<Release>();
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return;
    let active = true;
    let checking = false;
    async function check(manual = false) {
      if (checking || document.hidden) return;
      checking = true;
      try {
        const {code} = await updates.version();
        const response = await fetch(base + '/latest.json?t=' + Date.now(), {
          cache: 'no-store', signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw new Error();
        const next: Release = await response.json();
        if (!Number.isSafeInteger(next.versionCode) || typeof next.versionName !== 'string' ||
            typeof next.notes !== 'string') throw new Error();
        if (!active) return;
        if (next.versionCode <= code) {
          if (manual) setMessage('You have the latest version.');
          return;
        }
        const [skipped, until] = (localStorage.getItem(snoozeKey) || '').split(',');
        if (manual || Number(skipped) !== next.versionCode || Number(until) < Date.now()) setRelease(next);
      } catch {
        if (active && manual) setMessage('Unable to check for updates. Please try again.');
      } finally {
        checking = false;
      }
    }
    const resume = () => void check();
    const manual = () => void check(true);
    resume();
    window.addEventListener('check-update', manual);
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      window.removeEventListener('check-update', manual);
      document.removeEventListener('visibilitychange', resume);
    };
  }, []);

  if (!release && !message) return null;
  function close() {
    if (release) localStorage.setItem(snoozeKey, [release.versionCode, Date.now() + 86400000].join(','));
    setRelease(undefined);
    setMessage('');
  }
  return <div className="fixed inset-0 z-[200] grid place-items-center bg-slate-950/40 p-5">
    <section role="dialog" aria-modal="true" aria-label="App update" className="paper w-full max-w-sm">
      <Download color="#085ce5"/>
      {release && <>
        <h3>Version {release.versionName} is available</h3>
        <p className="whitespace-pre-line">{release.notes}</p>
        <p>Open the downloaded APK and confirm the update in Android.</p>
        <button className="action" onClick={async () => {
          try {
            await updates.download({url: base + '/SepsisCDSS-' + release.versionCode + '.apk?download=1'});
            close();
          } catch { setMessage('Unable to start the download. Check your browser.'); }
        }}>Update now</button>
      </>}
      {message && <p role="status">{message}</p>}
      <button className="ml-4" onClick={close}>{release ? 'Later' : 'OK'}</button>
    </section>
  </div>;
}
