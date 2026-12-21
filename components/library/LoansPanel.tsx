'use client';

import { useCallback, useEffect, useState } from 'react';
import { MessageDialog } from './TitleDialog';
import Link from 'next/link';
import { WriteToTeam } from '@/components/messages/Messages';
import { btnGhost, card, Cover, fmtDay, plural, send, showAuthors } from './shared';

type Loan = {
  id: string; title_id: string; title: string; authors: string | null; cover: string | null; copy_no: number | null;
  borrower: { id: string; handle: string; name: string | null; email: boolean; push: boolean } | null;
  out_at: string; due_on: string; returned_at: string | null; late: boolean | null; renewals: number; days_left: number; contacted_at: string | null;
};
type Hold = { id: string; title_id: string; title: string; available: number; status: string; placed_at: string; ready_until: string | null;
  member: { id: string; handle: string; name: string | null } | null };

const who = (b: { handle: string; name: string | null } | null) => b ? (b.name || `@${b.handle}`) : 'Forgotten';

// Librarians: who has what, what's overdue, contacting borrowers, recent returns.
export function LoansPanel({ sid, onOpen, reloadKey, onChanged }: { sid: number; onOpen: (id: string) => void; reloadKey: number; onChanged: () => void }) {
  const [data, setData] = useState<{ current: Loan[]; returned: Loan[] } | null>(null);
  const [show, setShow] = useState<'all' | 'overdue' | 'soon'>('all');
  const [msg, setMsg] = useState<Loan | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => fetch(`/api/societies/${sid}/library/loans`).then(r => r.json()).then(setData), [sid]);
  useEffect(() => { void load(); }, [load, reloadKey]);

  async function act(l: Loan, action: string, extra: Record<string, unknown> = {}) {
    setError(''); setNotice('');
    let r = await send(`/api/societies/${sid}/library/loans/${l.id}`, 'PATCH', { action, ...extra });
    if (!r.ok && String(r.data.error ?? '').endsWith('anyway?') && confirm(String(r.data.error))) r = await send(`/api/societies/${sid}/library/loans/${l.id}`, 'PATCH', { action, override: true });
    if (!r.ok) { if (!String(r.data.error ?? '').endsWith('anyway?')) setError(String(r.data.error ?? 'Couldn’t do that')); return; }
    if (action === 'return') setNotice(`“${l.title}” returned${r.data.late ? ' late' : ''}.${r.data.setAsideFor ? ` Set it aside for @${r.data.setAsideFor}, who reserved it.` : ''}`);
    if (action === 'renew') setNotice(`“${l.title}” renewed until ${fmtDay(String(r.data.dueOn))}.`);
    await load(); onChanged();
  }

  if (!data) return <p className="text-sm text-slate-500">Loading…</p>;
  const cur = data.current.filter(l => show === 'all' || (show === 'overdue' ? l.days_left < 0 : l.days_left >= 0 && l.days_left <= 3));
  const overdue = data.current.filter(l => l.days_left < 0).length, soon = data.current.filter(l => l.days_left >= 0 && l.days_left <= 3).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {([['all', `On loan (${data.current.length})`], ['overdue', `Overdue (${overdue})`], ['soon', `Due within 3 days (${soon})`]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setShow(k)} className={`rounded-full px-3 py-1 ${show === k ? 'bg-blue-600 text-white' : 'border border-slate-700 text-slate-300'}`}>{l}</button>
        ))}
      </div>
      {notice && <p className="text-sm text-emerald-300">{notice}</p>}
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <ul className={`${card} divide-y divide-slate-800`}>
        {cur.map(l => (
          <li key={l.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
            <button type="button" onClick={() => onOpen(l.title_id)}><Cover t={{ cover: l.cover, title: l.title, media: 'book' }} className="h-14 w-10" /></button>
            <div className="min-w-0 flex-1">
              <button type="button" onClick={() => onOpen(l.title_id)} className="block max-w-full truncate text-left text-sm font-medium text-slate-100 hover:underline">{l.title}</button>
              <p className="truncate text-xs text-slate-400">{showAuthors(l.authors, 2)}{l.copy_no ? ` · copy ${l.copy_no}` : ''}</p>
              <p className="text-xs">
                <span className="text-slate-200">{who(l.borrower)}</span>{l.borrower?.name && <span className="text-slate-500"> @{l.borrower.handle}</span>}
                <span className="text-slate-500"> · since {fmtDay(l.out_at)}</span>
                <span className={l.days_left < 0 ? ' font-medium text-rose-300' : l.days_left <= 3 ? ' text-amber-300' : ' text-slate-400'}>
                  {' · '}{l.days_left < 0 ? `${plural(-l.days_left, 'day')} overdue` : l.days_left === 0 ? 'due today' : `due ${fmtDay(l.due_on)}`}</span>
                {l.renewals > 0 && <span className="text-slate-500"> · renewed {l.renewals}×</span>}
              </p>
              {l.borrower && <p className="text-[11px] text-slate-500">
                Can be reached by {[l.borrower.email && 'email', l.borrower.push && 'notification'].filter(Boolean).join(' and ') || <span className="text-amber-300">neither email nor notification: contact them in person</span>}
                {l.contacted_at && ` · last messaged ${fmtDay(l.contacted_at)}`}</p>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={btnGhost} onClick={() => act(l, 'return')}>Take back</button>
              <button type="button" className={btnGhost} onClick={() => act(l, 'renew')}>Renew</button>
              {l.borrower && (l.borrower.email || l.borrower.push) && <button type="button" className={btnGhost} onClick={() => setMsg(l)}>Message</button>}
            </div>
          </li>
        ))}
        {!cur.length && <li className="px-3 py-6 text-center text-sm text-slate-500">{data.current.length ? 'None.' : 'No books are on loan.'}</li>}
      </ul>

      {!!data.returned.length && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-300">Returned recently</h3>
          <p className="text-xs text-slate-500">Who borrowed a book is forgotten after the period set in the library’s rules; the dates stay for the statistics.</p>
          <ul className={`${card} divide-y divide-slate-800 text-sm`}>
            {data.returned.slice(0, 30).map(l => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <button type="button" onClick={() => onOpen(l.title_id)} className="min-w-0 truncate text-left text-slate-200 hover:underline">{l.title}</button>
                <span className="text-xs text-slate-400">{who(l.borrower)} · returned {fmtDay(l.returned_at)}{l.late ? <span className="text-rose-300"> (late)</span> : ' on time'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {msg && msg.borrower && <MessageDialog sid={sid} title={msg.title}
        loan={{ id: msg.id, borrower: msg.borrower, out_at: msg.out_at, due_on: msg.due_on, renewals: msg.renewals, days_late: Math.max(0, -msg.days_left) }}
        onClose={() => setMsg(null)} onSent={m => { setMsg(null); setNotice(m); void load(); }} />}
    </div>
  );
}

// Librarians: the reservation queue.
export function HoldsPanel({ sid, onOpen, reloadKey, onChanged }: { sid: number; onOpen: (id: string) => void; reloadKey: number; onChanged: () => void }) {
  const [holds, setHolds] = useState<Hold[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => fetch(`/api/societies/${sid}/library/holds?all=1`).then(r => r.json()).then(d => setHolds(d.all ?? [])), [sid]);
  useEffect(() => { void load(); }, [load, reloadKey]);
  async function act(h: Hold, action: string) {
    const r = await send(`/api/societies/${sid}/library/holds/${h.id}`, 'PATCH', { action });
    if (!r.ok) return setError(String(r.data.error ?? 'Couldn’t do that'));
    setError(''); await load(); onChanged();
  }
  if (!holds) return <p className="text-sm text-slate-500">Loading…</p>;
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">When a reserved book comes back, it’s set aside for the first member waiting, and they’re told. You can set a copy aside yourself when one is on the shelf.</p>
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <ul className={`${card} divide-y divide-slate-800 text-sm`}>
        {holds.map(h => (
          <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <span className="min-w-0">
              <button type="button" onClick={() => onOpen(h.title_id)} className="block truncate text-left text-slate-100 hover:underline">{h.title}</button>
              <span className="text-xs text-slate-400">{who(h.member)} · reserved {fmtDay(h.placed_at)} · {h.status === 'ready'
                ? <span className="text-emerald-300">set aside until {fmtDay(h.ready_until)}</span> : 'waiting'}</span>
            </span>
            <span className="flex gap-1.5">
              {h.status === 'waiting' && h.available > 0 && <button type="button" className={btnGhost} onClick={() => act(h, 'ready')}>Set aside</button>}
              <button type="button" className="text-xs text-slate-400 hover:text-rose-300" onClick={() => confirm('Cancel this reservation?') && act(h, 'cancel')}>Cancel</button>
            </span>
          </li>
        ))}
        {!holds.length && <li className="px-3 py-6 text-center text-slate-500">No reservations.</li>}
      </ul>
    </div>
  );
}

// A member's own books.
export function MyBooks({ sid, onOpen, reloadKey, onChanged }: { sid: number; onOpen: (id: string) => void; reloadKey: number; onChanged: () => void }) {
  type Mine = { loans: { id: string; title: { id: string; title: string; cover: string | null; authors: string | null; media: 'book' } | null; due_on: string; days_left: number; renewals: number }[];
    holds: { id: string; title: { id: string; title: string; cover: string | null; media: 'book' } | null; status: string; ready_until: string | null; position: number }[] };
  const [d, setD] = useState<Mine | null>(null);
  const load = useCallback(() => fetch(`/api/societies/${sid}/library/holds`).then(r => r.json()).then(setD), [sid]);
  useEffect(() => { void load(); }, [load, reloadKey]);
  if (!d) return <p className="text-sm text-slate-500">Loading…</p>;
  return (
    <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <WriteToTeam sid={sid} inbox="library" label="Message the librarians" />
      <Link href={`/society/${sid}/messages`} className="text-xs text-slate-400 hover:text-slate-200">Your messages →</Link>
    </div>
    <div className="grid gap-4 md:grid-cols-2">
      <section className={`${card} p-4`}>
        <h3 className="mb-2 text-sm font-semibold text-slate-200">Books you have</h3>
        <ul className="space-y-2">
          {d.loans.map(l => l.title && (
            <li key={l.id} className="flex items-center gap-3">
              <Cover t={l.title} className="h-12 w-9" />
              <span className="min-w-0 text-sm"><button type="button" className="block truncate text-left text-slate-100 hover:underline" onClick={() => onOpen(l.title!.id)}>{l.title.title}</button>
                <span className={l.days_left < 0 ? 'text-xs text-rose-300' : 'text-xs text-slate-400'}>{l.days_left < 0 ? `Overdue: it was due ${fmtDay(l.due_on)}` : l.days_left === 0 ? 'Due back today' : `Due back ${fmtDay(l.due_on)}`}</span></span>
            </li>
          ))}
          {!d.loans.length && <li className="text-xs text-slate-500">None at the moment.</li>}
        </ul>
        {!!d.loans.length && <p className="mt-2 text-[11px] text-slate-500">To keep a book longer, ask a librarian to renew it.</p>}
      </section>
      <section className={`${card} p-4`}>
        <h3 className="mb-2 text-sm font-semibold text-slate-200">Your reservations</h3>
        <ul className="space-y-2">
          {d.holds.map(h => h.title && (
            <li key={h.id} className="flex items-center gap-3">
              <Cover t={h.title} className="h-12 w-9" />
              <span className="min-w-0 flex-1 text-sm"><button type="button" className="block truncate text-left text-slate-100 hover:underline" onClick={() => onOpen(h.title!.id)}>{h.title.title}</button>
                <span className="text-xs text-slate-400">{h.status === 'ready' ? <span className="text-emerald-300">Set aside for you until {fmtDay(h.ready_until)}</span> : h.position === 1 ? 'You’re next' : `Number ${h.position} in the queue`}</span></span>
              <button type="button" className="text-xs text-slate-400 hover:text-rose-300" onClick={async () => { await send(`/api/societies/${sid}/library/holds/${h.id}`, 'PATCH', { action: 'cancel' }); await load(); onChanged(); }}>Cancel</button>
            </li>
          ))}
          {!d.holds.length && <li className="text-xs text-slate-500">None. Open a book to reserve it.</li>}
        </ul>
      </section>
    </div>
    </div>
  );
}
