'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

// Admin → Users: a push alert to Sys Admins whenever someone registers.
export default function SignupAlertsCard() {
  const [d, setD] = useState<{ on: boolean; devices: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    fetch('/api/admin/signup-alerts', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(setD).catch(() => {});
  }, []);

  async function post(body: object) {
    setBusy(true); setNote('');
    const r = await fetch('/api/admin/signup-alerts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setNote(j.error ?? 'Couldn’t save. Your sign-in may have expired: reload the page.'); return null; }
    return j;
  }
  async function toggle(on: boolean) {
    const j = await post({ on });
    if (j && d) setD({ ...d, on: j.on });
  }
  async function test() {
    const j = await post({ test: true });
    if (j) setNote(j.sent ? `Test sent to ${j.sent} device${j.sent === 1 ? '' : 's'}.` : 'No devices to send to: switch on notifications first.');
  }

  if (!d) return <div className="h-20 animate-pulse rounded-2xl bg-slate-800/40" />;
  return (
    <div className="rounded-2xl border border-slate-800 bg-dr-card p-4">
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={d.on} disabled={busy} onChange={e => toggle(e.target.checked)} className="mt-0.5 accent-blue-500" />
        <span className="text-sm text-slate-300">
          <span className="font-semibold text-slate-100">🔔 Push alert when someone registers</span>
          <span className="mt-1 block text-xs text-slate-400">
            Every Sys Admin gets a notification on their devices for each new account, showing the new username and the total number of accounts.
            This applies to all Sys Admins. Useful while new.vote is being built; switch it off when sign-ups get busy.
          </span>
        </span>
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-3 pl-7 text-xs">
        <span className={d.devices ? 'text-slate-400' : 'text-amber-300'}>
          {d.devices
            ? `Your account has notifications switched on for ${d.devices} device${d.devices === 1 ? '' : 's'}.`
            : 'You haven’t switched on notifications on any device yet, so you won’t get these alerts.'}{' '}
          <Link href="/profile" className="text-blue-300 hover:underline">{d.devices ? 'Manage devices' : 'Switch on in your profile'}</Link>
        </span>
        <button onClick={test} disabled={busy || !d.devices} className="rounded-lg border border-slate-600 px-2.5 py-1 text-slate-200 hover:border-slate-400 disabled:opacity-50">Send a test</button>
        {note && <span className="text-slate-400">{note}</span>}
      </div>
    </div>
  );
}
