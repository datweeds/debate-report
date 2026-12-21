'use client';

import { useEffect, useMemo, useState } from 'react';
import { Availability, Chip, Cover, fmtDay, inputCls, plural, showAuthors, smallInput, type Swatch, type Title } from './shared';

export type CatalogueData = {
  titles: Title[]; total: number; page: number; pages: number; tagCounts: Record<string, number>; tags: Swatch[]; catalogueSize: number;
  facets?: { available: number; loanable: number; inHouse: number; first: number; privately: number; media: Record<string, number>; dewey: Record<string, number>; genre: Record<string, number> };
  me?: { userId: string | null; isLibrarian: boolean; isAdmin: boolean; readOnly: boolean };
  settings?: { loan_days: number; max_loans: number; max_renewals: number; hold_days: number; keep_borrower_days: number; reminders: boolean };
  society?: { id: number; name: string; visibility: string };
  error?: string;
};

// Search and browse the catalogue: words, tags, type, what's available, sort. Shared by the
// Society's Library tab and the library link (`base` is the search address).
export default function Catalogue({ base, reloadKey = 0, onOpen, onData, toolbar }: {
  base: string; reloadKey?: number; onOpen: (t: Title) => void; onData?: (d: CatalogueData) => void; toolbar?: React.ReactNode;
}) {
  const [q, setQ] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [media, setMedia] = useState('');
  const [available, setAvailable] = useState(false);
  const [first, setFirst] = useState(false);
  const [privately, setPrivately] = useState(false);
  const [inHouse, setInHouse] = useState(false);
  const [loanable, setLoanable] = useState(false);
  const [dewey, setDewey] = useState('');
  const [genre, setGenre] = useState('');
  const [sortChosen, setSort] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const sort = sortChosen || (q.trim() ? 'relevance' : 'title');   // best match while searching, unless a sort is chosen
  const [page, setPage] = useState(0);
  const [data, setData] = useState<CatalogueData | null>(null);
  const [loading, setLoading] = useState(true);

  const query = useMemo(() => {
    const p = new URLSearchParams({ q, sort, page: String(page) });
    if (tags.length) p.set('tags', tags.join(','));
    if (media) p.set('media', media);
    if (available) p.set('available', '1');
    if (first) p.set('first', '1');
    if (privately) p.set('privately', '1');
    if (inHouse) p.set('inhouse', '1');
    if (loanable) p.set('loanable', '1');
    if (dewey) p.set('dewey', dewey);
    if (genre) p.set('genre', genre);
    return p.toString();
  }, [q, tags, media, available, first, privately, inHouse, loanable, dewey, genre, sort, page]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      setLoading(true);
      const r = await fetch(`${base}${base.includes('?') ? '&' : '?'}${query}`);
      const d = await r.json().catch(() => ({ error: 'Couldn’t load the catalogue' }));
      setData(r.ok ? d : { ...(data ?? {}), error: d.error ?? 'Couldn’t load the catalogue' } as CatalogueData);
      setLoading(false);
      if (r.ok) onData?.(d);
    }, 220);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, query, reloadKey]);

  const tagById = useMemo(() => new Map((data?.tags ?? []).map(t => [t.id, t])), [data?.tags]);
  const reset = (f: () => void) => { f(); setPage(0); };
  const filtered = !!(q || tags.length || media || available || first || privately || inHouse || loanable || dewey || genre);
  const clearAll = () => reset(() => { setQ(''); setTags([]); setMedia(''); setAvailable(false); setFirst(false); setPrivately(false); setInHouse(false); setLoanable(false); setDewey(''); setGenre(''); });
  const f = data?.facets;
  // A filter in the sidebar: its name and how many of the books found it would leave
  const facet = (key: string, label: string, on: boolean, n: number | undefined, toggle: () => void) => (
    <li key={key}><button type="button" aria-pressed={on} onClick={() => reset(toggle)} disabled={!on && !n}
      className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-sm ${on ? 'bg-blue-500/15 text-blue-200' : n ? 'text-slate-300 hover:bg-slate-800/60' : 'text-slate-600'}`}>
      <span className="truncate">{on && '✓ '}{label}</span><span className="rounded bg-slate-800 px-1.5 text-[11px] tabular-nums text-slate-400">{n ?? 0}</span>
    </button></li>
  );
  const group = (title: string, items: React.ReactNode[]) => items.length ? (
    <div><h3 className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3><ul className="space-y-0.5">{items}</ul></div>
  ) : null;
  const MEDIA_NAMES: Record<string, string> = { book: 'Books', magazine: 'Magazines', ebook: 'Ebooks', other: 'Other' };
  const GENRES: Record<string, string> = { fiction: 'Fiction and Literature', poetry: 'Poetry', religion: 'Religion & Spirituality', philosophy: 'Philosophy',
    psychology: 'Psychology', myth: 'Myths & Folklore', history: 'History', biography: 'Biography & Memoir', arts: 'Arts', music: 'Music',
    science: 'Science & Nature', health: 'Health & Wellbeing', food: 'Food & Cooking', society: 'Society & Politics', language: 'Language', travel: 'Travel', reference: 'Reference' };
  const sidebar = (
    <aside className="space-y-4">
      {group('Collections', [
        facet('avail', 'Available now', available, f?.available, () => setAvailable(!available)),
        facet('loan', 'For borrowing', loanable, f?.loanable, () => setLoanable(!loanable)),
        facet('inhouse', 'In-house reading only', inHouse, f?.inHouse, () => setInHouse(!inHouse)),
        facet('first', 'First edition', first, f?.first, () => setFirst(!first)),
        facet('priv', 'Privately printed', privately, f?.privately, () => setPrivately(!privately)),
      ])}
      {group('Tags', (data?.tags ?? []).map(t => facet(t.id, t.name, tags.includes(t.id), data?.tagCounts?.[t.id], () => setTags(tags.includes(t.id) ? tags.filter(x => x !== t.id) : [...tags, t.id]))))}
      {group('Genre', Object.keys(GENRES).filter(k => f?.genre?.[k] || genre === k).sort((a, b) => (f?.genre?.[b] ?? 0) - (f?.genre?.[a] ?? 0))
        .map(k => facet(`g${k}`, GENRES[k], genre === k, f?.genre?.[k], () => setGenre(genre === k ? '' : k))))}
      {group('Type', Object.keys(MEDIA_NAMES).filter(k => f?.media?.[k] || media === k).map(k => facet(`m${k}`, MEDIA_NAMES[k], media === k, f?.media?.[k], () => setMedia(media === k ? '' : k))))}
      {filtered && <button type="button" className="px-2 text-xs text-blue-400 hover:underline" onClick={clearAll}>Clear all</button>}
    </aside>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={e => reset(() => setQ(e.target.value))} placeholder="Search title, author, subject, ISBN…" aria-label="Search the catalogue"
          className={`${inputCls} min-w-[14rem] flex-1`} />
        <select value={sort} onChange={e => reset(() => setSort(e.target.value))} className={smallInput} aria-label="Sort">
          {q.trim() && <option value="relevance">Best match</option>}
          <option value="title">Title A–Z</option><option value="author">Author A–Z</option>
          <option value="year">Newest first</option><option value="added">Recently added</option>
        </select>
        <button type="button" onClick={() => setShowFilters(v => !v)} className={`${smallInput} lg:hidden`} aria-expanded={showFilters}>Filters{filtered ? ' ●' : ''}</button>
        {toolbar}
      </div>
      <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className={`${showFilters ? 'block' : 'hidden'} rounded-xl border border-slate-800 bg-slate-900/40 p-2 lg:block lg:self-start`}>{sidebar}</div>
      <div className="min-w-0 space-y-3">
      {data?.error && <p className="text-sm text-rose-300">{data.error}</p>}
      <p className="text-xs text-slate-500" aria-live="polite">
        {loading && !data ? 'Loading…' : data ? (filtered ? `${plural(data.total, 'book')} found, of ${data.catalogueSize}` : `${plural(data.catalogueSize, 'book')} in the catalogue`) : ''}
      </p>

      <ul className="divide-y divide-slate-800/80 overflow-hidden rounded-xl border border-slate-800">
        {data?.titles.map(t => (
          <li key={t.id}>
            <button type="button" onClick={() => onOpen(t)} className="flex w-full gap-3 px-3 py-2.5 text-left hover:bg-slate-800/40">
              <Cover t={t} className="h-16 w-11" />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <span className="min-w-0 max-w-full truncate text-sm font-medium text-slate-100">{t.title}{t.subtitle && <span className="font-normal text-slate-400">: {t.subtitle}</span>}</span>
                  {t.tag_ids.map(id => tagById.get(id)).filter(Boolean).map(s => <Chip key={s!.id} s={s!} />)}
                </span>
                <span className="block truncate text-xs text-slate-400">
                  {[showAuthors(t.authors, 2), t.year, t.publisher].filter(Boolean).join(' · ')}
                  {t.first_edition && <span className="ml-1.5 text-amber-300/80">First edition</span>}
                  {t.privately_printed && <span className="ml-1.5 text-amber-300/80">Privately printed</span>}
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-2">
                  <Availability t={t} />
                  {t.mine?.loan_due && <span className="text-[11px] text-blue-300">You have this · due {fmtDay(t.mine.loan_due)}</span>}
                  {t.mine?.hold && <span className="text-[11px] text-blue-300">{t.mine.hold.status === 'ready' ? 'Set aside for you' : `Reserved · ${t.mine.hold.position} in the queue`}</span>}
                </span>
              </span>
            </button>
          </li>
        ))}
        {data && !data.titles.length && <li className="px-3 py-8 text-center text-sm text-slate-500">{data.catalogueSize ? 'No books match.' : 'The catalogue is empty.'}</li>}
      </ul>

      {data && data.pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-xs text-slate-400">
          <button type="button" disabled={page === 0} onClick={() => setPage(p => p - 1)} className="rounded border border-slate-700 px-2 py-1 disabled:opacity-40">← Previous</button>
          Page {page + 1} of {data.pages}
          <button type="button" disabled={page + 1 >= data.pages} onClick={() => setPage(p => p + 1)} className="rounded border border-slate-700 px-2 py-1 disabled:opacity-40">Next →</button>
        </div>
      )}
      </div>
      </div>
    </div>
  );
}
