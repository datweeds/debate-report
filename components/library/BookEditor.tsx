'use client';

import { useEffect, useRef, useState } from 'react';
import CloseButton from '@/components/ui/CloseButton';
import { btn, btnGhost, Chip, Cover, inputCls, Modal, send, smallInput, type Media, type Swatch, type Title } from './shared';

type Found = {
  title: string; subtitle: string | null; authors: string | null; publisher: string | null; year: number | null; pages: number | null;
  language: string | null; description: string | null; subjects: string | null; isbn13: string | null; isbn10: string | null;
  dewey: string | null; lcc: string | null; coverUrl: string | null; source: string; ext: Record<string, string>;
};
type Offer = {
  subtitle: string | null; authors: string | null; publisher: string | null; year: number | null; pages: number | null; language: string | null;
  dewey: string | null; lcc: string | null; description: string | null; subjects: string | null; coverUrl: string | null; genres: string[]; sources: string[];
};
const OFFER_FIELDS = [['description', 'Description'], ['subjects', 'Subjects'], ['subtitle', 'Subtitle'], ['authors', 'Authors'], ['publisher', 'Publisher'],
  ['year', 'Year'], ['pages', 'Pages'], ['language', 'Language'], ['dewey', 'Dewey number'], ['lcc', 'Library of Congress class']] as const;
type OfferKey = typeof OFFER_FIELDS[number][0] | 'cover';
const SOURCE_NAMES: Record<string, string> = { openlibrary: 'Open Library', googlebooks: 'Google Books', wikipedia: 'Wikipedia' };
type Hit = { key: string; title: string; subtitle: string | null; authors: string | null; year: number | null; publisher: string | null; editions: number; coverUrl: string | null; pages: number | null };

type Form = {
  title: string; subtitle: string; authors: string; publisher: string; year: string; pages: string; language: string; media: Media;
  isbn: string; series: string; dewey: string; lcc: string; subjects: string; description: string; notes: string;
  first_edition: boolean; privately_printed: boolean; tagIds: string[];
  copies: number; owner: string; loanable: boolean; shelf: string; location: string;
};
const blank: Form = { title: '', subtitle: '', authors: '', publisher: '', year: '', pages: '', language: '', media: 'book', isbn: '', series: '', dewey: '', lcc: '',
  subjects: '', description: '', notes: '', first_edition: false, privately_printed: false, tagIds: [], copies: 1, owner: '', loanable: true, shelf: '', location: '' };

const fromTitle = (t: Title): Form => ({ ...blank, title: t.title, subtitle: t.subtitle ?? '', authors: t.authors ?? '', publisher: t.publisher ?? '',
  year: t.year ? String(t.year) : '', pages: t.pages ? String(t.pages) : '', language: t.language ?? '', media: t.media, isbn: t.isbn13 ?? t.isbn10 ?? '',
  series: t.series ?? '', dewey: t.dewey ?? '', lcc: t.lcc ?? '', subjects: t.subjects.join('\n'), description: t.description ?? '', notes: t.notes ?? '',
  first_edition: t.first_edition, privately_printed: t.privately_printed, tagIds: t.tag_ids, owner: sameOwner(t) ?? '' });

/** The owner all of a book's copies share ('' the Society), or null when they differ or there are none. */
function sameOwner(t: Title): string | null {
  const owners = [...new Set((t.copy_list ?? []).map(c => c.owner?.trim() ?? ''))];
  return owners.length === 1 ? owners[0] : null;
}

