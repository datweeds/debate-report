'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from './AuthProvider';

type S = { id: number; name: string; slug: string | null; suspended_at: string; reason: string | null; hidden: boolean };

// When a Society Admin signs in and one of their Societies is suspended: an urgent
// message, once per browser session (and the banner in the Society stays).
export default function SuspendedAlert() {
  const { user } = useAuth();
  const [list, setList] = useState<S[]>([]);
  useEffect(() => {
    if (!user) { setList([]); return; }
    fetch('/api/me/suspended').then(r => r.ok ? r.json() : { societies: [] }).then(d => {
      const seen = (() => { try { return sessionStorage.getItem('nv_suspended_seen') ?? ''; } catch { return ''; } })();
      const key = (d.societies as S[]).map(s => `${s.id}@${s.suspended_at}`).join(',');
      if (key && key !== seen) setList(d.societies);
    }).catch(() => {});
  }, [user]);
  if (!list.length) return null;
  const close = () => {
    try { sessionStorage.setItem('nv_suspended_seen', list.map(s => `${s.id}@${s.suspended_at}`).join(',')); } catch { /* storage blocked */ }
    setList([]);
  };
  const when = (d: string) => new Date(d).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 p-4" role="alertdialog" aria-modal="true" aria-labelledby="suspended-h">
      <div className="w-full max-w-lg space-y-4 rounded-2xl border border-rose-600/60 bg-dr-card p-6 shadow-2xl">
        <p className="text-xs font-bold uppercase tracking-widest text-rose-400">Urgent</p>
        <h2 id="suspended-h" className="text-xl font-bold text-slate-100">{list.length === 1 ? `${list[0].name} has been suspended` : 'Your Societies have been suspended'}</h2>
        {list.map(s => (
          <div key={s.id} className="space-y-1 rounded-lg border border-slate-700 bg-slate-900/60 p-3 text-sm">
            {list.length > 1 && <p className="font-semibold text-slate-100">{s.name}</p>}
            <p className="text-slate-300">Suspended by the new.vote team on <strong>{when(s.suspended_at)}</strong>.</p>
            {s.reason && <p className="text-slate-300"><span className="text-slate-500">Reason:</span> {s.reason}</p>}
            <p className="text-xs text-slate-400">Until it&apos;s resolved, nothing new can be added, it isn&apos;t listed, and no one new can join{s.hidden ? '. Its members can’t open it either: only its Society Admins can' : ''}.</p>
          </div>
        ))}
        <p className="text-sm text-slate-200">Please contact the new.vote team <strong>as soon as possible</strong> to resolve this.</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/contact" onClick={close} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500">Contact the new.vote team</Link>
          <Link href="/dashboard/scanner" onClick={close} className="rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-200 hover:border-slate-400">Review the alerts</Link>
          <button onClick={close} className="px-3 py-2 text-sm text-slate-400 hover:text-slate-200">I understand</button>
        </div>
      </div>
    </div>
  );
}
