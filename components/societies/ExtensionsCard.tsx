'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

type Ext = { key: string; name: string; tagline: string; plan: string; planName: string; status: string; included: boolean; byInvitation?: boolean; canSwitchOn?: boolean };

// Manage Society: switch extensions on or off. Extensions are optional add-ons, off until switched on;
// switching one off hides it and keeps its data.
export default function ExtensionsCard({ societyId }: { societyId: number }) {
  const [list, setList] = useState<Ext[] | null>(null);
  const [on, setOn] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  useEffect(() => {
    void fetch(`/api/manage/societies/${societyId}/extensions`).then(r => r.json()).then(d => { setList(d.extensions ?? []); setOn(d.enabled ?? []); });
  }, [societyId]);

  async function toggle(e: Ext) {
    const next = !on.includes(e.key);
    if (!next && !confirm(`Switch ${e.name} off? It disappears for everyone; its data is kept and comes back if you switch it on again.`)) return;
    setError(''); setSaved('');
    const r = await fetch(`/api/manage/societies/${societyId}/extensions`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: e.key, on: next }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(d.error ?? 'Couldn’t save'); return; }
    setOn(d.enabled ?? []); setSaved(next ? `${e.name} is on: find it in the Society’s menu.` : `${e.name} is off.`);
  }

  if (!list) return null;
  return (
    <div className="rounded-2xl border border-slate-800 bg-dr-card p-5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-200">Extensions <span className="ml-1 rounded-full bg-lime-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-lime-300">New</span></h2>
        <Link href="/extensions" className="text-xs text-blue-400 hover:underline">About extensions</Link>
      </div>
      <p className="mb-4 text-xs text-slate-500">Optional add-ons for Societies that need them, made by new.vote. They’re off until you switch them on.</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {list.map(e => {
          const isOn = on.includes(e.key);
          return (
            <li key={e.key} className={`rounded-xl border px-3 py-2.5 ${isOn ? 'border-blue-500/40 bg-blue-500/5' : 'border-slate-800'}`}>
              <div className="flex items-start gap-3">
                <button type="button" role="switch" aria-checked={isOn} aria-label={`${e.name}: ${isOn ? 'on' : 'off'}`} onClick={() => toggle(e)} disabled={!isOn && (!e.included || e.canSwitchOn === false)}
                  className={`mt-0.5 flex h-5 w-9 flex-shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-40 ${isOn ? 'bg-blue-600' : 'bg-slate-700'}`}>
                  <span className={`h-4 w-4 rounded-full bg-white transition-transform ${isOn ? 'translate-x-4' : ''}`} />
                </button>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-100">{e.name}
                    <span className="rounded-full bg-slate-700/70 px-1.5 py-0.5 text-[10px] text-slate-300">{e.planName} plan</span>
                    {e.status === 'beta' && <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">Beta</span>}
                    {e.byInvitation && <span className="rounded-full bg-slate-700/70 px-1.5 py-0.5 text-[10px] text-slate-300">By invitation</span>}</span>
                  <span className="block text-xs text-slate-500">{e.tagline}</span>
                  <Link href={`/extensions/${e.key}`} className="text-[11px] text-blue-400 hover:underline">What it does and stores</Link>
                  {e.canSwitchOn === false && !isOn && <span className="block text-[11px] text-slate-400">Being tried out: the new.vote team switches it on.</span>}
                  {!e.included && !isOn && <span className="block text-[11px] text-amber-300">Included in the {e.planName} plan. <Link href="/pricing" className="underline">See plans</Link></span>}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}
      {saved && <p className="mt-2 text-xs text-emerald-300">{saved}</p>}
    </div>
  );
}
