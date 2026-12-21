'use client';

import { useMemo, useState } from 'react';
import { btn, btnGhost, card, plural, smallInput } from './shared';

type Book = { id: string; title: string; authors: string | null; cover: string | null; lt_book: string | null };
type Row = { file: File; preview: string; titleId: string; how: string | null; candidates: string[]; state: 'ready' | 'sending' | 'done' | 'failed' | 'skipped'; error?: string };

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const HOW: Record<string, string> = { librarything: 'LibraryThing ID', isbn: 'ISBN', title: 'title' };

// Librarians: add covers for many books at once. Choose image files; each is matched to a book by the
// LibraryThing book ID, ISBN or title in its name; check the matches; then they're uploaded one by one.
export default function BulkCovers({ sid, onChanged }: { sid: number; onChanged: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const bookById = useMemo(() => new Map(books.map(b => [b.id, b])), [books]);

  async function choose(list: FileList | null) {
    setError(''); setDone('');
    const files = [...(list ?? [])].filter(f => TYPES.includes(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name));
    const other = (list?.length ?? 0) - files.length;
    if (!files.length) { setRows(null); if (list?.length) setError('Choose JPEG, PNG or WebP images. (iPhone HEIC photos: export them as JPEG first.)'); return; }
    setBusy(true);
    const r = await fetch(`/api/societies/${sid}/library/covers`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ names: files.map(f => f.name) }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.error ?? 'Couldn’t match the files');
    setBooks(d.titles);
    rows?.forEach(r => URL.revokeObjectURL(r.preview));
    setRows(files.map((file, i) => {
      const m = d.matches[i];
      return { file, preview: URL.createObjectURL(file), titleId: m.titleId ?? '', how: m.how, candidates: m.candidates ?? [], state: file.size > 5 * 1024 * 1024 ? 'skipped' : 'ready',
        error: file.size > 5 * 1024 * 1024 ? 'Larger than 5 MB' : undefined };
    }));
    if (other) setError(`${plural(other, 'file')} skipped: not a JPEG, PNG or WebP image.`);
  }

  const setRow = (i: number, patch: Partial<Row>) => setRows(rs => rs!.map((r, k) => k === i ? { ...r, ...patch } : r));
  const willSend = (r: Row) => r.state === 'ready' && r.titleId && (replace || !bookById.get(r.titleId)?.cover);
  const toSend = rows?.filter(willSend).length ?? 0;
  const dupes = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of rows ?? []) if (r.titleId) seen.set(r.titleId, (seen.get(r.titleId) ?? 0) + 1);
    return new Set([...seen].filter(([, n]) => n > 1).map(([id]) => id));
  }, [rows]);

  async function upload() {
    if (!rows) return;
    setBusy(true); setDone('');
    let ok = 0, bad = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!willSend(r)) continue;
      setRow(i, { state: 'sending' });
      const fd = new FormData(); fd.set('file', r.file);
      const res = await fetch(`/api/societies/${sid}/library/titles/${r.titleId}/cover`, { method: 'POST', body: fd });
      const d = await res.json().catch(() => ({}));
      if (res.ok) { ok++; setRow(i, { state: 'done' }); setBooks(bs => bs.map(b => b.id === r.titleId ? { ...b, cover: d.cover } : b)); }
      else { bad++; setRow(i, { state: 'failed', error: d.error ?? 'Couldn’t upload it' }); }
    }
    setBusy(false);
    setDone(`${plural(ok, 'cover')} added${bad ? `; ${bad} failed (see below)` : ''}.`);
    if (ok) onChanged();
  }

  const matched = rows?.filter(r => r.titleId).length ?? 0;
  return (
    <section className={`${card} space-y-3 p-4`}>
      <div>
        <h3 className="text-sm font-semibold text-slate-200">Covers in bulk</h3>
        <p className="text-xs text-slate-400">
          Add covers for many books at once: scans, photos or images saved from LibraryThing. Name each file with the book’s
          <strong className="text-slate-300"> LibraryThing book ID</strong> (the “Book ID” column in the export, such as <code>273013290.jpg</code>),
          its <strong className="text-slate-300">ISBN</strong>, or its <strong className="text-slate-300">title</strong>. You’ll see the matches, and can correct them, before anything is uploaded.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => choose(e.target.files)}
          className="text-xs text-slate-300 file:mr-2 file:rounded-md file:border-0 file:bg-slate-700 file:px-3 file:py-1.5 file:text-slate-100" />
        {busy && !rows && <span className="text-xs text-slate-400">Matching…</span>}
      </div>
      {error && <p className="text-xs text-amber-300">{error}</p>}

      {rows && (
        <div className="space-y-2">
          <p className="text-sm text-slate-300">{plural(matched, 'file')} matched to a book, of {rows.length}.{dupes.size ? ` ${plural(dupes.size, 'book has', 'books have')} more than one file: only the last one sent is kept.` : ''}</p>
          <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} className="accent-blue-500" />
            Replace covers books already have (otherwise those are skipped)</label>
          <ul className="max-h-[28rem] divide-y divide-slate-800 overflow-y-auto rounded-lg border border-slate-800">
            {rows.map((r, i) => {
              const b = bookById.get(r.titleId);
              const skipCover = !!b?.cover && !replace && r.state === 'ready';
              return (
                <li key={`${r.file.name}-${i}`} className="flex flex-wrap items-center gap-3 px-3 py-2 text-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r.preview} alt="" className="h-14 w-10 flex-shrink-0 rounded border border-slate-700 object-cover" />
                  <span className="w-40 min-w-0 truncate text-slate-400" title={r.file.name}>{r.file.name}</span>
                  <span className="min-w-0 flex-1">
                    <select value={r.titleId} disabled={r.state !== 'ready'} onChange={e => setRow(i, { titleId: e.target.value, how: e.target.value ? 'chosen' : null })} className={`${smallInput} w-full max-w-md`}>
                      <option value="">Not matched: choose the book…</option>
                      {r.candidates.length > 0 && <optgroup label="Possible matches">{r.candidates.map(id => <option key={`c${id}`} value={id}>{bookById.get(id)?.title}</option>)}</optgroup>}
                      <optgroup label="All books">{books.map(bk => <option key={bk.id} value={bk.id}>{bk.title}{bk.cover ? ' (has a cover)' : ''}</option>)}</optgroup>
                    </select>
                    <span className="mt-0.5 block text-[11px]">
                      {r.state === 'done' ? <span className="text-emerald-300">✓ Cover added</span>
                        : r.state === 'sending' ? <span className="text-sky-300">Uploading…</span>
                        : r.state === 'failed' || r.state === 'skipped' ? <span className="text-rose-300">{r.error}</span>
                        : !r.titleId ? <span className="text-amber-300">{r.candidates.length ? 'Several books could match: choose one' : 'No book matched'}</span>
                        : skipCover ? <span className="text-slate-500">Already has a cover: skipped</span>
                        : <span className="text-slate-500">Matched by {HOW[r.how ?? ''] ?? 'your choice'}{dupes.has(r.titleId) ? ' · another file is for this book too' : ''}</span>}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btn} disabled={busy || !toSend} onClick={upload}>{busy ? 'Uploading…' : `Upload ${plural(toSend, 'cover')}`}</button>
            <button type="button" className={btnGhost} disabled={busy} onClick={() => { setRows(null); setDone(''); setError(''); }}>Clear</button>
            {done && <span className="text-sm text-emerald-300">{done}</span>}
          </div>
        </div>
      )}
    </section>
  );
}
