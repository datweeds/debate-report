'use client';

import { useCallback, useEffect, useState } from 'react';
import SwatchManager from '@/components/tasks/Managers';
import BulkCovers from './BulkCovers';
import { btn, btnGhost, card, fmtDay, inputCls, plural, send, smallInput, Toggle, type Me, type Settings, type Swatch } from './shared';

type Person = { id: string; handle: string; name: string | null };
type Preview = {
  format: string; societyOwner: string | null; owners: Record<string, number>;
  summary: { inFile: number; toAdd: number; copies: number; withIsbn: number; inHouse: number; skipped: { line: number; title: string; why: string }[];
    newTags: string[]; privateComments: number; loans: { title: string; patron: string; out: string; due: string }[]; media: Record<string, number> };
  sample: { title: string; subtitle: string | null; authors: string | null; year: number | null; isbn13: string | null; tags: string[]; copies: number; owner: string | null; loanable: boolean }[];
};
const name = (p: Person) => p.name ? `${p.name} (@${p.handle})` : `@${p.handle}`;

// Librarians: import and export, the library link, tags. Society Admins: also the rules and the librarians.
export default function ManagePanel({ sid, me, settings, tags, onChanged }: { sid: number; me: Me; settings: Settings | null; tags: Swatch[]; onChanged: () => void }) {
  const [tagsOpen, setTagsOpen] = useState(false);
  return (
    <div className="space-y-4">
      <ImportExport sid={sid} onChanged={onChanged} />
      <BulkCovers sid={sid} onChanged={onChanged} />
      <LocationCard sid={sid} onChanged={onChanged} />
      <LinkCard sid={sid} />
      <section className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`}>
        <div><h3 className="text-sm font-semibold text-slate-200">Tags</h3><p className="text-xs text-slate-400">{plural(tags.length, 'tag')}: colour-coded subjects or groups for books, which members can filter by.</p></div>
        <button type="button" className={btnGhost} onClick={() => setTagsOpen(true)}>Manage tags</button>
      </section>
      {tagsOpen && <TagManager sid={sid} tags={tags} onChanged={onChanged} onClose={() => setTagsOpen(false)} />}
      <RulesCard sid={sid} canEdit={me.isAdmin} initial={settings} onChanged={onChanged} />
      <LibrariansCard sid={sid} canEdit={me.isAdmin} />
    </div>
  );
}

function TagManager({ sid, tags, onChanged, onClose }: { sid: number; tags: Swatch[]; onChanged: () => void; onClose: () => void }) {
  const [counts, setCounts] = useState<Record<string, { n: number; open: number }> | undefined>();
  useEffect(() => { void fetch(`/api/societies/${sid}/library/tags`).then(r => r.json()).then(d => setCounts(d.counts)); }, [sid]);
  return <SwatchManager title="Library tags" intro="Tags group books by subject, collection or anything useful. Members can filter the catalogue by them." url={`/api/societies/${sid}/library/tags`}
    items={tags} onChanged={onChanged} onClose={onClose} counts={counts} noun="book" openLabel="" />;
}

function ImportExport({ sid, onChanged }: { sid: number; onChanged: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [owner, setOwner] = useState<string>('');
  const [enrich, setEnrich] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ titles: number; copies: number; loans: Preview['summary']['loans'] } | null>(null);
  const [filled, setFilled] = useState('');

  async function post(mode: 'preview' | 'import', f = file, own: string | null = preview ? owner : null) {
    if (!f) return;
    setBusy(true); setError('');
    const fd = new FormData(); fd.set('file', f); fd.set('mode', mode); fd.set('enrich', enrich ? '1' : '0');
    if (own !== null) fd.set('societyOwner', own);
    const r = await fetch(`/api/societies/${sid}/library/import`, { method: 'POST', body: fd });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.error ?? 'Couldn’t read the file');
    if (mode === 'preview') { setPreview(d); setOwner(d.societyOwner ?? ''); }
    else { setDone(d); setPreview(null); setFile(null); onChanged(); }
  }

  return (
    <section className={`${card} space-y-3 p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-200">Import and export</h3>
          <p className="text-xs text-slate-400">Bring a catalogue across from LibraryThing: on LibraryThing, choose <em>Import/Export → Export</em>, then Excel, CSV or tab-separated with all columns. New.vote’s own export can be imported again too. You’ll see what will happen before anything is added.</p>
        </div>
        <span className="flex flex-wrap gap-2">
          <button type="button" className={btnGhost} onClick={async () => {
            const r = await send(`/api/societies/${sid}/library/enrich`, 'POST');
            const n = Number(r.data.started ?? 0);
            setError(''); setDone(null); setFilled(n ? `Filling in ${plural(n, 'book')} in the background: see Analytics for progress.` : 'Nothing to fill in: every book has been looked up.');
          }}>Fill in missing details</button>
          <a href={`/api/societies/${sid}/library/export`} className={btnGhost}>Export as CSV</a>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" accept=".xlsx,.csv,.tsv,.txt" onChange={e => { const f = e.target.files?.[0] ?? null; setFile(f); setPreview(null); setDone(null); if (f) void post('preview', f, null); }}
          className="text-xs text-slate-300 file:mr-2 file:rounded-md file:border-0 file:bg-slate-700 file:px-3 file:py-1.5 file:text-slate-100" />
        {busy && <span className="text-xs text-slate-400">Reading…</span>}
      </div>
      {error && <p className="text-sm text-rose-300">{error}</p>}

      {preview && (
        <div className="space-y-3 rounded-lg border border-slate-700 p-3 text-sm">
          <p className="text-slate-200">{preview.format} file: <strong>{plural(preview.summary.toAdd, 'book')}</strong> ({plural(preview.summary.copies, 'copy', 'copies')}) will be added, of {preview.summary.inFile} rows.
            {' '}{preview.summary.withIsbn} have an ISBN; {preview.summary.inHouse} are for in-house reading only.
            {' '}{Object.entries(preview.summary.media).map(([m, n]) => `${n} ${m}${n === 1 ? '' : 's'}`).join(', ')}.</p>
          {!!Object.keys(preview.owners).length && (
            <label className="block text-xs text-slate-400">The file names these owners. Which one is the Society itself? Each of the others becomes a collection of its own.
              <select value={owner} onChange={e => { setOwner(e.target.value); void post('preview', file, e.target.value); }} className={`${smallInput} mt-1 block`}>
                {Object.entries(preview.owners).map(([o, n]) => <option key={o} value={o}>Owner – {o} ({plural(n, 'copy', 'copies')})</option>)}
                <option value="">None of them (every copy is lent)</option>
              </select></label>
          )}
          {!!preview.summary.newTags.length && <p className="text-xs text-slate-400">New tags: {preview.summary.newTags.join(', ')}.</p>}
          {!!preview.summary.skipped.length && (
            <details className="text-xs text-slate-400"><summary className="cursor-pointer">{plural(preview.summary.skipped.length, 'row')} will be skipped</summary>
              <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-5">{preview.summary.skipped.map(s => <li key={s.line}>Row {s.line}: {s.title || '(no title)'}: {s.why}</li>)}</ul></details>
          )}
          {!!preview.summary.loans.length && (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-100">
              <p>{plural(preview.summary.loans.length, 'book is', 'books are')} marked as on loan in the file. Loans aren’t imported, because they name people: lend them again here, to the member, once they’ve joined.</p>
              <ul className="mt-1 list-disc pl-5">{preview.summary.loans.map((l, i) => <li key={i}>{l.title}: {l.patron}{l.out ? `, since ${fmtDay(l.out)}` : ''}{l.due ? `, due ${fmtDay(l.due)}` : ''}</li>)}</ul>
            </div>
          )}
          {preview.summary.privateComments > 0 && <p className="text-xs text-slate-500">{plural(preview.summary.privateComments, 'private comment')} in the file won’t be imported.</p>}
          <details className="text-xs text-slate-400"><summary className="cursor-pointer">The first few books, as they’ll be added</summary>
            <ul className="mt-1 space-y-1">{preview.sample.map((s, i) => <li key={i}><span className="text-slate-200">{s.title}{s.subtitle ? `: ${s.subtitle}` : ''}</span> · {s.authors ?? 'no author'} · {s.year ?? 'no year'}
              {s.isbn13 ? ` · ISBN ${s.isbn13}` : ''} · {plural(s.copies, 'copy', 'copies')}{s.owner && s.owner !== owner ? ` · collection: ${s.owner}` : ''}{s.loanable ? '' : ' · in-house'}{s.tags.length ? ` · ${s.tags.join(', ')}` : ''}</li>)}</ul></details>
          <Toggle on={enrich} onChange={setEnrich} label="Fill in descriptions, subjects and covers from public sources" hint="Open Library, Google Books and Wikipedia, one book at a time in the background, only where a book’s field is empty. Only the ISBN, title and author are sent." />
          <div className="flex gap-2"><button type="button" className={btn} disabled={busy || !preview.summary.toAdd} onClick={() => post('import')}>{busy ? 'Importing…' : `Import ${plural(preview.summary.toAdd, 'book')}`}</button>
            <button type="button" className={btnGhost} onClick={() => { setPreview(null); setFile(null); }}>Cancel</button></div>
        </div>
      )}
      {filled && <p className="text-xs text-slate-400">{filled}</p>}
      {done && <p className="text-sm text-emerald-300">Imported {plural(done.titles, 'book')} ({plural(done.copies, 'copy', 'copies')}).{enrich ? ' Descriptions and covers are being filled in: see Analytics for progress.' : ''}</p>}
    </section>
  );
}

