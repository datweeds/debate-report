'use client';

import { useEffect, useState } from 'react';
import { ObligationsBox } from './ObligationsGate';

type Offer = { society_id: number; society_name: string; created_at: string; offered_by: string | null };

// "You've been asked to be a Society Admin": accept (agreeing the obligations) or decline.
// With `societyId`, only that Society's offer (shown inside the Society); without, all of them.
export default function AdminOfferBanner({ societyId }: { societyId?: number }) {
  const [d, setD] = useState<{ offers: Offer[]; agreed: boolean; obligations: string[] } | null>(null);
  const [tick, setTick] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    fetch(`/api/me/admin-offers${societyId ? `?society=${societyId}` : ''}`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).then(setD).catch(() => {});
  }, [societyId]);
  if (!d?.offers?.length) return null;

  async function answer(o: Offer, accept: boolean) {
    setErr('');
    const r = await fetch('/api/me/admin-offers', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ societyId: o.society_id, accept, agree: accept && !d!.agreed ? tick : undefined }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? 'That didn’t work'); return; }
    if (accept) { window.location.href = `/dashboard/societies?society=${o.society_id}`; return; }
    setD(x => x && { ...x, offers: x.offers.filter(y => y.society_id !== o.society_id) });
  }

  return (
    <div className="mb-4 space-y-3">
      {d.offers.map(o => (
        <div key={o.society_id} className="rounded-2xl border border-blue-500/30 bg-blue-500/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-200">
              {o.offered_by ? <>@{o.offered_by} has asked you</> : 'You’ve been asked'} to be a Society Admin of <strong>{o.society_name}</strong>.
            </p>
            <span className="flex gap-2">
              {open === o.society_id || d.agreed ? (
                <button onClick={() => void answer(o, true)} disabled={!d.agreed && !tick}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40">Accept</button>
              ) : (
                <button onClick={() => setOpen(o.society_id)} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500">Accept…</button>
              )}
              <button onClick={() => void answer(o, false)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800">Decline</button>
            </span>
          </div>
          {d.agreed
            ? <p className="mt-1 text-xs text-slate-400">You’ve already agreed the <a href="/guides/society-admin-procedure" target="_blank" rel="noopener" className="text-blue-400 hover:underline">Society Admin obligations</a>; they’ll apply here too.</p>
            : open === o.society_id && <div className="mt-3"><ObligationsBox obligations={d.obligations} tick={tick} setTick={setTick} inline /></div>}
          {err && <p className="mt-2 text-xs text-rose-400">{err}</p>}
        </div>
      ))}
    </div>
  );
}
