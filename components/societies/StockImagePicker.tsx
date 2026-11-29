'use client';

import { useState } from 'react';

type Hit = { id: number; tags: string; user: string; pageURL: string };

// "Find an image": ten free pictures from Pixabay, searched from the Society's name and
// tagline (editable). Previews come through our server; picking one calls onPick.
export default function StockImagePicker({ initialText, onPick, label = 'Find an image', creditNote = 'the photographer is credited on your About page' }: {
  initialText: string;
  creditNote?: string;
  onPick: (hit: Hit) => Promise<string | null>;   // resolves to an error message, or null
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState<number | 'search' | null>(null);
  const [err, setErr] = useState('');

  async function run(q: string, p: number) {
    setBusy('search'); setErr('');
    try {
      const r = await fetch(`/api/stock-images?q=${encodeURIComponent(q)}&page=${p}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error ?? 'Search failed'); return; }
      setHits(d.hits); setTotal(d.total); setPage(p);
      if (d.query && p === 1) setText(d.query);
      if (!d.hits.length) setErr(d.query ? 'No pictures found: try other words' : 'Type a few words describing the Society');
    } finally { setBusy(null); }
  }

  function start() {
    setOpen(true);
    if (!hits) { setText(initialText); run(initialText, 1); }
  }

  async function pick(h: Hit) {
    setBusy(h.id); setErr('');
    const problem = await onPick(h);
    setBusy(null);
    if (problem) setErr(problem); else setOpen(false);
  }

  if (!open) {
    return (
      <button type="button" onClick={start}
        className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500 hover:text-slate-100 transition-colors">
        🔍 {label}
      </button>
    );
  }
  const pages = Math.ceil(total / 10);
  return (
    <div className="mt-2 rounded-xl border border-slate-700 bg-slate-900/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Words describing the Society"
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); run(text, 1); } }}
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-dr-surface px-3 py-1.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none" />
        <button type="button" onClick={() => run(text, 1)} disabled={busy !== null}
          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50">Search</button>
        <button type="button" onClick={() => setOpen(false)} className="text-xs text-slate-500 hover:text-slate-300">Close</button>
      </div>
      {busy === 'search' && !hits && <p className="mt-3 text-xs text-slate-500">Searching…</p>}
      {hits && hits.length > 0 && (
        <div className={`mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5 ${busy === 'search' ? 'opacity-50' : ''}`}>
          {hits.map(h => (
            <button key={h.id} type="button" onClick={() => pick(h)} disabled={busy !== null} title={`${h.tags} — by ${h.user}`}
              className="group relative aspect-[4/3] overflow-hidden rounded-lg border border-slate-700 hover:border-blue-400 focus:border-blue-400 focus:outline-none disabled:cursor-wait">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/stock-images/thumb/${h.id}`} alt={h.tags} loading="lazy" className="h-full w-full object-cover" />
              <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1.5 py-0.5 text-[10px] text-slate-200 opacity-0 group-hover:opacity-100">
                {busy === h.id ? 'Using it…' : 'Use this'}
              </span>
              {busy === h.id && <span className="absolute inset-0 grid place-items-center bg-black/50 text-xs text-white">Saving…</span>}
            </button>
          ))}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
        {hits && pages > 1 && (
          <>
            <button type="button" disabled={page <= 1 || busy !== null} onClick={() => run(text, page - 1)} className="text-blue-400 hover:text-blue-300 disabled:opacity-40">← Previous</button>
            <span>Page {page} of {pages}</span>
            <button type="button" disabled={page >= pages || busy !== null} onClick={() => run(text, page + 1)} className="text-blue-400 hover:text-blue-300 disabled:opacity-40">More →</button>
          </>
        )}
        <span className="ml-auto">Free pictures from <a href="https://pixabay.com/" target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:underline">Pixabay</a>{creditNote ? `; ${creditNote}` : ''}.</span>
      </div>
      {err && <p className="mt-2 text-xs text-rose-400">{err}</p>}
    </div>
  );
}
