'use client';

import { useEffect, useState } from 'react';

// Society Admin: linked Societies. Invite Societies to receive what this one pushes (each
// accepts once), see how each invitation stands, and answer invitations from others.

type Row = { id: string; name: string; status: string; askedAt: string; at: string | null; lapsesAt: string | null; shared: number };
type State = { sending: Row[]; receiving: Row[] };

const day = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const STATUS: Record<string, [string, string]> = {
  active: ['Accepted', 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'],
  pending: ['No reply yet', 'border-amber-500/40 bg-amber-500/10 text-amber-300'],
  rejected: ['Declined', 'border-rose-500/40 bg-rose-500/10 text-rose-300'],
  lapsed: ['Lapsed: no reply', 'border-slate-600 bg-slate-800 text-slate-400'],
  ended: ['Ended', 'border-slate-600 bg-slate-800 text-slate-400'],
};

export default function LinkedSocietiesCard({ societyId }: { societyId: number }) {
  const url = `/api/manage/societies/${societyId}/links`;
  const [state, setState] = useState<State | null>(null);
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  // Suggestions as the admin types: Societies they own, help run or belong to
  const [suggestions, setSuggestions] = useState<{ id: number; name: string; slug: string | null }[]>([]);
  const [picked, setPicked] = useState<{ id: number; name: string } | null>(null);
  const [showList, setShowList] = useState(false);
  const [hi, setHi] = useState(0);

  useEffect(() => {
    const q = address.trim();
    if (!q || picked) return;
    const t = setTimeout(() => {
      void fetch(`${url}?q=${encodeURIComponent(q)}`).then(r => (r.ok ? r.json() : { suggestions: [] })).then(d => { setSuggestions(d.suggestions ?? []); setHi(0); });
    }, 200);
    return () => clearTimeout(t);
  }, [address, picked, url]);
  const list = picked || !address.trim() ? [] : suggestions;
  const choose = (s: { id: number; name: string }) => { setPicked(s); setAddress(s.name); setShowList(false); };

  useEffect(() => {
    void fetch(url).then(r => (r.ok ? r.json() : null)).then(d => d && setState(d));
  }, [url]);

  async function call(method: string, body?: object, query = '') {
    setBusy(true); setError(''); setNotice('');
    const r = await fetch(url + query, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(d.error ?? 'Couldn’t save'); return null; }
    setState({ sending: d.sending, receiving: d.receiving });
    return d;
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    if (!address.trim()) return;
    const d = await call('POST', { society: picked ? String(picked.id) : address });
    if (d) { setAddress(''); setPicked(null); setNotice(`Invitation sent to ${d.otherName}. Their Society Admins have 5 days to accept.`); }
  }
  async function end(r: Row, sending: boolean) {
    const q = r.status === 'pending' ? `Withdraw the invitation to ${r.name}?`
      : sending ? `Stop sharing with ${r.name}? Everything this Society pushed to them disappears from their Society.`
      : `Stop receiving from ${r.name}? Everything they pushed here disappears from this Society.`;
    if (!confirm(q)) return;
    await call('DELETE', undefined, `?link=${r.id}`);
  }

  if (!state) return null;
  const invites = state.receiving.filter(r => r.status === 'pending');
  const from = state.receiving.filter(r => r.status === 'active');
  return (
    <div className="rounded-2xl border border-slate-800 bg-dr-card p-5">
      <h2 className="text-sm font-semibold text-slate-200">Linked Societies</h2>
      <p className="mb-4 mt-1 text-xs text-slate-500">
        Share chosen events, folders and documents with other Societies. Invite a Society; once its Society Admins accept, you can push items to it
        with the ✈ button on an event, folder or document, with no further approval. They see each item read-only and always up to date; it stays yours.
      </p>

      {invites.length > 0 && (
        <div className="mb-4 space-y-2">
          {invites.map(r => (
            <div key={r.id} className="rounded-xl border border-amber-500/40 bg-amber-500/5 px-3 py-2.5">
              <p className="text-sm text-slate-100"><span className="font-semibold">{r.name}</span> invites this Society to receive what it shares.</p>
              <p className="text-[11px] text-slate-500">Asked {day(r.askedAt)} · lapses {day(r.lapsesAt)} if not answered</p>
              <div className="mt-2 flex gap-2">
                <button disabled={busy} onClick={() => void call('PATCH', { linkId: r.id, accept: true })} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">Accept</button>
                <button disabled={busy} onClick={() => void call('PATCH', { linkId: r.id, accept: false })} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-400 disabled:opacity-50">Decline</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">This Society shares with</h3>
      {state.sending.length ? (
        <ul className="mb-3 divide-y divide-slate-800/70 rounded-xl border border-slate-800">
          {state.sending.map(r => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-slate-100">{r.name}</span>
                <span className="text-[11px] text-slate-500">
                  {r.status === 'pending' ? `Invited ${day(r.askedAt)} · lapses ${day(r.lapsesAt)}`
                    : r.status === 'active' ? `Accepted ${day(r.at)} · ${r.shared} item${r.shared === 1 ? '' : 's'} pushed`
                    : `${day(r.at)}`}
                </span>
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATUS[r.status]?.[1] ?? ''}`}>{STATUS[r.status]?.[0] ?? r.status}</span>
              {(r.status === 'pending' || r.status === 'active') && (
                <button disabled={busy} onClick={() => void end(r, true)} className="text-xs text-slate-400 hover:text-rose-300">{r.status === 'pending' ? 'Withdraw' : 'Stop sharing'}</button>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="mb-3 text-xs text-slate-500">No Societies yet.</p>}

      <form onSubmit={invite} className="flex flex-wrap gap-2">
        <div className="relative min-w-[14rem] flex-1">
          <input value={address} maxLength={300} aria-label="The Society to invite" role="combobox" aria-controls={`link-suggest-${societyId}`} aria-expanded={showList && list.length > 0 ? 'true' : 'false'} aria-autocomplete="list"
            onChange={e => { setAddress(e.target.value); setPicked(null); setShowList(true); }}
            onFocus={() => setShowList(true)} onBlur={() => setTimeout(() => setShowList(false), 150)}
            onKeyDown={e => {
              if (!showList || !list.length) return;
              if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, list.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
              else if (e.key === 'Enter') { e.preventDefault(); choose(list[hi]); }
              else if (e.key === 'Escape') setShowList(false);
            }}
            placeholder="Start typing a Society’s name, or paste its web address"
            className={`w-full rounded-lg border bg-slate-900 px-3 py-1.5 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none ${picked ? 'border-emerald-600/60' : 'border-slate-700'}`} />
          {showList && list.length > 0 && (
            <ul role="listbox" id={`link-suggest-${societyId}`} className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-slate-700 bg-slate-900 shadow-xl">
              {list.map((s, n) => (
                <li key={s.id} role="option" aria-selected={n === hi}>
                  <button type="button" onMouseDown={e => { e.preventDefault(); choose(s); }} onMouseEnter={() => setHi(n)}
                    className={`block w-full px-3 py-1.5 text-left text-sm ${n === hi ? 'bg-blue-600/30 text-slate-100' : 'text-slate-300'}`}>
                    {s.name}{s.slug && <span className="ml-2 text-[11px] text-slate-500">new.vote/society/{s.slug}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="submit" disabled={busy || !address.trim()} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50">Invite</button>
      </form>
      {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
      {notice && <p className="mt-2 text-xs text-emerald-300">{notice}</p>}

      {from.length > 0 && (
        <>
          <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-slate-400">This Society receives from</h3>
          <ul className="divide-y divide-slate-800/70 rounded-xl border border-slate-800">
            {from.map(r => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-slate-100">{r.name}</span>
                  <span className="text-[11px] text-slate-500">Since {day(r.at)} · {r.shared} item{r.shared === 1 ? '' : 's'} shared with you</span>
                </span>
                <button disabled={busy} onClick={() => void end(r, false)} className="text-xs text-slate-400 hover:text-rose-300">Stop receiving</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
