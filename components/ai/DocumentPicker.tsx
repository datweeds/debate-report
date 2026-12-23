'use client';

import { useEffect, useState } from 'react';

// Choose files, links and notes from a Society's Documents (and documents linked Societies
// have pushed to it) as source material for the AI Argument Generator. Sealed ones aren't
// offered: the server can't read them.
export type PickedDoc = { id: string; name: string; kind: string; from?: string };
type Found = { id: string; kind: string; title?: string | null; file_name?: string | null; url?: string | null; folder_path?: string | null; from?: { name: string } | null };

const READABLE = /\.(pdf|docx|txt|md|markdown|html?|csv)$/i;
const ICON: Record<string, string> = { file: '📄', link: '🔗', note: '📝' };
const nameOf = (d: Found) => d.title || d.file_name || d.url || 'Untitled';
const readable = (d: Found) => d.kind === 'note' || d.kind === 'link' || (d.kind === 'file' && READABLE.test(d.file_name ?? ''));

export default function DocumentPicker({ societyId, picked, onChange, max }: {
  societyId: number; picked: PickedDoc[]; onChange: (next: PickedDoc[]) => void; max: number;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      const qs = `find=1&q=${encodeURIComponent(q.trim())}`;
      Promise.all([
        fetch(`/api/societies/${societyId}/documents?${qs}`).then(r => (r.ok ? r.json() : null)),
        fetch(`/api/societies/${societyId}/documents/linked?${qs}`).then(r => (r.ok ? r.json() : null)).catch(() => null),
      ]).then(([own, linked]) => {
        if (!own) { setFailed(true); setFound([]); return; }
        setFailed(false);
        const items: Found[] = [...(own.items ?? []), ...(linked?.items ?? [])].filter((d: Found) => ['file', 'link', 'note'].includes(d.kind));
        setFound(items.slice(0, 40));
      }).catch(() => { setFailed(true); setFound([]); });
    }, 250);
    return () => clearTimeout(t);
  }, [open, q, societyId]);

  const isPicked = (id: string) => picked.some(p => p.id === id);
  const toggle = (d: Found) => {
    if (isPicked(d.id)) onChange(picked.filter(p => p.id !== d.id));
    else if (picked.length < max) onChange([...picked, { id: d.id, name: nameOf(d), kind: d.kind, from: d.from?.name }]);
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs text-slate-400">From this Society’s Documents <span className="text-slate-600">(up to {max}: files, links and notes)</span></label>
      {picked.length > 0 && (
        <ul className="space-y-1">
          {picked.map(p => (
            <li key={p.id} className="flex items-center gap-2 text-xs text-slate-300">
              <span className="truncate">{ICON[p.kind] ?? '📄'} {p.name}{p.from ? <span className="text-sky-400"> · shared by {p.from}</span> : null}</span>
              <button type="button" onClick={() => onChange(picked.filter(x => x.id !== p.id))} className="text-slate-500 hover:text-slate-200" aria-label={`Remove ${p.name}`}>✕</button>
            </li>
          ))}
        </ul>
      )}
      {!open ? (
        picked.length < max && <button type="button" onClick={() => setOpen(true)} className="text-xs text-blue-400 hover:text-blue-300">+ Choose from Documents</button>
      ) : (
        <div className="rounded-lg border border-slate-700 bg-slate-900/40 p-2">
          <div className="flex gap-2">
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search Documents by title, file name or web address" aria-label="Search Documents" autoFocus
              className="flex-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200 focus:border-blue-500 focus:outline-none" />
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-700 px-3 text-xs text-slate-400 hover:text-slate-200">Done</button>
          </div>
          <ul className="mt-2 max-h-64 overflow-y-auto divide-y divide-slate-800/60" aria-label="Documents">
            {found === null ? <li className="px-2 py-2 text-xs text-slate-500">Loading…</li>
              : failed ? <li className="px-2 py-2 text-xs text-rose-400">Couldn’t load this Society’s Documents.</li>
              : found.length === 0 ? <li className="px-2 py-2 text-xs text-slate-500">{q.trim() ? 'Nothing matches.' : 'No documents yet.'}</li>
              : found.map(d => {
                const ok = readable(d);
                const on = isPicked(d.id);
                const full = !on && picked.length >= max;
                return (
                  <li key={d.id}>
                    <label className={`flex items-start gap-2 px-2 py-1.5 text-xs ${ok && !full ? 'cursor-pointer hover:bg-slate-800/50' : 'opacity-50'}`}>
                      <input type="checkbox" checked={on} disabled={!ok || full} onChange={() => toggle(d)} className="mt-0.5 accent-blue-500" />
                      <span className="min-w-0">
                        <span className="block truncate text-slate-200">{ICON[d.kind] ?? '📄'} {nameOf(d)}</span>
                        <span className="block truncate text-slate-500">
                          {d.from ? <span className="text-sky-400">Shared by {d.from.name}{d.folder_path ? ' · ' : ''}</span> : null}
                          {d.folder_path || (d.from ? '' : 'Top level')}
                          {!ok && ' · this kind of file can’t be read'}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
          </ul>
        </div>
      )}
    </div>
  );
}
