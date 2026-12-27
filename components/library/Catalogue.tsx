'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Availability, Chip, Cover, fmtDay, inputCls, plural, showAuthors, smallInput, type Swatch, type Title } from './shared';

// Tiles (the default) or a list: remembered in this browser
const VIEW_KEY = 'nv_library_view', VIEW_EVENT = 'nv-library-view';
const subscribeView = (cb: () => void) => { window.addEventListener(VIEW_EVENT, cb); window.addEventListener('storage', cb); return () => { window.removeEventListener(VIEW_EVENT, cb); window.removeEventListener('storage', cb); }; };
const readView = () => { try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'tiles'; } catch { return 'tiles'; } };
const saveView = (v: 'list' | 'tiles') => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ } window.dispatchEvent(new Event(VIEW_EVENT)); };

export type CatalogueData = {
  titles: Title[]; total: number; page: number; pages: number; tagCounts: Record<string, number>; tags: Swatch[]; catalogueSize: number;
  facets?: { available: number; loanable: number; inHouse: number; first: number; privately: number; media: Record<string, number>; dewey: Record<string, number>; genre: Record<string, number>; owners?: Record<string, number>; locations?: Record<string, number> };
  me?: { userId: string | null; isLibrarian: boolean; isAdmin: boolean; readOnly: boolean };
  settings?: { loan_days: number; max_loans: number; max_renewals: number; hold_days: number; keep_borrower_days: number; reminders: boolean };
  society?: { id: number; name: string; visibility: string };
  error?: string;
};