// Add a book (by ISBN, by searching title and author, or by hand), or edit one. Librarians.
export default function BookEditor({ sid, tags, existing, onClose, onSaved, onOpenTitle }: {
  sid: number; tags: Swatch[]; existing?: Title | null; onClose: () => void; onSaved: (id: string) => void; onOpenTitle: (id: string) => void;
}) {
  const api = `/api/societies/${sid}/library`;
  const [step, setStep] = useState<'find' | 'form'>(existing ? 'form' : 'find');
  const [how, setHow] = useState<'isbn' | 'search'>('isbn');
  const [isbn, setIsbn] = useState('');
  const [qTitle, setQTitle] = useState('');
  const [qAuthor, setQAuthor] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [f, setF] = useState<Form>(existing ? fromTitle(existing) : blank);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [meta, setMeta] = useState<{ source: string; ext: Record<string, string> }>({ source: 'manual', ext: {} });
  const [dup, setDup] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF(x => ({ ...x, [k]: v }));
  // Public details: looked up a moment after the title, author or ISBN is typed or changed, offered field by field
  const [offer, setOffer] = useState<{ key: string; data: Offer | null } | null>(null);
  const [picked, setPicked] = useState<Set<OfferKey>>(new Set());
  const [offerOpen, setOfferOpen] = useState(true);
  const now = useRef({ f, hasCover: false });
  const offerKey = `${f.title.trim()}|${f.authors.trim()}|${f.isbn.replace(/[^0-9Xx]/g, '')}`;
  useEffect(() => {
    if (step !== 'form' || (f.title.trim().length < 3 && f.isbn.replace(/[^0-9Xx]/g, '').length < 10)) return;
    const key = offerKey;
    const timer = setTimeout(async () => {
      setOffer({ key, data: null });
      const r = await fetch(`${api}/lookup?${new URLSearchParams({ details: '1', title: f.title, author: f.authors, isbn: f.isbn })}`).catch(() => null);
      const d = r?.ok ? await r.json().catch(() => ({})) : {};
      const o = (d.offer ?? null) as Offer | null;
      setOffer(cur => (cur?.key === key ? { key, data: o ?? { subtitle: null, authors: null, publisher: null, year: null, pages: null, language: null, dewey: null, lcc: null,
        description: null, subjects: null, coverUrl: null, genres: [], sources: [] } } : cur));
      // Ticked to start with: what the form doesn't have yet
      const cur = now.current;
      const empty = new Set<OfferKey>(OFFER_FIELDS.filter(([k]) => !String(cur.f[k]).trim()).map(([k]) => k));
      if (!cur.hasCover) empty.add('cover');
      setPicked(empty);
      setOfferOpen(true);
    }, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, offerKey]);

  function fill(found: Found, keepIsbn?: string) {
    setF(x => ({ ...x, title: found.title, subtitle: found.subtitle ?? '', authors: found.authors ?? '', publisher: found.publisher ?? '',
      year: found.year ? String(found.year) : '', pages: found.pages ? String(found.pages) : '', language: found.language ?? '',
      isbn: keepIsbn ?? found.isbn13 ?? '', dewey: found.dewey ?? '', lcc: found.lcc ?? '', subjects: found.subjects ?? '', description: found.description ?? '' }));
    setCoverUrl(found.coverUrl); setMeta({ source: found.source, ext: found.ext });
  }

  async function lookIsbn() {
    setBusy(true); setError(''); setDup(null); setInfo('');
    const r = await fetch(`${api}/lookup?isbn=${encodeURIComponent(isbn)}`);
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.error ?? 'Couldn’t look it up');
    if (d.duplicateOf) setDup(d.duplicateOf);
    if (d.found) { fill(d.found, d.isbn.isbn13); setInfo(`Found in ${d.found.source === 'openlibrary' ? 'Open Library' : 'Google Books'}. Check the details and save.`); }
    else { setF({ ...blank, isbn: d.isbn.isbn13 }); setInfo('This ISBN wasn’t found in Open Library or Google Books. Fill in the details by hand.'); }
    if (!d.duplicateOf) setStep('form');
  }
  async function search() {
    setBusy(true); setError('');
    const r = await fetch(`${api}/lookup?${new URLSearchParams({ title: qTitle, author: qAuthor })}`);
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.error ?? 'Couldn’t search');
    setHits(d.hits ?? []);
  }
  async function choose(h: Hit) {
    setBusy(true);
    const r = await fetch(`${api}/lookup?work=${encodeURIComponent(h.key)}`);
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    setF({ ...blank, title: h.title, subtitle: h.subtitle ?? '', authors: h.authors ?? '', publisher: h.publisher ?? '', year: h.year ? String(h.year) : '',
      pages: h.pages ? String(h.pages) : '', description: d.description ?? '', subjects: d.subjects ?? '' });
    setCoverUrl(h.coverUrl); setMeta({ source: 'openlibrary', ext: { ol_work: h.key.split('/').pop()! } });
    setInfo(`From Open Library. The year is when it was first published${h.editions > 1 ? ` (it has ${h.editions} editions): change it to your copy’s` : ''}.`);
    setStep('form');
  }

  async function save() {
    setBusy(true); setError('');
    const body = { ...f, year: f.year || null, pages: f.pages || null };
    const r = existing ? await send(`${api}/titles/${existing.id}`, 'PATCH', body)
      : await send(api, 'POST', { ...body, coverUrl, source: meta.source, ext: meta.ext });
    if (!r.ok) {
      setBusy(false);
      if (r.data.duplicateOf) { setDup(String(r.data.duplicateOf)); return; }
      return setError(String(r.data.error ?? 'Couldn’t save'));
    }
    const id = existing?.id ?? String(r.data.id);
    // Edit book sets the collection (owner) of every copy, when they shared one to start with
    if (existing && sameOwner(existing) !== null && f.owner.trim() !== sameOwner(existing)) {
      for (const c of existing.copy_list ?? []) await send(`${api}/copies/${c.id}`, 'PATCH', { owner: f.owner });
    }
    if (coverFile) {
      const fd = new FormData(); fd.set('file', coverFile);
      const c = await fetch(`${api}/titles/${id}/cover`, { method: 'POST', body: fd });
      if (!c.ok) { const d = await c.json().catch(() => ({})); setBusy(false); setError(`Saved, but the cover wasn’t: ${d.error ?? 'try again'}`); onSaved(id); return; }
    } else if (existing && coverUrl) {
      await send(`${api}/titles/${id}/cover`, 'POST', { url: coverUrl });
    }
    setBusy(false);
    onSaved(id);
  }

  async function findCover() {
    if (!f.isbn) return setError('Add the ISBN first');
    setBusy(true);
    const r = await fetch(`${api}/lookup?isbn=${encodeURIComponent(f.isbn)}`);
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (d.found?.coverUrl) { setCoverUrl(d.found.coverUrl); setCoverFile(null); setInfo('Cover found: save to keep it.'); }
    else setError('No cover was found for this ISBN. Take a photo of it instead.');
  }

  const field = (k: keyof Form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block text-xs text-slate-400">{label}<input value={String(f[k])} onChange={e => set(k, e.target.value as never)} className={inputCls} {...props} /></label>
  );
  const previewCover = coverFile ? URL.createObjectURL(coverFile) : coverUrl ?? existing?.cover ?? null;
  const hasCover = !!(coverFile || coverUrl || existing?.cover);
  useEffect(() => { now.current = { f, hasCover }; });

  // What the lookup found that differs from the form
  const od = offer?.key === offerKey ? offer.data : null;
  const offered: { k: OfferKey; label: string; show: React.ReactNode }[] = od ? [
    ...OFFER_FIELDS.filter(([k]) => od[k] != null && String(od[k]).trim() && String(od[k]).trim() !== String(f[k]).trim()).map(([k, label]) => ({
      k, label,
      show: k === 'description' ? <span className="block max-h-28 overflow-y-auto whitespace-pre-line">{od.description}</span>
        : k === 'subjects' ? <>{od.subjects!.split('\n').join('; ')}{od.genres.length ? <span className="block text-sky-300">Genre: {od.genres.join(', ')}</span> : null}</>
        : String(od[k]),
    })),
    ...(od.coverUrl && od.coverUrl !== coverUrl && !coverFile ? [{ k: 'cover' as const, label: 'Cover', show: (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={od.coverUrl} alt="" className="h-20 w-14 rounded border border-slate-700 object-cover" />) }] : []),
  ] : [];
  const isPicked = (k: OfferKey) => picked.has(k);
  const togglePick = (k: OfferKey) => setPicked(p => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  function applyOffer() {
    if (!od) return;
    const chosen = offered.filter(o => isPicked(o.k));
    setF(x => {
      const n = { ...x };
      for (const { k } of chosen) if (k !== 'cover') (n as Record<string, unknown>)[k] = String(od[k] ?? '');
      return n;
    });
    if (chosen.some(o => o.k === 'cover')) { setCoverUrl(od.coverUrl); setCoverFile(null); }
    setInfo(chosen.length ? `Used ${chosen.map(o => o.label.toLowerCase()).join(', ')} from public sources. Check them and save.` : '');
    setOfferOpen(false);
  }

  return (
    <Modal onClose={onClose} label={existing ? 'Edit book' : 'Add a book'} keepOpen wide>
      <div className="space-y-3">
        <div className="flex justify-between"><h3 className="text-base font-semibold text-slate-100">{existing ? `Edit “${existing.title}”` : 'Add a book'}</h3><CloseButton onClick={onClose} /></div>

        {step === 'find' && (
          <div className="space-y-3">
            <div className="flex gap-1 rounded-lg bg-slate-900 p-1 text-sm">
              {([['isbn', 'By ISBN'], ['search', 'By title or author']] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setHow(k)} className={`flex-1 rounded-md px-3 py-1.5 ${how === k ? 'bg-slate-700 text-slate-100' : 'text-slate-400'}`}>{l}</button>
              ))}
            </div>
            {how === 'isbn' ? (
              <form onSubmit={e => { e.preventDefault(); void lookIsbn(); }} className="space-y-2">
                <p className="text-xs text-slate-400">Type the ISBN from the back of the book or its copyright page (10 or 13 digits; spaces and dashes are fine). A barcode scanner works too.</p>
                <div className="flex gap-2"><input value={isbn} onChange={e => setIsbn(e.target.value)} inputMode="numeric" placeholder="978…" className={inputCls} autoFocus />
                  <button className={btn} disabled={busy || !isbn.trim()}>{busy ? 'Looking…' : 'Look up'}</button></div>
              </form>
            ) : (
              <form onSubmit={e => { e.preventDefault(); void search(); }} className="space-y-2">
                <p className="text-xs text-slate-400">For books without an ISBN. Searches Open Library.</p>
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <input value={qTitle} onChange={e => setQTitle(e.target.value)} placeholder="Title" className={inputCls} autoFocus />
                  <input value={qAuthor} onChange={e => setQAuthor(e.target.value)} placeholder="Author" className={inputCls} />
                  <button className={btn} disabled={busy || (!qTitle.trim() && !qAuthor.trim())}>{busy ? 'Searching…' : 'Search'}</button>
                </div>
                {hits && (
                  <ul className="max-h-80 divide-y divide-slate-800 overflow-y-auto rounded-lg border border-slate-800">
                    {hits.map(h => (
                      <li key={h.key}><button type="button" onClick={() => choose(h)} className="flex w-full gap-3 px-3 py-2 text-left hover:bg-slate-800/50">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {h.coverUrl ? <img src={h.coverUrl.replace('-L.jpg', '-S.jpg')} alt="" className="h-12 w-8 rounded object-cover" /> : <span className="h-12 w-8 rounded bg-slate-800" />}
                        <span className="min-w-0 text-sm"><span className="block truncate text-slate-100">{h.title}{h.subtitle ? `: ${h.subtitle}` : ''}</span>
                          <span className="block truncate text-xs text-slate-400">{[h.authors, h.year, h.editions > 1 ? `${h.editions} editions` : null].filter(Boolean).join(' · ')}</span></span>
                      </button></li>
                    ))}
                    {!hits.length && <li className="px-3 py-3 text-xs text-slate-500">Nothing found. Try fewer words, or add it by hand.</li>}
                  </ul>
                )}
              </form>
            )}
            {dup && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">This book is already in the catalogue.{' '}
              <button type="button" className="underline" onClick={() => onOpenTitle(dup)}>Open it to add another copy</button></p>}
            <button type="button" className="text-xs text-blue-400 hover:underline" onClick={() => { setF(blank); setStep('form'); setInfo(''); }}>Add by hand instead</button>
          </div>
        )}

        {step === 'form' && (
          <div className="space-y-3">
            {info && <p className="text-xs text-emerald-300">{info}</p>}
            {offer?.key === offerKey && !od && <p className="text-xs text-slate-500">Looking in public sources…</p>}
            {offerOpen && offered.length > 0 && (
              <div className="space-y-2 rounded-lg border border-sky-500/30 bg-sky-500/5 p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs font-medium text-sky-200">Found in {od!.sources.map(s => SOURCE_NAMES[s] ?? s).join(', ') || 'public sources'}: tick what to use</p>
                  <button type="button" className="text-[11px] text-slate-400 hover:text-slate-200" onClick={() => setOfferOpen(false)}>Not now</button>
                </div>
                <ul className="space-y-1.5">
                  {offered.map(o => (
                    <li key={o.k}><label className="flex cursor-pointer gap-2 text-xs text-slate-300">
                      <input type="checkbox" checked={isPicked(o.k)} onChange={() => togglePick(o.k)} className="mt-0.5 accent-sky-500" />
                      <span className="min-w-0 flex-1"><span className="text-slate-400">{o.label}{o.k !== 'cover' && String(f[o.k as keyof Form]).trim() ? ' (replaces yours)' : o.k === 'cover' && hasCover ? ' (replaces the cover)' : ''}: </span>{o.show}</span>
                    </label></li>
                  ))}
                </ul>
                <p className="text-[11px] text-slate-500">Found by title and author, so check it’s this book: a cover may show another edition.</p>
                <button type="button" className={btn} onClick={applyOffer} disabled={!offered.some(o => isPicked(o.k))}>Use the ticked details</button>
              </div>
            )}
            {!offerOpen && offered.length > 0 && <button type="button" className="text-xs text-sky-300 hover:underline" onClick={() => setOfferOpen(true)}>Public details are available ({offered.length})</button>}
            <div className="flex gap-4">
              <div className="space-y-1.5 text-center">
                {previewCover
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={previewCover} alt="Cover" className="h-36 w-24 rounded-md border border-slate-700 object-cover" />
                  : <Cover t={{ cover: null, title: f.title || 'No cover', media: f.media }} className="h-36 w-24" />}
                <label className="block cursor-pointer text-[11px] text-blue-400 hover:underline">Photo or file
                  <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" onChange={e => { setCoverFile(e.target.files?.[0] ?? null); }} /></label>
                {existing && <button type="button" className="block w-full text-[11px] text-blue-400 hover:underline" onClick={findCover}>Find online</button>}
                {existing?.cover && !coverFile && <button type="button" className="block w-full text-[11px] text-rose-300 hover:underline"
                  onClick={async () => { await send(`${api}/titles/${existing.id}/cover`, 'DELETE'); onSaved(existing.id); }}>Remove</button>}
              </div>
              <div className="grid flex-1 gap-2 sm:grid-cols-2">
                <div className="sm:col-span-2">{field('title', 'Title *', { autoFocus: !existing })}</div>
                <div className="sm:col-span-2">{field('subtitle', 'Subtitle')}</div>
                <div className="sm:col-span-2">{field('authors', 'Authors (Surname, First name; separate several with ;)')}</div>
                {field('publisher', 'Publisher')}
                <div className="grid grid-cols-2 gap-2">{field('year', 'Year', { inputMode: 'numeric' })}{field('pages', 'Pages', { inputMode: 'numeric' })}</div>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {field('isbn', 'ISBN')}
              <label className="block text-xs text-slate-400">Type
                <select value={f.media} onChange={e => set('media', e.target.value as Media)} className={inputCls}>
                  <option value="book">Book</option><option value="magazine">Magazine</option><option value="ebook">Ebook</option><option value="other">Other</option>
                </select></label>
              {field('language', 'Language')}
              {field('series', 'Series')}
              {field('dewey', 'Dewey number')}
              {field('lcc', 'Library of Congress class')}
            </div>
            <label className="block text-xs text-slate-400">Description<textarea value={f.description} onChange={e => set('description', e.target.value)} rows={4} className={inputCls} /></label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-xs text-slate-400">Subjects (one per line)<textarea value={f.subjects} onChange={e => set('subjects', e.target.value)} rows={3} className={inputCls} /></label>
              <label className="block text-xs text-slate-400">Note for members (e.g. “a few pages missing”)<textarea value={f.notes} onChange={e => set('notes', e.target.value)} rows={3} className={inputCls} /></label>
            </div>
            <div className="flex flex-wrap gap-4 text-sm text-slate-300">
              <label className="flex items-center gap-2"><input type="checkbox" checked={f.first_edition} onChange={e => set('first_edition', e.target.checked)} className="accent-blue-500" />First edition</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={f.privately_printed} onChange={e => set('privately_printed', e.target.checked)} className="accent-blue-500" />Privately printed</label>
            </div>
            {!!tags.length && (
              <div className="flex flex-wrap gap-1.5">
                <span className="text-xs text-slate-400">Tags:</span>
                {tags.map(t => { const on = f.tagIds.includes(t.id); return (
                  <button key={t.id} type="button" aria-pressed={on} onClick={() => set('tagIds', on ? f.tagIds.filter(x => x !== t.id) : [...f.tagIds, t.id])} className={on ? 'rounded-full ring-2 ring-blue-400' : 'opacity-50 hover:opacity-100'}>
                    <Chip s={t} /></button>); })}
              </div>
            )}
            {!existing && (
              <div className="grid gap-2 rounded-lg border border-slate-800 p-3 sm:grid-cols-4">
                <label className="block text-xs text-slate-400">Copies<input type="number" min={0} max={50} value={f.copies} onChange={e => set('copies', Math.max(0, Math.min(50, Number(e.target.value) || 0)))} className={smallInput + ' w-full'} /></label>
                <label className="block text-xs text-slate-400 sm:col-span-2">Collection (empty: the Society’s)<input value={f.owner} onChange={e => set('owner', e.target.value)} className={smallInput + ' w-full'} /></label>
                <label className="block text-xs text-slate-400">Shelf<input value={f.shelf} onChange={e => set('shelf', e.target.value)} className={smallInput + ' w-full'} /></label>
                <label className="block text-xs text-slate-400 sm:col-span-4">Location (where it’s kept)<input value={f.location} onChange={e => set('location', e.target.value)} placeholder="Twaddell Residence" className={smallInput + ' w-full'} /></label>
                <label className="flex items-center gap-2 text-sm text-slate-300 sm:col-span-4"><input type="checkbox" checked={f.loanable} onChange={e => set('loanable', e.target.checked)} className="accent-blue-500" />Can be borrowed (otherwise in-house reading only)</label>
              </div>
            )}
            {existing && (sameOwner(existing) !== null
              ? <label className="block rounded-lg border border-slate-800 p-3 text-xs text-slate-400">Collection of {existing.copy_list!.length === 1 ? 'the copy' : `all ${existing.copy_list!.length} copies`} (empty: the Society’s)<input value={f.owner} onChange={e => set('owner', e.target.value)} placeholder="The Society" className={smallInput + ' mt-1 w-full'} /></label>
              : <p className="rounded-lg border border-slate-800 p-3 text-xs text-slate-400">{existing.copy_list?.length
                ? 'Collection: its copies are in different collections. Change each with Edit beside the copy, on the book’s page.'
                : 'Collection: this book has no copies yet. Add one on the book’s page, then set its collection.'}</p>)}
            {dup && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">A book with this ISBN is already in the catalogue.{' '}
              <button type="button" className="underline" onClick={() => onOpenTitle(dup)}>Open it to add a copy</button></p>}
            {error && <p className="text-sm text-rose-300">{error}</p>}
            <div className="flex justify-between gap-2">
              {!existing ? <button type="button" className="text-xs text-slate-400 hover:text-slate-200" onClick={() => { setStep('find'); setInfo(''); }}>← Back</button> : <span />}
              <span className="flex gap-2"><button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
                <button type="button" className={btn} disabled={busy || !f.title.trim()} onClick={save}>{busy ? 'Saving…' : existing ? 'Save' : 'Add to the catalogue'}</button></span>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
