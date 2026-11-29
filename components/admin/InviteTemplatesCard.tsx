'use client';

import { useEffect, useState } from 'react';

type T = { personal: string; shared: string; subject: string };

// Admin → Societies: the wording of every Society's invitations. Each Society adds
// its own message, which goes where {message} is.
export default function InviteTemplatesCard() {
  const [t, setT] = useState<T | null>(null);
  const [defaults, setDefaults] = useState<T | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { fetch('/api/admin/invite-templates').then(r => r.ok ? r.json() : null).then(d => { if (d) { setT(d.templates); setDefaults(d.defaults); } }).catch(() => {}); }, []);
  async function save() {
    setMsg('');
    const r = await fetch('/api/admin/invite-templates', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(t) });
    const d = await r.json().catch(() => ({}));
    setMsg(r.ok ? 'Saved' : d.error ?? 'Couldn’t save');
  }
  if (!t) return null;
  const box = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-200';
  return (
    <div className="space-y-3 rounded-2xl border border-slate-800 bg-dr-card p-5">
      <div>
        <h3 className="text-sm font-semibold text-slate-100">Invitation templates</h3>
        <p className="mt-1 text-xs text-slate-400">
          The words that go with every Society&apos;s invitations. Placeholders: <code>{'{recipient}'}</code> <code>{'{society}'}</code> <code>{'{inviter}'}</code>{' '}
          <code>{'{message}'}</code> (the Society&apos;s own words) <code>{'{link}'}</code> <code>{'{expires}'}</code>.
        </p>
      </div>
      <label className="block text-xs text-slate-400">Email subject
        <input value={t.subject} onChange={e => setT({ ...t, subject: e.target.value })} className={`${box} mt-1`} /></label>
      <label className="block text-xs text-slate-400">Personal invitation (one person, may look around first)
        <textarea value={t.personal} onChange={e => setT({ ...t, personal: e.target.value })} rows={10} className={`${box} mt-1`} /></label>
      <label className="block text-xs text-slate-400">Shared invite link (anyone with it, joins after creating a username)
        <textarea value={t.shared} onChange={e => setT({ ...t, shared: e.target.value })} rows={7} className={`${box} mt-1`} /></label>
      <div className="flex items-center gap-3">
        <button onClick={save} className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500">Save templates</button>
        {defaults && <button onClick={() => setT(defaults)} className="text-xs text-slate-400 hover:text-slate-200">Back to the defaults</button>}
        {msg && <span className="text-xs text-emerald-300">{msg}</span>}
      </div>
    </div>
  );
}