// Where the books are kept, set on many copies at once
function LocationCard({ sid, onChanged }: { sid: number; onChanged: () => void }) {
  const [location, setLocation] = useState('');
  const [onlyEmpty, setOnlyEmpty] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  async function apply() {
    setBusy(true); setMsg('');
    const r = await send(`/api/societies/${sid}/library/copies/location`, 'POST', { location, onlyEmpty });
    setBusy(false);
    if (!r.ok) return setMsg(String(r.data.error ?? 'Couldn’t set it'));
    setMsg(`${plural(Number(r.data.copies ?? 0), 'copy', 'copies')} now at ${location.trim()}.`); onChanged();
  }
  return (
    <section className={`${card} space-y-2 p-4`}>
      <h3 className="text-sm font-semibold text-slate-200">Location</h3>
      <p className="text-xs text-slate-400">Where the books are kept: members see it on each book and can choose a location under Other filters. Set one copy’s location with Edit beside the copy.</p>
      <div className="flex flex-wrap items-center gap-2">
        <input value={location} onChange={e => setLocation(e.target.value)} placeholder="Twaddell Residence" aria-label="Location" className={`${inputCls} min-w-[14rem] flex-1`} />
        <select value={onlyEmpty ? 'empty' : 'all'} onChange={e => setOnlyEmpty(e.target.value === 'empty')} className={smallInput} aria-label="Which copies">
          <option value="empty">Copies with no location yet</option><option value="all">Every copy</option>
        </select>
        <button type="button" className={btn} disabled={busy || !location.trim()}
          onClick={() => { if (onlyEmpty || confirm(`Set every copy’s location to “${location.trim()}”?`)) void apply(); }}>Set location</button>
      </div>
      {msg && <p className="text-xs text-emerald-300">{msg}</p>}
    </section>
  );
}

