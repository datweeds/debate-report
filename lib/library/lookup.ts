// Book details from public sources: Open Library first, Google Books as a back-up.
// Only the ISBN, or the title and author typed, is sent. Covers are copied to our
// own storage (lib/library/covers.ts), so readers' browsers never contact these sites.
// Server-only.

import { readIsbn } from './isbn';

const UA = 'new.vote library (https://new.vote)';
const TIMEOUT = 8000;

export type Found = {
  title: string; subtitle: string | null; authors: string | null; publisher: string | null;
  year: number | null; pages: number | null; language: string | null; description: string | null;
  subjects: string | null; isbn13: string | null; isbn10: string | null; dewey: string | null; lcc: string | null;
  coverUrl: string | null; source: 'openlibrary' | 'googlebooks';
  ext: Record<string, string>;
};

async function getJson(url: string): Promise<unknown> {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

const str = (v: unknown, max = 500) => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
const yearOf = (v: unknown) => { const m = typeof v === 'string' ? /(1[4-9]\d\d|20\d\d)/.exec(v) : null; return m ? Number(m[1]) : null; };
const textOf = (v: unknown) => typeof v === 'string' ? v : (v && typeof v === 'object' && typeof (v as { value?: unknown }).value === 'string') ? (v as { value: string }).value : null;
const cleanDesc = (s: string | null) => s ? s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 5000) || null : null;
/** "First Last" → "Last, First" (as library catalogues sort authors). */
export function surnameFirst(name: string) {
  const n = name.trim();
  if (!n || n.includes(',')) return n;
  const parts = n.split(/\s+/);
  return parts.length < 2 ? n : `${parts.at(-1)}, ${parts.slice(0, -1).join(' ')}`;
}
const LANG: Record<string, string> = { eng: 'English', en: 'English', fre: 'French', fr: 'French', ger: 'German', de: 'German', spa: 'Spanish', es: 'Spanish',
  rus: 'Russian', ru: 'Russian', ita: 'Italian', it: 'Italian', per: 'Persian', fa: 'Persian', tur: 'Turkish', tr: 'Turkish', heb: 'Hebrew', he: 'Hebrew',
  ara: 'Arabic', ar: 'Arabic', gre: 'Greek', el: 'Greek', arm: 'Armenian', hy: 'Armenian', dut: 'Dutch', nl: 'Dutch', por: 'Portuguese', pt: 'Portuguese' };

/** A work's description, from Open Library. */
async function olWorkDescription(workKey: string | null): Promise<string | null> {
  if (!workKey || !/^\/works\/OL\d+W$/.test(workKey)) return null;
  const w = await getJson(`https://openlibrary.org${workKey}.json`) as { description?: unknown } | null;
  return cleanDesc(textOf(w?.description));
}

async function openLibrary(isbn: string): Promise<Found | null> {
  const j = await getJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`) as Record<string, Record<string, unknown>> | null;
  const d = j?.[`ISBN:${isbn}`];
  if (!d || !str(d.title)) return null;
  const names = (v: unknown) => Array.isArray(v) ? v.map(x => str((x as { name?: unknown }).name)).filter((x): x is string => !!x) : [];
  const ids = (d.identifiers ?? {}) as Record<string, string[]>;
  const cls = (d.classifications ?? {}) as Record<string, string[]>;
  const key = str(d.key);                         // /books/OL…M
  // The edition record names its work (for the description) and its languages
  const ed = key ? await getJson(`https://openlibrary.org${key}.json`) as { works?: { key: string }[]; description?: unknown; languages?: { key: string }[] } | null : null;
  const workKey = ed?.works?.[0]?.key ?? null;
  const description = cleanDesc(textOf(ed?.description)) ?? await olWorkDescription(workKey);
  const lang = ed?.languages?.[0]?.key?.split('/').pop();
  const cover = (d.cover ?? {}) as { large?: string; medium?: string };
  const i = readIsbn(isbn);
  return {
    title: str(d.title)!, subtitle: str(d.subtitle), authors: names(d.authors).map(surnameFirst).join('; ') || null,
    publisher: names(d.publishers)[0] ?? null, year: yearOf(d.publish_date),
    pages: typeof d.number_of_pages === 'number' ? d.number_of_pages : null,
    language: lang ? LANG[lang] ?? null : null, description,
    subjects: names(d.subjects).slice(0, 12).join('\n') || null,
    isbn13: i?.isbn13 ?? null, isbn10: i?.isbn10 ?? null,
    dewey: cls.dewey_decimal_class?.[0] ?? null, lcc: cls.lc_classifications?.[0] ?? null,
    coverUrl: cover.large ?? cover.medium ?? null, source: 'openlibrary',
    ext: Object.fromEntries(Object.entries({
      ol_edition: key?.split('/').pop(), ol_work: workKey?.split('/').pop(), oclc: ids.oclc?.[0], lccn: ids.lccn?.[0],
    }).filter((e): e is [string, string] => !!e[1])),
  };
}

type GVolume = { id?: string; volumeInfo?: { title?: string; subtitle?: string; authors?: string[]; publisher?: string; publishedDate?: string;
  description?: string; pageCount?: number; categories?: string[]; language?: string; imageLinks?: { thumbnail?: string };
  industryIdentifiers?: { type: string; identifier: string }[] } };

