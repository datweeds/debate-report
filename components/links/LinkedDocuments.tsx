'use client';

import { useCallback, useEffect, useState } from 'react';
import NoteViewer from '@/components/documents/NoteViewer';
import { Chip } from '@/components/tasks/shared';

// Documents linked Societies have pushed to this one: read-only, always the current version,
// in a section of their own under this Society's documents. Folders open in place. Each document
// shows the sending Society's tags. With `find` (the Documents page's Find at the top level), it
// lists what matches instead: the words, and tags by name.

type Doc = {
  id: string; kind: 'file' | 'link' | 'note'; title: string; description: string | null; url: string | null; file_name: string | null; mime_type: string | null;
  size_bytes: number | null; created_at: string; updated_at: string | null;
  tags?: { id: string; name: string; color: string }[];
  from?: { id: number; name: string }; folder_path?: string;   // Find results: whose it is, and where
};
type Folder = { id: string; name: string; item_count: number };
type Sender = { from: { id: number; name: string }; folders: Folder[]; items: Doc[] };
type Inside = { from: { id: number; name: string }; folderId: string; path: { id: string; name: string }[]; folders: Folder[]; items: Doc[] };

const FOLDER = 'M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z';
function bytes(n: number | null) {
  if (n == null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`;
}
const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function LinkedDocuments({ societyId, find }: { societyId: number; find?: { q: string; tags: string[] } }) {
  const base = `/api/societies/${societyId}/documents/linked`;
  const [senders, setSenders] = useState<Sender[] | null>(null);
  const [inside, setInside] = useState<Inside | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState<{ title: string; body: string; byline: string } | null>(null);
  const [found, setFound] = useState<{ key: string; items: Doc[]; total: number } | null>(null);
  const findKey = find ? new URLSearchParams([['find', '1'], ['q', find.q], ...find.tags.map(t => ['tag', t])]).toString() : '';
  useEffect(() => {
    if (!findKey) return;
    const t = setTimeout(() => {
      void fetch(`${base}?${findKey}`).then(r => (r.ok ? r.json() : { items: [], total: 0 })).then(d => setFound({ key: findKey, items: d.items ?? [], total: d.total ?? 0 }));
    }, 250);
    return () => clearTimeout(t);
  }, [findKey, base]);

  useEffect(() => {
    void fetch(base).then(r => (r.ok ? r.json() : { senders: [] })).then(d => setSenders(d.senders ?? []));
  }, [base]);

  const openFolder = useCallback((owner: number, folderId: string | null) => {
    setError('');
    if (!folderId) { setInside(null); return; }
    void fetch(`${base}?owner=${owner}&folder=${folderId}`).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? 'Couldn’t open that folder.'); return; }
      setInside(d);
    });
  }, [base]);

  async function openNote(d: Doc, from: string) {
    const r = await fetch(`${base}/${d.id}?as=note`);
    if (!r.ok) { setError('That note couldn’t be opened.'); return; }
    const { note: n } = await r.json();
    setNote({ title: n.title, body: n.body ?? '', byline: `From ${from} · ${day(n.updated_at ?? n.created_at)}${n.updated_at ? ' (edited)' : ''}` });
  }

  const tagChips = (d: Doc) => (d.tags ?? []).map(t => <Chip key={t.id} s={t} />);

  const docRow = (d: Doc, from: string) => (
    <li key={d.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-800/30">
      <span className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-[9px] font-bold ${d.kind === 'link' ? 'bg-sky-500/15 text-sky-300' : d.kind === 'note' ? 'bg-teal-500/15 text-teal-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
        {d.kind === 'link' ? 'LINK' : d.kind === 'note' ? 'NOTE' : (d.file_name?.split('.').pop() ?? 'FILE').toUpperCase().slice(0, 4)}
      </span>
      <span className="min-w-0 flex-1" title={d.description || undefined}>
        {d.kind === 'note' ? (
          <button type="button" onClick={() => void openNote(d, from)} className="block max-w-full truncate text-left text-sm font-medium text-slate-100 hover:text-blue-300">{d.title}</button>
        ) : (
          <a href={`${base}/${d.id}?as=${d.kind === 'link' ? 'open' : 'file'}`} target="_blank" rel="noopener noreferrer"
            className="block max-w-full truncate text-sm font-medium text-slate-100 hover:text-blue-300">{d.title}</a>
        )}
        {(d.tags ?? []).length > 0 && <span className="mt-0.5 flex flex-wrap gap-1">{tagChips(d)}</span>}
        <span className="block truncate text-xs text-slate-500">
          {d.kind === 'file' ? `${d.file_name ?? ''} · ${bytes(d.size_bytes)}` : d.kind === 'note' ? 'Note' : (d.url?.startsWith('http') ? new URL(d.url).hostname : 'Link')}
          {' · '}{day(d.updated_at ?? d.created_at)}{d.description ? ` · ${d.description}` : ''}
        </span>
        {d.from && <span className="block truncate text-[11px] text-sky-300/80">↘ Shared by {d.from.name}{d.folder_path ? ` · 📁 ${d.folder_path}` : ''}</span>}
      </span>
      {d.kind === 'file' && (
        <a href={`${base}/${d.id}?as=download`} title="Download" aria-label="Download" className="rounded p-1 text-blue-400 hover:bg-slate-700/50 hover:text-blue-300">
          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" /></svg>
        </a>
      )}
    </li>
  );
  const folderRow = (f: Folder, owner: number) => (
    <li key={f.id}>
      <button type="button" onClick={() => openFolder(owner, f.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-800/30">
        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300">
          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d={FOLDER} /></svg>
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-slate-100">{f.name}</span>
          <span className="text-xs text-slate-500">{f.item_count} item{f.item_count === 1 ? '' : 's'}</span>
        </span>
      </button>
    </li>
  );

  if (find) {
    if (!found || found.key !== findKey || !found.total) return null;
    return (
      <section className="overflow-hidden rounded-2xl border border-sky-500/30 bg-dr-card">
        <div className="border-b border-sky-500/20 bg-sky-500/10 px-4 py-2 text-xs text-sky-200">
          <span className="font-semibold uppercase tracking-wide">Shared with this Society</span>
          <span className="ml-2 text-slate-400">{found.total} found{found.total > found.items.length ? `, showing the first ${found.items.length}` : ''}</span>
        </div>
        <ul className="divide-y divide-slate-800/60">{found.items.map(d => docRow(d, d.from?.name ?? ''))}</ul>
        {note && <NoteViewer title={note.title} html={note.body} byline={note.byline} onClose={() => setNote(null)} />}
      </section>
    );
  }
  if (!senders?.length) return null;
  return (
    <div className="space-y-3">
      {(inside ? [inside] : senders).map(s => (
        <section key={s.from.id} className="overflow-hidden rounded-2xl border border-sky-500/30 bg-dr-card">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-sky-500/20 bg-sky-500/10 px-4 py-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-sky-200">Shared by {s.from.name}</span>
            <span className="text-[11px] text-slate-400">read-only, always the latest version</span>
          </div>
          {inside && (
            <nav className="flex flex-wrap items-center gap-1 border-b border-slate-800 px-4 py-2 text-xs" aria-label="Folder path">
              <button type="button" onClick={() => openFolder(inside.from.id, null)} className="text-blue-400 hover:underline">All shared</button>
              {inside.path.map((p, n) => (
                <span key={p.id} className="flex items-center gap-1 text-slate-500">›
                  {n === inside.path.length - 1 ? <span className="text-slate-200">{p.name}</span>
                    : <button type="button" onClick={() => openFolder(inside.from.id, p.id)} className="text-blue-400 hover:underline">{p.name}</button>}
                </span>
              ))}
            </nav>
          )}
          {s.folders.length + s.items.length === 0 ? <p className="px-4 py-4 text-sm text-slate-500">This folder is empty.</p> : (
            <ul className="divide-y divide-slate-800/60">
              {s.folders.map(f => folderRow(f, s.from.id))}
              {s.items.map(d => docRow(d, s.from.name))}
            </ul>
          )}
        </section>
      ))}
      {error && <p className="text-xs text-rose-400">{error}</p>}
      {note && <NoteViewer title={note.title} html={note.body} byline={note.byline} onClose={() => setNote(null)} />}
    </div>
  );
}
