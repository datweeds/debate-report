'use client';

import { useCallback, useEffect, useState } from 'react';
import CloseButton from '@/components/ui/CloseButton';
import { WriteToTeam } from '@/components/messages/Messages';
import { addDays, Availability, btn, btnGhost, Chip, Cover, fmtDay, inputCls, MEDIA_LABEL, Modal, send, showAuthors, smallInput, todayKey,
  type Copy, type Me, type Swatch, type Title } from './shared';

type Member = { id: string; handle: string; name: string | null };

// One book: its details, availability, and what you can do with it.
// Members reserve; librarians lend, take back, renew, message the borrower and manage copies.
export default function TitleDialog({ detailUrl, sid, me, tags, loanDays, onClose, onChanged, onEdit, borrowAction }: {
  detailUrl: string; sid?: number; me?: Me | null; tags: Swatch[]; loanDays?: number;
  onClose: () => void; onChanged?: () => void; onEdit?: (t: Title) => void;
  borrowAction?: React.ReactNode;      // the library link: how to join to borrow
}) {
  const [t, setT] = useState<Title | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [lendCopy, setLendCopy] = useState<Copy | null>(null);
  const [msgLoan, setMsgLoan] = useState<Copy['loan'] | null>(null);
  const [editCopy, setEditCopy] = useState<Copy | null>(null);
  const [notice, setNotice] = useState('');
  const [zoom, setZoom] = useState(false);
  const [holdNote, setHoldNote] = useState<string | null>(null);   // null: no note box
  const [copied, setCopied] = useState(false);
  const api = sid ? `/api/societies/${sid}/library` : '';
  const librarian = !!me?.isLibrarian;

  const load = useCallback(() => fetch(detailUrl)
    .then(async r => ({ ok: r.ok, d: await r.json().catch(() => ({})) }))
    .then(({ ok, d }) => { if (ok) setT(d.title); else setError(d.error ?? 'Couldn’t load this book'); }), [detailUrl]);
  useEffect(() => { void load(); }, [load]);

  async function act(p: Promise<{ ok: boolean; data: Record<string, unknown> }>, done?: (d: Record<string, unknown>) => void, retry?: () => Promise<{ ok: boolean; data: Record<string, unknown> }>) {
    setBusy(true); setError('');
    let r = await p;
    if (!r.ok && retry && String(r.data.error ?? '').endsWith('anyway?') && confirm(String(r.data.error))) r = await retry();
    setBusy(false);
    if (!r.ok) { if (!String(r.data.error ?? '').endsWith('anyway?')) setError(String(r.data.error ?? 'Couldn’t do that')); return false; }
    done?.(r.data); await load(); onChanged?.(); return true;
  }

  const tagById = new Map(tags.map(x => [x.id, x]));
  if (!t) return (
    <Modal onClose={onClose} label="Book"><div className="flex justify-between"><p className="text-sm text-slate-400">{error || 'Loading…'}</p><CloseButton onClick={onClose} /></div></Modal>
  );
  const facts: [string, React.ReactNode][] = ([
    ['Authors', showAuthors(t.authors, 12)], ['Published', [t.publisher, t.year].filter(Boolean).join(', ')], ['Series', t.series],
    ['Pages', t.pages], ['Language', t.language], ['Type', MEDIA_LABEL[t.media]], ['ISBN', [t.isbn13, t.isbn10].filter(Boolean).join(' · ')],
    ['Dewey', t.dewey], ['Library of Congress', t.lcc],
  ] as [string, React.ReactNode][]).filter(([, v]) => v !== null && v !== undefined && v !== '');

  return (
    <Modal onClose={onClose} label={t.title} wide>
      <div className="space-y-4">
        <div className="flex items-start gap-4">
          {t.cover
            ? <button type="button" onClick={() => setZoom(true)} title="View the cover full-screen" className="flex-shrink-0 cursor-zoom-in rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400">
                <Cover t={t} className="h-40 w-28" /></button>
            : <Cover t={t} className="h-40 w-28" />}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-lg font-semibold leading-snug text-slate-100">{t.title}{t.subtitle && <span className="block text-sm font-normal text-slate-400">{t.subtitle}</span>}</h3>
              <CloseButton onClick={onClose} />
            </div>
            <p className="text-sm text-slate-300">{showAuthors(t.authors, 4)}</p>
            <p className="flex flex-wrap items-center gap-x-2 text-xs">
              <button type="button" className="text-blue-400 hover:underline" onClick={async () => {
                // In the Society: the book's own address, which shows as a 📚 chip when pasted into an event, discussion or note
                const url = sid ? `${window.location.origin}/society/${sid}/library?book=${t.id}` : window.location.href;
                try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { window.prompt('Copy this link', url); }
              }}>{copied ? '✓ Link copied' : '🔗 Copy link'}</button>
              {sid && <span className="text-slate-500">Paste it into an event, discussion or note to show the book there, or use 📎 in those to pick it.</span>}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Availability t={t} />
              {t.first_edition && <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">First edition</span>}
              {t.privately_printed && <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">Privately printed</span>}
              {t.tag_ids.map(id => tagById.get(id)).filter(Boolean).map(s => <Chip key={s!.id} s={s!} />)}
            </div>
            {/* Members: reserve */}
            {me && !me.readOnly && sid && t.copies > 0 && t.media !== 'ebook' && (
              <div className="pt-1 text-sm">
                {t.mine?.loan_due ? <p className="text-blue-300">You have this book. It’s due back {fmtDay(t.mine.loan_due)}.</p>
                  : t.mine?.hold ? (
                    <p className="flex flex-wrap items-center gap-2 text-blue-300">
                      {t.mine.hold.status === 'ready' ? `It’s set aside for you until ${fmtDay(t.mine.hold.ready_until)}: ask a librarian for it.` : `You’ve reserved it: you’re ${t.mine.hold.position === 1 ? 'next' : `number ${t.mine.hold.position} in the queue`}.`}
                      <button type="button" disabled={busy} className="text-xs text-slate-400 underline hover:text-slate-200"
                        onClick={() => act(send(`${api}/holds/${t.mine!.hold!.id}`, 'PATCH', { action: 'cancel' }), () => setNotice('Reservation cancelled.'))}>Cancel reservation</button>
                    </p>
                  ) : (
                    <span className="block space-y-1.5">
                      {holdNote !== null && <textarea value={holdNote} onChange={e => setHoldNote(e.target.value)} rows={2} maxLength={2000}
                        placeholder="A note for the librarian (optional): when you’ll collect it, for example" className={inputCls} />}
                      <span className="flex flex-wrap items-center gap-3">
                        <button type="button" disabled={busy} className={btn} onClick={() => act(send(`${api}/holds`, 'POST', { titleId: t.id, note: holdNote?.trim() || undefined }), d => { setHoldNote(null); setNotice(d.status === 'ready'
                          ? 'Reserved, and set aside for you: ask a librarian for it.' : 'Reserved. You’ll be told when it’s ready.'); })}>
                          {t.loanable ? (t.available ? 'Reserve this book' : 'Join the queue') : 'Reserve to read in the library'}
                        </button>
                        {holdNote === null && <button type="button" className="text-xs text-blue-400 hover:underline" onClick={() => setHoldNote('')}>Add a note for the librarian</button>}
                      </span>
                    </span>
                  )}
              </div>
            )}
            {me && !me.readOnly && sid && <div className="pt-1"><WriteToTeam sid={sid} inbox="library" titleId={t.id} label="Ask the librarian about this book" /></div>}
            {borrowAction}
            {notice && <p className="text-xs text-emerald-300">{notice}</p>}
          </div>
        </div>

        {t.description && <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{t.description}</p>}
        {t.notes && <p className="whitespace-pre-line rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-sm text-slate-300"><span className="text-xs text-slate-500">Note: </span>{t.notes}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd className="text-slate-200">{v}</dd></div>)}
          {!!t.genres?.length && <><dt className="text-slate-500">Genre</dt><dd className="text-slate-300">{t.genres.join(' · ')}</dd></>}
          {!!t.subjects.length && <><dt className="text-slate-500">Subjects</dt><dd className="text-slate-300">{t.subjects.join(' · ')}</dd></>}
          {!!t.locations?.length && <><dt className="text-slate-500">Location</dt><dd className="text-slate-200">{t.locations.join(' · ')}</dd></>}
          {librarian && !!t.copy_list?.length && <><dt className="text-slate-500">Collection</dt><dd className="text-slate-200">{[...new Set(t.copy_list.map(c => c.owner?.trim() || 'The Society'))].join(' · ')}</dd></>}
        </dl>

        {/* Librarians: copies, loans, editing */}
        {librarian && sid && t.copy_list && (
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-200">Copies</h4>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btnGhost} disabled={busy} onClick={() => act(send(`${api}/titles/${t.id}/copies`, 'POST', { loanable: t.copy_list!.at(-1)?.loanable ?? true, owner: t.copy_list!.at(-1)?.owner ?? null, location: t.copy_list!.at(-1)?.location ?? null }))}>+ Copy</button>
                {onEdit && <button type="button" className={btnGhost} onClick={() => onEdit(t)}>Edit book</button>}
                <button type="button" className="rounded-lg border border-rose-500/40 px-3 py-1.5 text-sm text-rose-300 hover:bg-rose-500/10" disabled={busy}
                  onClick={async () => { if (confirm(`Remove “${t.title}” from the catalogue?`) && await act(send(`${api}/titles/${t.id}`, 'DELETE'))) onClose(); }}>Remove</button>
              </div>
            </div>
            {!t.copy_list.length && <p className="text-xs text-slate-500">No copies. Add one to lend it.</p>}
            <ul className="space-y-2">
              {t.copy_list.map(c => (
                <li key={c.id} className="rounded-lg border border-slate-800 px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-200">
                      Copy {c.copy_no}
                      <span className="ml-2 text-xs text-slate-500">{[c.owner ? `Collection: ${c.owner}` : 'Collection: the Society’s', c.location, c.loanable ? 'can be borrowed' : 'in-house reading only',
                        c.shelf && `shelf ${c.shelf}`, c.status !== 'available' && c.status].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {!c.loan && c.status === 'available' && c.loanable && <button type="button" className={btn} onClick={() => setLendCopy(c)}>Lend</button>}
                      <button type="button" className="text-xs text-slate-400 hover:text-slate-200" onClick={() => setEditCopy(c)}>Edit</button>
                    </span>
                  </div>
                  {c.note && <p className="mt-1 text-xs text-slate-400">{c.note}</p>}
                  {c.loan && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-900/60 px-2 py-1.5">
                      <span className="text-xs">
                        <span className="text-slate-300">On loan to {c.loan.borrower ? <strong>{c.loan.borrower.name || `@${c.loan.borrower.handle}`}</strong> : 'a member'}</span>
                        {c.loan.borrower?.name && <span className="text-slate-500"> @{c.loan.borrower.handle}</span>}
                        <span className={c.loan.days_late ? 'ml-1 text-rose-300' : 'ml-1 text-slate-400'}>· due {fmtDay(c.loan.due_on)}{c.loan.days_late ? ` (${c.loan.days_late} days late)` : ''}</span>
                      </span>
                      <span className="flex flex-wrap gap-1.5">
                        <button type="button" className={btnGhost} disabled={busy} onClick={() => act(send(`${api}/loans/${c.loan!.id}`, 'PATCH', { action: 'return' }), d => setNotice(
                          `Returned${d.late ? ' (late)' : ''}.${d.setAsideFor ? ` Set it aside for @${d.setAsideFor}, who reserved it.` : ''}`))}>Take back</button>
                        <button type="button" className={btnGhost} disabled={busy} onClick={() => act(send(`${api}/loans/${c.loan!.id}`, 'PATCH', { action: 'renew' }),
                          d => setNotice(`Renewed until ${fmtDay(String(d.dueOn))}.`), () => send(`${api}/loans/${c.loan!.id}`, 'PATCH', { action: 'renew', override: true }))}>Renew</button>
                        {c.loan.borrower && <button type="button" className={btnGhost} onClick={() => setMsgLoan(c.loan)}>Message</button>}
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <p className="text-sm text-rose-300">{error}</p>}
      </div>

      {zoom && t.cover && <CoverViewer src={t.cover} title={t.title} onClose={() => setZoom(false)} />}
      {lendCopy && sid && <LendDialog sid={sid} copy={lendCopy} title={t} loanDays={loanDays ?? 28} onClose={() => setLendCopy(null)}
        onDone={async msg => { setLendCopy(null); setNotice(msg); await load(); onChanged?.(); }} />}
      {msgLoan && sid && <MessageDialog sid={sid} loan={msgLoan} title={t.title} onClose={() => setMsgLoan(null)} onSent={m => { setMsgLoan(null); setNotice(m); }} />}
      {editCopy && sid && <CopyDialog sid={sid} copy={editCopy} onClose={() => setEditCopy(null)} onDone={async () => { setEditCopy(null); await load(); onChanged?.(); }} />}
    </Modal>
  );
}

// ── Lend a copy to a member ──
function LendDialog({ sid, copy, title, loanDays, onClose, onDone }: { sid: number; copy: Copy; title: Title; loanDays: number; onClose: () => void; onDone: (msg: string) => void }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [find, setFind] = useState('');
  const [who, setWho] = useState<Member | null>(null);
  const [due, setDue] = useState(addDays(todayKey(), loanDays));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void fetch(`/api/societies/${sid}/members`).then(r => r.json()).then(d => setMembers(d.members ?? [])); }, [sid]);
  const f = find.trim().toLowerCase();
  const shown = members.filter(m => !f || m.handle.toLowerCase().includes(f) || (m.name ?? '').toLowerCase().includes(f)).slice(0, 30);
  async function lend(override = false) {
    if (!who) return;
    setBusy(true); setError('');
    const r = await send(`/api/societies/${sid}/library/loans`, 'POST', { copyId: copy.id, borrowerId: who.id, dueOn: due, override });
    setBusy(false);
    if (r.ok) return onDone(`Lent to ${who.name || `@${who.handle}`}, due back ${fmtDay(due)}.`);
    const e = String(r.data.error ?? 'Couldn’t lend it');
    if (e.endsWith('anyway?') && confirm(e)) return lend(true);
    setError(e);
  }
  return (
    <Modal onClose={onClose} label="Lend" keepOpen>
      <div className="space-y-3">
        <div className="flex justify-between"><h3 className="text-base font-semibold text-slate-100">Lend “{title.title}” (copy {copy.copy_no})</h3><CloseButton onClick={onClose} /></div>
        <input value={find} onChange={e => { setFind(e.target.value); setWho(null); }} placeholder="Find a member by name or @handle" className={inputCls} autoFocus />
        <ul className="max-h-56 overflow-y-auto rounded-lg border border-slate-800">
          {shown.map(m => (
            <li key={m.id}><button type="button" onClick={() => setWho(m)} className={`w-full px-3 py-1.5 text-left text-sm hover:bg-slate-800 ${who?.id === m.id ? 'bg-blue-500/15 text-blue-200' : 'text-slate-200'}`}>
              {m.name || `@${m.handle}`}{m.name && <span className="ml-1 text-xs text-slate-500">@{m.handle}</span>}</button></li>
          ))}
          {!shown.length && <li className="px-3 py-3 text-xs text-slate-500">No member matches. Only members can borrow: they join the Society first.</li>}
        </ul>
        <label className="flex items-center gap-2 text-sm text-slate-300">Due back <input type="date" value={due} min={todayKey()} onChange={e => setDue(e.target.value)} className={smallInput} /></label>
        {error && <p className="text-sm text-rose-300">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="button" className={btn} disabled={!who || busy} onClick={() => lend()}>{who ? `Lend to ${who.name || `@${who.handle}`}` : 'Choose a member'}</button></div>
      </div>
    </Modal>
  );
}

// ── Message a borrower (by email if they have one, else a notification) ──
export function MessageDialog({ sid, loan, title, onClose, onSent }: { sid: number; loan: NonNullable<Copy['loan']>; title: string; onClose: () => void; onSent: (m: string) => void }) {
  const late = loan.days_late > 0;
  const [text, setText] = useState(late ? `“${title}” was due back on ${fmtDay(loan.due_on)}. Could you return it, or let me know if you need longer?` : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const who = loan.borrower ? (loan.borrower.name || `@${loan.borrower.handle}`) : 'the borrower';
  return (
    <Modal onClose={onClose} label="Message" keepOpen>
      <div className="space-y-3">
        <div className="flex justify-between"><h3 className="text-base font-semibold text-slate-100">Message {who}</h3><CloseButton onClick={onClose} /></div>
        <p className="text-xs text-slate-400">Sent by email if they have a confirmed address, and as a notification on their devices. Your own email address isn’t shared. The message itself isn’t kept.</p>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={5} maxLength={2000} className={inputCls} autoFocus />
        {error && <p className="text-sm text-rose-300">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="button" className={btn} disabled={busy || !text.trim()} onClick={async () => {
            setBusy(true); setError('');
            const r = await send(`/api/societies/${sid}/library/loans/${loan.id}`, 'PATCH', { action: 'contact', message: text });
            setBusy(false);
            if (!r.ok) return setError(String(r.data.error ?? 'Couldn’t send it'));
            const ch = (r.data.channels as string[]) ?? [];
            onSent(`Sent to ${who} by ${ch.map(c => c === 'push' ? 'notification' : 'email').join(' and ')}.`);
          }}>Send</button></div>
      </div>
    </Modal>
  );
}

// ── Edit a copy ──
function CopyDialog({ sid, copy, onClose, onDone }: { sid: number; copy: Copy; onClose: () => void; onDone: () => void }) {
  const [owner, setOwner] = useState(copy.owner ?? '');
  const [shelf, setShelf] = useState(copy.shelf ?? '');
  const [location, setLocation] = useState(copy.location ?? '');
  const [note, setNote] = useState(copy.note ?? '');
  const [loanable, setLoanable] = useState(copy.loanable);
  const [status, setStatus] = useState(copy.status);
  const [error, setError] = useState('');
  const url = `/api/societies/${sid}/library/copies/${copy.id}`;
  return (
    <Modal onClose={onClose} label="Copy" keepOpen>
      <div className="space-y-3">
        <div className="flex justify-between"><h3 className="text-base font-semibold text-slate-100">Copy {copy.copy_no}</h3><CloseButton onClick={onClose} /></div>
        <label className="block text-xs text-slate-400">Collection (leave empty if it’s the Society’s)<input value={owner} onChange={e => setOwner(e.target.value)} className={inputCls} placeholder="The Society" /></label>
        <label className="block text-xs text-slate-400">Location (where it’s kept: a house, a hall)<input value={location} onChange={e => setLocation(e.target.value)} className={inputCls} /></label>
        <label className="block text-xs text-slate-400">Shelf<input value={shelf} onChange={e => setShelf(e.target.value)} className={inputCls} /></label>
        <label className="block text-xs text-slate-400">Note for librarians (condition, missing pages…)<input value={note} onChange={e => setNote(e.target.value)} className={inputCls} /></label>
        <label className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={loanable} onChange={e => setLoanable(e.target.checked)} className="accent-blue-500" />Can be borrowed (otherwise in-house reading only)</label>
        <label className="flex items-center gap-2 text-sm text-slate-300">Status
          <select value={status} onChange={e => setStatus(e.target.value)} className={smallInput} disabled={!!copy.loan}>
            <option value="available">On the shelf</option><option value="missing">Missing</option><option value="withdrawn">Withdrawn</option>
          </select></label>
        {error && <p className="text-sm text-rose-300">{error}</p>}
        <div className="flex items-center justify-between gap-2">
          <button type="button" className="text-xs text-rose-300 hover:underline" disabled={!!copy.loan} onClick={async () => {
            if (!confirm(`Delete copy ${copy.copy_no}? Its past loans stay in the statistics.`)) return;
            const r = await send(url, 'DELETE'); if (r.ok) onDone(); else setError(String(r.data.error ?? 'Couldn’t delete it'));
          }}>Delete copy</button>
          <span className="flex gap-2"><button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
            <button type="button" className={btn} onClick={async () => {
              const r = await send(url, 'PATCH', { owner, shelf, note, location, loanable, status }); if (r.ok) onDone(); else setError(String(r.data.error ?? 'Couldn’t save'));
            }}>Save</button></span>
        </div>
      </div>
    </Modal>
  );
}

// A cover, full-screen. A click anywhere or Escape closes it (and only it, not the book's details).
function CoverViewer({ src, title, onClose }: { src: string; title: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={`Cover of ${title}`} onClick={e => { e.stopPropagation(); onClose(); }}
      className="fixed inset-0 z-[90] flex cursor-zoom-out items-center justify-center bg-black/90 p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={`Cover of ${title}`} className="max-h-[95vh] max-w-[95vw] rounded-md object-contain shadow-2xl" />
      <span className="absolute right-4 top-3 text-sm text-slate-300">Close ✕</span>
    </div>
  );
}