function fromGoogle(v: GVolume): Found | null {
  const i = v.volumeInfo;
  if (!i?.title) return null;
  const id13 = i.industryIdentifiers?.find(x => x.type === 'ISBN_13')?.identifier, id10 = i.industryIdentifiers?.find(x => x.type === 'ISBN_10')?.identifier;
  const isbn = readIsbn(id13 ?? id10 ?? '');
  return {
    title: i.title.slice(0, 500), subtitle: str(i.subtitle), authors: (i.authors ?? []).map(surnameFirst).join('; ') || null,
    publisher: str(i.publisher), year: yearOf(i.publishedDate), pages: i.pageCount || null,
    language: i.language ? LANG[i.language] ?? null : null, description: cleanDesc(i.description ?? null),
    subjects: (i.categories ?? []).join('\n') || null, isbn13: isbn?.isbn13 ?? null, isbn10: isbn?.isbn10 ?? null,
    dewey: null, lcc: null,
    coverUrl: i.imageLinks?.thumbnail ? i.imageLinks.thumbnail.replace(/^http:/, 'https:').replace('&edge=curl', '') : null,
    source: 'googlebooks', ext: v.id ? { google: v.id } : {},
  };
}

async function googleBooks(isbn: string): Promise<Found | null> {
  const key = process.env.GOOGLE_BOOKS_API_KEY ? `&key=${encodeURIComponent(process.env.GOOGLE_BOOKS_API_KEY)}` : '';
  const j = await getJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=1${key}`) as { items?: GVolume[] } | null;
  return j?.items?.[0] ? fromGoogle(j.items[0]) : null;
}

/** Everything we can find for an ISBN: Open Library, with gaps filled from Google Books. */
export async function lookupIsbn(raw: string): Promise<Found | null> {
  const i = readIsbn(raw);
  if (!i) return null;
  const [ol, g] = await Promise.all([openLibrary(i.isbn13).then(r => r ?? (i.isbn10 ? openLibrary(i.isbn10) : null)), googleBooks(i.isbn13)]);
  const base = ol ?? g;
  if (!base) return null;
  // Open Library sometimes gives authors in their own script (Достоевский); Google Books' spelling is easier to search
  if (ol && g?.authors && ol.authors && !/[A-Za-z]/.test(ol.authors)) ol.authors = g.authors;
  if (ol && g) {
    for (const k of ['subtitle', 'authors', 'publisher', 'year', 'pages', 'language', 'description', 'subjects', 'coverUrl'] as const) {
      if (base[k] == null) (base as Record<string, unknown>)[k] = g[k];
    }
    Object.assign(base.ext, g.ext);
  }
  base.isbn13 = i.isbn13; base.isbn10 = i.isbn10;
  return base;
}

export type SearchHit = {
  key: string; title: string; subtitle: string | null; authors: string | null; year: number | null;
  publisher: string | null; isbn: string | null; editions: number; coverUrl: string | null; pages: number | null;
};

/** Books matching a title and/or author, from Open Library (for books without an ISBN to hand). */
export async function searchBooks(title: string, author: string): Promise<SearchHit[]> {
  const q = new URLSearchParams({ limit: '12', fields: 'key,title,subtitle,author_name,first_publish_year,publisher,isbn,cover_i,edition_count,number_of_pages_median' });
  if (title.trim()) q.set('title', title.trim().slice(0, 200));
  if (author.trim()) q.set('author', author.trim().slice(0, 120));
  if (!q.has('title') && !q.has('author')) return [];
  const j = await getJson(`https://openlibrary.org/search.json?${q}`) as { docs?: Record<string, unknown>[] } | null;
  return (j?.docs ?? []).filter(d => str(d.title)).map(d => {
    const isbns = Array.isArray(d.isbn) ? (d.isbn as string[]) : [];
    return {
      key: String(d.key), title: str(d.title)!, subtitle: str(d.subtitle),
      authors: Array.isArray(d.author_name) ? (d.author_name as string[]).slice(0, 4).map(surnameFirst).join('; ') : null,
      year: typeof d.first_publish_year === 'number' ? d.first_publish_year : null,
      publisher: Array.isArray(d.publisher) ? str((d.publisher as string[])[0]) : null,
      isbn: isbns.find(x => x.length === 13) ?? isbns[0] ?? null,
      editions: typeof d.edition_count === 'number' ? d.edition_count : 1,
      coverUrl: typeof d.cover_i === 'number' ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : null,
      pages: typeof d.number_of_pages_median === 'number' ? d.number_of_pages_median : null,
    };
  });
}

/** A chosen search result's details: its work's description and subjects. */
export async function workDetails(workKey: string): Promise<{ description: string | null; subjects: string | null }> {
  if (!/^\/works\/OL\d+W$/.test(workKey)) return { description: null, subjects: null };
  const w = await getJson(`https://openlibrary.org${workKey}.json`) as { description?: unknown; subjects?: string[] } | null;
  return { description: cleanDesc(textOf(w?.description)), subjects: (w?.subjects ?? []).slice(0, 12).join('\n') || null };
}

/** Only covers from these sites are fetched on a librarian's behalf. */
export function allowedCoverUrl(u: unknown): u is string {
  if (typeof u !== 'string') return false;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && ['covers.openlibrary.org', 'books.google.com', 'books.googleusercontent.com'].includes(url.hostname);
  } catch { return false; }
}

export async function downloadCover(u: string): Promise<{ bytes: Buffer; mime: string } | null> {
  if (!allowedCoverUrl(u)) return null;
  try {
    const r = await fetch(u.includes('covers.openlibrary.org') && !u.includes('default=') ? `${u}${u.includes('?') ? '&' : '?'}default=false` : u,
      { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT), redirect: 'follow' });
    if (!r.ok) return null;
    const mime = (r.headers.get('content-type') ?? '').split(';')[0];
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return null;
    const bytes = Buffer.from(await r.arrayBuffer());
    // Placeholder images (Open Library's 1×1, Google's "no cover") are tiny
    if (bytes.length < 1500 || bytes.length > 5 * 1024 * 1024) return null;
    return { bytes, mime };
  } catch { return null; }
}
