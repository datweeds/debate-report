'use client';

import { useEffect, useState } from 'react';

// Before using the Society Admin tools: agree the Society Admin obligations
// (when first a Society Admin, and again when they change).
export default function ObligationsGate({ children }: { children: React.ReactNode }) {
  const [d, setD] = useState<{ obligations: string[]; agreed: boolean } | null>(null);
  const [tick, setTick] = useState(false);
  useEffect(() => { fetch('/api/me/admin-obligations').then(r => r.ok ? r.json() : null).then(setD).catch(() => {}); }, []);
  if (!d) return <div className="h-40 animate-pulse rounded-2xl bg-slate-800/40" />;
  if (d.agreed) return <>{children}</>;
  async function agree() {
    const r = await fetch('/api/me/admin-obligations', { method: 'POST' });
    if (r.ok) setD(x => x && { ...x, agreed: true });
  }
  return <ObligationsBox obligations={d.obligations} tick={tick} setTick={setTick} onAgree={agree} />;
}

export function ObligationsBox({ obligations, tick, setTick, onAgree, inline }: {
  obligations: string[]; tick: boolean; setTick: (v: boolean) => void; onAgree?: () => void; inline?: boolean;
}) {
  return (
    <div className={`space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 ${inline ? 'p-3' : 'p-5'}`}>
      <h3 className="text-sm font-semibold text-slate-100">Society Admin obligations</h3>
      <p className="text-xs text-slate-400">Members never need to give an email address. Running a Society is different: it comes with responsibilities to your members and under UK law. As a Society Admin you agree to:</p>
      <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-300">{obligations.map(o => <li key={o}>{o}</li>)}</ol>
      <p className="text-xs text-slate-400">The <a href="/guides/society-admin-procedure" target="_blank" rel="noopener" className="text-blue-400 hover:underline">Society Admin procedure</a> explains how.</p>
      <label className="flex items-start gap-2 text-xs text-slate-200">
        <input type="checkbox" checked={tick} onChange={e => setTick(e.target.checked)} className="mt-0.5 h-4 w-4 accent-blue-600" />
        I agree to these obligations.
      </label>
      {onAgree && <button onClick={onAgree} disabled={!tick} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">Agree and continue</button>}
    </div>
  );
}