function LinkCard({ sid }: { sid: number }) {
  const [link, setLink] = useState<{ created_at: string; expires_at: string | null; uses: number } | null | undefined>(undefined);
  const [made, setMade] = useState<string | null>(null);
  const [days, setDays] = useState<string>('30');
  const [copied, setCopied] = useState(false);
  const load = useCallback(() => fetch(`/api/societies/${sid}/library/link`).then(r => r.json()).then(d => setLink(d.link)), [sid]);
  useEffect(() => { void load(); }, [load]);
  return (
    <section className={`${card} space-y-2 p-4`}>
      <h3 className="text-sm font-semibold text-slate-200">Library link</h3>
      <p className="text-xs text-slate-400">Anyone with this link can search the catalogue and see what’s available, without an account. They never see who has a book. To borrow, they join the Society. Share it on a poster, in an email or on your website. Making a new link stops the old one working.</p>
      {link && <p className="text-xs text-slate-300">A link is live: made {fmtDay(link.created_at)}, {link.expires_at ? `works until ${fmtDay(link.expires_at)}` : 'never expires'}, opened {plural(link.uses, 'time')}.</p>}
      {link === null && <p className="text-xs text-slate-500">No link is live.</p>}
      {made && (
        <div className="flex flex-wrap items-center gap-2">
          <input readOnly value={made} className={`${inputCls} flex-1 font-mono text-xs`} onFocus={e => e.target.select()} />
          <button type="button" className={btnGhost} onClick={async () => { await navigator.clipboard.writeText(made); setCopied(true); }}>{copied ? 'Copied' : 'Copy'}</button>
          <p className="w-full text-[11px] text-amber-300">Copy it now: it isn’t shown again (only a scrambled form is kept).</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select value={days} onChange={e => setDays(e.target.value)} className={smallInput}>
          <option value="7">Works for 7 days</option><option value="30">Works for 30 days</option><option value="90">Works for 90 days</option><option value="365">Works for a year</option><option value="never">Never expires</option>
        </select>
        <button type="button" className={btn} onClick={async () => {
          const r = await send(`/api/societies/${sid}/library/link`, 'POST', { days: days === 'never' ? null : Number(days) });
          if (r.ok) { setMade(String(r.data.url)); setCopied(false); await load(); }
        }}>{link ? 'Make a new link' : 'Make a link'}</button>
        {link && <button type="button" className="text-xs text-rose-300 hover:underline" onClick={async () => { if (!confirm('Switch the library link off? Anyone using it will no longer be able to open the catalogue.')) return; await send(`/api/societies/${sid}/library/link`, 'DELETE'); setMade(null); await load(); }}>Switch off</button>}
      </div>
    </section>
  );
}

function RulesCard({ sid, canEdit, initial, onChanged }: { sid: number; canEdit: boolean; initial: Settings | null; onChanged: () => void }) {
  const [s, setS] = useState<Settings | null>(initial);
  const [msg, setMsg] = useState('');
  if (!s) return null;
  const num = (k: keyof Settings, label: string, min: number, max: number, unit: string) => (
    <label className="flex items-center justify-between gap-2 text-sm text-slate-300">{label}
      <span className="flex items-center gap-1.5"><input type="number" min={min} max={max} value={s[k] as number} disabled={!canEdit}
        onChange={e => setS({ ...s, [k]: Number(e.target.value) })} className={`${smallInput} w-20 text-right`} /><span className="w-12 text-xs text-slate-500">{unit}</span></span></label>
  );
  return (
    <section className={`${card} space-y-2 p-4`}>
      <h3 className="text-sm font-semibold text-slate-200">The library’s rules</h3>
      {!canEdit && <p className="text-xs text-slate-500">Set by the Society Admins.</p>}
      <div className="grid gap-2 sm:grid-cols-2 sm:gap-x-8">
        {num('loan_days', 'Books are lent for', 1, 365, 'days')}
        {num('max_loans', 'A member may have out at once', 1, 50, 'books')}
        {num('max_renewals', 'A loan can be renewed', 0, 20, 'times')}
        {num('hold_days', 'A reserved book is kept for', 1, 60, 'days')}
        {num('keep_borrower_days', 'Who borrowed a book is forgotten after', 0, 730, 'days')}
      </div>
      <Toggle on={s.reminders} onChange={v => canEdit && setS({ ...s, reminders: v })} label="Remind borrowers" hint="Two days before a book is due, on the day, then 1, 7 and 28 days late: by notification, and by email to members who allow reminder emails." />
      {canEdit && <div className="flex items-center gap-2"><button type="button" className={btn} onClick={async () => {
        const r = await send(`/api/societies/${sid}/library/settings`, 'PATCH', s);
        setMsg(r.ok ? 'Saved' : String(r.data.error ?? 'Couldn’t save')); if (r.ok) onChanged();
      }}>Save rules</button>{msg && <span className="text-xs text-slate-400">{msg}</span>}</div>}
    </section>
  );
}

function LibrariansCard({ sid, canEdit }: { sid: number; canEdit: boolean }) {
  const [d, setD] = useState<{ librarians: Person[]; admins: Person[] } | null>(null);
  const [members, setMembers] = useState<Person[]>([]);
  const [pick, setPick] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => fetch(`/api/societies/${sid}/library/librarians`).then(r => r.json()).then(setD), [sid]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (canEdit) void fetch(`/api/societies/${sid}/members`).then(r => r.json()).then(x => setMembers(x.members ?? [])); }, [sid, canEdit]);
  if (!d) return null;
  const taken = new Set([...d.librarians, ...d.admins].map(p => p.id));
  return (
    <section className={`${card} space-y-2 p-4`}>
      <h3 className="text-sm font-semibold text-slate-200">Librarians</h3>
      <p className="text-xs text-slate-400">Librarians catalogue books, lend and take them back, see who has what and contact borrowers. Society Admins are always librarians.</p>
      <ul className="space-y-1 text-sm">
        {d.admins.map(p => <li key={p.id} className="text-slate-300">{name(p)} <span className="text-xs text-slate-500">Society Admin</span></li>)}
        {d.librarians.map(p => (
          <li key={p.id} className="flex items-center gap-2 text-slate-200">{name(p)}
            {canEdit && <button type="button" className="text-xs text-slate-500 hover:text-rose-300" onClick={async () => { await send(`/api/societies/${sid}/library/librarians?userId=${p.id}`, 'DELETE'); await load(); }}>Remove</button>}</li>
        ))}
      </ul>
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <select value={pick} onChange={e => setPick(e.target.value)} className={smallInput}>
            <option value="">Choose a member…</option>
            {members.filter(m => !taken.has(m.id)).map(m => <option key={m.id} value={m.id}>{name(m)}</option>)}
          </select>
          <button type="button" className={btnGhost} disabled={!pick} onClick={async () => {
            const r = await send(`/api/societies/${sid}/library/librarians`, 'POST', { userId: pick });
            if (!r.ok) return setError(String(r.data.error ?? 'Couldn’t add them'));
            setPick(''); setError(''); await load();
          }}>Make librarian</button>
          {error && <span className="text-xs text-rose-300">{error}</span>}
        </div>
      )}
    </section>
  );
}
