'use client';

import { useState } from 'react';

type C = { id: number; name: string; suspended_at: string | null; suspended_reason: string | null; suspended_hidden: boolean; overdue_count: number; contact_email: string | null; contact_verified?: boolean; effective_contact?: string | null };
const fmt = (d: string) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Admin → Societies: suspend or restore a Society, with its history.
export default function SuspendPanel({ c, onChanged }: { c: C; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [history, setHistory] = useState<{ action: string; reason: string | null; hidden: boolean | null; at: string; by: string | null }[] | null>(null);
  async function act(method: 'POST' | 'DELETE', body: Record<string, unknown>) {
    setBusy(true); setErr('');
    const r = await fetch(`/api/admin/customers/${c.id}/suspend`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(d.error ?? 'Couldn’t save'); return; }
    setOpen(false); setReason(''); onChanged();
  }
  const showHistory = async () => setHistory((await (await fetch(`/api/admin/customers/${c.id}/suspend`)).json()).history ?? []);
  return (
    <div className="mt-3 space-y-2 border-t border-slate-800/60 pt-3 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        {c.overdue_count > 0 && <span className="rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 font-semibold text-rose-300">{c.overdue_count} overdue alert{c.overdue_count === 1 ? '' : 's'}</span>}
        {!c.effective_contact ? <span className="text-amber-300">No contact email (and no owner email)</span>
          : !c.contact_verified && <span className="text-amber-300">Contact not confirmed ({c.contact_email ? 'Society email' : 'owner’s email'})</span>}
        {c.suspended_at ? (
          <>
            <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-bold uppercase tracking-wide text-rose-300">Suspended{c.suspended_hidden ? ' and hidden' : ''}</span>
            <span className="text-slate-400">since {fmt(c.suspended_at)}: {c.suspended_reason}</span>
            <button disabled={busy} onClick={() => { const note = prompt('Restore this Society? Optionally, a note for its Society Admins:', ''); if (note !== null) void act('DELETE', { note }); }}
              className="ml-auto rounded-lg border border-emerald-700/50 px-3 py-1 text-emerald-300 hover:border-emerald-500">Restore</button>
          </>
        ) : (
          <button onClick={() => setOpen(o => !o)} className="ml-auto rounded-lg border border-rose-700/50 px-3 py-1 text-rose-300 hover:border-rose-500">Suspend…</button>
        )}
        <button onClick={showHistory} className="text-slate-500 hover:text-slate-300">History</button>
      </div>
      {open && !c.suspended_at && (
        <div className="space-y-2 rounded-lg border border-rose-700/40 bg-rose-950/10 p-3">
          <p className="text-slate-300">Suspending makes {c.name} read-only and unlisted, and stops new members joining. Its Society Admins are emailed the reason, and see it in an urgent message when they sign in.</p>
          <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} maxLength={1000} placeholder="Reason (the Society Admins will see this), e.g. 4 reports unanswered for over 7 days"
            className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-200" />
          <label className="flex items-center gap-2 text-slate-300"><input type="checkbox" checked={hidden} onChange={e => setHidden(e.target.checked)} className="accent-rose-500" />
            Also hide it from its members (only its Society Admins can open it): for serious cases</label>
          <div className="flex gap-2">
            <button disabled={busy || reason.trim().length < 5} onClick={() => act('POST', { reason, hidden })} className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500 disabled:opacity-40">Suspend {c.name}</button>
            <button onClick={() => setOpen(false)} className="px-2 text-slate-400 hover:text-slate-200">Cancel</button>
          </div>
        </div>
      )}
      {err && <p className="text-rose-400">{err}</p>}
      {history && (
        <ul className="space-y-0.5 text-slate-400">
          {!history.length && <li>No suspensions.</li>}
          {history.map((h, i) => <li key={i}>{fmt(h.at)} · {h.action === 'suspend' ? `Suspended${h.hidden ? ' and hidden' : ''}` : 'Restored'}{h.by ? ` by @${h.by}` : ''}{h.reason ? `: ${h.reason}` : ''}</li>)}
        </ul>
      )}
    </div>
  );
}