// stickyTop: where the search bar stays, in px from the top of the window (below the site header and any tab bar).
// Search and browse the catalogue: words, tags, type, what's available, sort. Shared by the
// Society's Library tab and the library link (`base` is the search address).
export default function Catalogue({ base, reloadKey = 0, onOpen, onData, toolbar, stickyTop = 64 }: {
  base: string; reloadKey?: number; stickyTop?: number; onOpen: (t: Title) => void; onData?: (d: CatalogueData) => void; toolbar?: React.ReactNode;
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
  const [location, setLocation] = useState('');   // where copies are kept
  const [owner, setOwner] = useState('');   // librarians: which collection, by copy owner ('-' the Society's)
  const [sortChosen, setSort] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  // Sidebar sections: Tags open to start with, the rest folded away
  const [openGroups, setOpenGroups] = useState<string[]>(['Tags']);
  const sort = sortChosen || (q.trim() ? 'relevance' : 'title');   // best match while searching, unless a sort is chosen
  const [page, setPage] = useState(0);
  const [data, setData] = useState<CatalogueData | null>(null);
  const [loading, setLoading] = useState(true);
  const view = useSyncExternalStore(subscribeView, readView, () => 'tiles' as const);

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
    if (owner) p.set('owner', owner);
    if (location) p.set('location', location);
    return p.toString();
  }, [q, tags, media, available, first, privately, inHouse, loanable, dewey, genre, owner, location, sort, page]);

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
  // A new page starts at the top of the catalogue, not down by the page buttons
  const turn = (by: number) => { setPage(p => p + by); window.scrollTo({ top: 0 }); };
  const filtered = !!(q || tags.length || media || available || first || privately || inHouse || loanable || dewey || genre || owner || location);
  const clearAll = () => reset(() => { setQ(''); setTags([]); setMedia(''); setAvailable(false); setFirst(false); setPrivately(false); setInHouse(false); setLoanable(false); setDewey(''); setGenre(''); setOwner(''); setLocation(''); });
  const f = data?.facets;
  // A filter in the sidebar: its name and how many of the books found it would leave
  const facet = (key: string, label: string, on: boolean, n: number | undefined, toggle: () => void) => (
    <li key={key}><button type="button" aria-pressed={on} onClick={() => reset(toggle)} disabled={!on && !n}
      className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-sm ${on ? 'bg-blue-500/15 text-blue-200' : n ? 'text-slate-300 hover:bg-slate-800/60' : 'text-slate-600'}`}>
      <span className="truncate">{on && '✓ '}{label}</span><span className="rounded bg-slate-800 px-1.5 text-[11px] tabular-nums text-slate-400">{n ?? 0}</span>
    </button></li>
  );
  // A folding section; when folded, its header still says how many of its filters are on
  const group = (title: string, items: React.ReactNode[], active = 0) => {
    if (!items.length) return null;
    const open = openGroups.includes(title);
    return (
      <div className="overflow-hidden rounded-lg border border-slate-800">
        <h3>
          <button type="button" aria-expanded={open}
            onClick={() => setOpenGroups(open ? openGroups.filter(g => g !== title) : [...openGroups, title])}
            className="flex w-full items-center justify-between gap-2 bg-slate-800/80 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-200 hover:bg-slate-700/80">
            <span className="flex items-center gap-2">
              {title}
              {active > 0 && <span className="rounded-full bg-blue-500/25 px-1.5 text-[10px] normal-case tracking-normal text-blue-200">{active} on</span>}
            </span>
            <span aria-hidden className={`text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}>▸</span>
          </button>
        </h3>
        {open && <ul className="space-y-0.5 p-1">{items}</ul>}
      </div>
    );
  };
  const MEDIA_NAMES: Record<string, string> = { book: 'Books', magazine: 'Magazines', ebook: 'Ebooks', other: 'Other' };
  const GENRES: Record<string, string> = { fiction: 'Fiction and Literature', poetry: 'Poetry', religion: 'Religion & Spirituality', philosophy: 'Philosophy',
    psychology: 'Psychology', myth: 'Myths & Folklore', history: 'History', biography: 'Biography & Memoir', arts: 'Arts', music: 'Music',
    science: 'Science & Nature', health: 'Health & Wellbeing', food: 'Food & Cooking', society: 'Society & Politics', language: 'Language', travel: 'Travel', reference: 'Reference' };
  const sidebar = (
    <aside className="space-y-2">
      {group('Tags', (data?.tags ?? []).map(t => facet(t.id, t.name, tags.includes(t.id), data?.tagCounts?.[t.id], () => setTags(tags.includes(t.id) ? tags.filter(x => x !== t.id) : [...tags, t.id]))), tags.length)}
      {group('Genre', Object.keys(GENRES).filter(k => f?.genre?.[k] || genre === k).sort((a, b) => (f?.genre?.[b] ?? 0) - (f?.genre?.[a] ?? 0))
        .map(k => facet(`g${k}`, GENRES[k], genre === k, f?.genre?.[k], () => setGenre(genre === k ? '' : k))), genre ? 1 : 0)}
      {f?.owners && group('Collections', Object.keys(f.owners).concat(owner && !f.owners[owner] ? [owner] : [])
        .sort((a, b) => a === '-' ? -1 : b === '-' ? 1 : a.localeCompare(b))
        .map(k => facet(`o${k}`, k === '-' ? 'The Society' : k, owner === k, f.owners?.[k], () => setOwner(owner === k ? '' : k))), owner ? 1 : 0)}
      {group('Other filters', [
        facet('avail', 'Available now', available, f?.available, () => setAvailable(!available)),
        facet('loan', 'For borrowing', loanable, f?.loanable, () => setLoanable(!loanable)),
        facet('inhouse', 'In-house reading only', inHouse, f?.inHouse, () => setInHouse(!inHouse)),
        facet('first', 'First edition', first, f?.first, () => setFirst(!first)),
        facet('priv', 'Privately printed', privately, f?.privately, () => setPrivately(!privately)),
        // Books, magazines, ebooks: a drop-down of the types in the catalogue
        ...(Object.keys(MEDIA_NAMES).some(k => f?.media?.[k] || media === k) ? [
          <li key="type" className="px-2 py-1"><label className="block text-xs text-slate-400">Type
            <select value={media} onChange={e => reset(() => setMedia(e.target.value))} className={`${smallInput} mt-1 w-full`}>
              <option value="">Any type</option>
              {Object.keys(MEDIA_NAMES).filter(k => f?.media?.[k] || media === k)
                .map(k => <option key={k} value={k}>{MEDIA_NAMES[k]} ({f?.media?.[k] ?? 0})</option>)}
            </select></label></li>,
        ] : []),
        // Where the books are: a drop-down, as there may be many places
        ...(f?.locations && (Object.keys(f.locations).length || location) ? [
          <li key="loc" className="px-2 py-1"><label className="block text-xs text-slate-400">Location
            <select value={location} onChange={e => reset(() => setLocation(e.target.value))} className={`${smallInput} mt-1 w-full`}>
              <option value="">Anywhere</option>
              {Object.keys(f.locations).concat(location && !f.locations[location] ? [location] : []).sort((a, b) => a.localeCompare(b))
                .map(k => <option key={k} value={k}>{k} ({f.locations?.[k] ?? 0})</option>)}
            </select></label></li>,
        ] : []),
      ], [available, loanable, inHouse, first, privately, location, media].filter(Boolean).length)}
      {filtered && <button type="button" className="px-2 text-xs text-blue-400 hover:underline" onClick={clearAll}>Clear all</button>}
    </aside>
  );

  return (
    <div className="space-y-3">
      {/* The search bar, and on wide screens the filters, stay in view while the books scroll */}
      <div className="sticky z-20 -mx-1 flex flex-wrap items-center gap-2 bg-dr-base px-1 py-2" style={{ top: stickyTop }}>
        <input value={q} onChange={e => reset(() => setQ(e.target.value))} placeholder="Search title, author, subject, ISBN…" aria-label="Search the catalogue"
          className={`${inputCls} min-w-[14rem] flex-1`} />
        <select value={sort} onChange={e => reset(() => setSort(e.target.value))} className={smallInput} aria-label="Sort">
          {q.trim() && <option value="relevance">Best match</option>}
          <option value="title">Title A–Z</option><option value="author">Author A–Z</option>
          <option value="year">Newest first</option><option value="added">Recently added</option>
        </select>
        <button type="button" onClick={() => setShowFilters(v => !v)} className={`${smallInput} lg:hidden`} aria-expanded={showFilters}>Filters{filtered ? ' ●' : ''}</button>
        <span className="flex overflow-hidden rounded-lg border border-slate-700" role="group" aria-label="Show as">
          {(['list', 'tiles'] as const).map(v => (
            <button key={v} type="button" onClick={() => saveView(v)} aria-pressed={view === v} title={v === 'list' ? 'List' : 'Tiles'}
              className={`px-2 py-1.5 ${view === v ? 'bg-slate-700 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>
              <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d={v === 'list' ? 'M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm0 5.25h.007v.008H3.75V12Zm0 5.25h.007v.008H3.75v-.008Z'
                  : 'M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6Zm0 9.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6Zm0 9.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z'} />
              </svg>
              <span className="sr-only">{v === 'list' ? 'List' : 'Tiles'}</span>
            </button>
          ))}
        </span>
        {toolbar}
      </div>
      <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className={`${showFilters ? 'block' : 'hidden'} rounded-xl border border-slate-800 bg-slate-900/40 p-2 lg:sticky lg:block lg:self-start lg:overflow-y-auto`}
        style={{ top: stickyTop + 68, maxHeight: `calc(100vh - ${stickyTop + 84}px)` }}>{sidebar}</div>
      <div className="min-w-0 space-y-3">
      {data?.error && <p className="text-sm text-rose-300">{data.error}</p>}
      <p className="text-xs text-slate-500" aria-live="polite">
        {loading && !data ? 'Loading…' : data ? (filtered ? `${plural(data.total, 'book')} found, of ${data.catalogueSize}` : `${plural(data.catalogueSize, 'book')} in the catalogue`) : ''}
      </p>

      {view === 'tiles' ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {data?.titles.map(t => (
            <li key={t.id}>
              <button type="button" onClick={() => onOpen(t)} className="group flex h-full w-full flex-col gap-2 rounded-xl border border-slate-800 p-2 text-left hover:border-slate-600 hover:bg-slate-800/30">
                <Cover t={t} className="aspect-[2/3] w-full transition-transform group-hover:scale-[1.02]" />
                <span className="min-w-0 space-y-1">
                  <span className="line-clamp-2 text-sm font-medium leading-snug text-slate-100">{t.title}</span>
                  {t.authors && <span className="block truncate text-xs text-slate-400">{showAuthors(t.authors, 1)}{t.year ? ` · ${t.year}` : ''}</span>}
                  {!!t.tag_ids.length && <span className="flex flex-wrap gap-1">{t.tag_ids.slice(0, 2).map(id => tagById.get(id)).filter(Boolean).map(s => <Chip key={s!.id} s={s!} />)}</span>}
                  <span className="block"><Availability t={t} /></span>
                  {t.mine?.loan_due && <span className="block text-[11px] text-blue-300">You have this · due {fmtDay(t.mine.loan_due)}</span>}
                  {t.mine?.hold && <span className="block text-[11px] text-blue-300">{t.mine.hold.status === 'ready' ? 'Set aside for you' : `Reserved · ${t.mine.hold.position} in the queue`}</span>}
                </span>
              </button>
            </li>
          ))}
          {data && !data.titles.length && <li className="col-span-full px-3 py-8 text-center text-sm text-slate-500">{data.catalogueSize ? 'No books match.' : 'The catalogue is empty.'}</li>}
        </ul>
      ) : (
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
      )}

      {data && data.pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-xs text-slate-400">
          <button type="button" disabled={page === 0} onClick={() => turn(-1)} className="rounded border border-slate-700 px-2 py-1 disabled:opacity-40">← Previous</button>
          Page {page + 1} of {data.pages}
          <button type="button" disabled={page + 1 >= data.pages} onClick={() => turn(1)} className="rounded border border-slate-700 px-2 py-1 disabled:opacity-40">Next →</button>
        </div>
      )}
      </div>
      </div>
    </div>
  );
}
