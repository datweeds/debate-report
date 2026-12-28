// A book's description and subjects (from which its genres are read) from public sources,
// found by its title and author when its ISBN gives none: Open Library (the work, then a
// title search), Google Books, then Wikipedia (a description only).
// Only a close match is taken: the same main title and, when the book has an author, an
// author whose surname matches. Only the title and author are sent. Server-only.

const UA = 'new.vote library (https://new.vote)';
const TIMEOUT = 8000;

async function getJson(url: string): Promise<unknown> {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

const textOf = (v: unknown) => typeof v === 'string' ? v : (v && typeof v === 'object' && typeof (v as { value?: unknown }).value === 'string') ? (v as { value: string }).value : null;
/** Tags dropped, Open Library's "([source][1])" link notes and trailing link lists removed, spaces tidied. */
function clean(s: string | null): string | null {
  if (!s) return null;
  const t = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, ' ')
    .replace(/\(\[[^\]]*\]\[\d+\]\)/g, '').replace(/\[([^\]]+)\]\[\d+\]/g, '$1')
    .replace(/\n-{3,}[\s\S]*$/, '').replace(/\n\s*\[\d+\]:.*$/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, '’').replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  // Too short to say anything (a one-line note such as "Reprint.")
  return t.length >= 60 ? t.slice(0, 5000) : null;
}

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ')
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(the|a|an)\b/g, ' ').replace(/\s+/g, ' ').trim();
/** The title before any subtitle or bracket, folded. */
const mainTitle = (s: string) => fold(s.split(/[:;(\[]| - | — /)[0]);
/** Each author's surname, folded ("Gurdjieff, G. I.; P. D. Ouspensky" → gurdjieff, ouspensky). */
function surnames(authors: string | null): string[] {
  return (authors ?? '').split(/;|&|\band\b/).map(a => a.includes(',') ? a.split(',')[0] : a.trim().split(/\s+/).at(-1) ?? '')
    .map(fold).filter(x => x.length > 2);
}

export type Want = { title: string; authors: string | null; olWork?: string | null };

function sameTitle(want: string, got: string) {
  const a = mainTitle(want), b = mainTitle(got);
  return a.length >= 3 && a === b;
}
const byAuthor = (want: string[], got: string) => !want.length || want.some(s => fold(got).split(' ').includes(s));

type Got = { description: string | null; subjects: string | null; coverUrl?: string | null };
const none: Got = { description: null, subjects: null };
const subjectList = (xs: unknown) => Array.isArray(xs)
  ? [...new Set(xs.filter((x): x is string => typeof x === 'string' && x.length < 120 && !/^(accessible book|protected daisy|in library|large type books?|nyt:|open_syllabus)/i.test(x)))].slice(0, 12).join('\n') || null
  : null;

async function olWork(key: string): Promise<Got> {
  if (!/^OL\d+W$/.test(key)) return none;
  const w = await getJson(`https://openlibrary.org/works/${key}.json`) as { description?: unknown; subjects?: unknown } | null;
  return { description: clean(textOf(w?.description)), subjects: subjectList(w?.subjects) };
}

async function olSearch(w: Want, names: string[]): Promise<Got> {
  const q = new URLSearchParams({ title: mainTitle(w.title), limit: '8', fields: 'key,title,author_name,cover_i' });
  if (names[0]) q.set('author', names[0]);
  const j = await getJson(`https://openlibrary.org/search.json?${q}`) as { docs?: { key: string; title?: string; author_name?: string[]; cover_i?: number }[] } | null;
  const got: Got = { ...none };
  for (const d of (j?.docs ?? []).filter(d => d.title && sameTitle(w.title, d.title) && byAuthor(names, (d.author_name ?? []).join(' '))).slice(0, 3)) {
    if (!got.coverUrl && typeof d.cover_i === 'number') got.coverUrl = `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`;
    const g = await olWork(d.key.split('/').pop() ?? '');
    got.description ??= g.description; got.subjects ??= g.subjects;
    if (got.description && got.subjects) break;
  }
  return got;
}

async function google(w: Want, names: string[]): Promise<Got> {
  const q = `intitle:"${mainTitle(w.title)}"${names[0] ? ` inauthor:${names[0]}` : ''}`;
  const key = process.env.GOOGLE_BOOKS_API_KEY ? `&key=${encodeURIComponent(process.env.GOOGLE_BOOKS_API_KEY)}` : '';
  const j = await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=10&printType=books${key}`) as
    { items?: { volumeInfo?: { title?: string; authors?: string[]; description?: string; categories?: string[]; imageLinks?: { thumbnail?: string } } }[] } | null;
  const got: Got = { ...none };
  for (const v of j?.items ?? []) {
    const i = v.volumeInfo;
    if (!i?.title || !sameTitle(w.title, i.title) || !byAuthor(names, (i.authors ?? []).join(' '))) continue;
    got.description ??= clean(i.description ?? null); got.subjects ??= subjectList(i.categories);
    got.coverUrl ??= i.imageLinks?.thumbnail ? i.imageLinks.thumbnail.replace(/^http:/, 'https:').replace('&edge=curl', '') : null;
    if (got.description && got.subjects) break;
  }
  return got;
}

async function wikipedia(w: Want, names: string[]): Promise<Got> {
  // Only for a book with an author: the article must name them and be about a book. A title that is
  // its author's name (Dionysius the Areopagite) would find the article on the person.
  if (!names.length || fold(w.authors ?? '').includes(mainTitle(w.title))) return none;
  const q = new URLSearchParams({ action: 'query', list: 'search', srsearch: `${mainTitle(w.title)} ${names[0]}`, srlimit: '5', format: 'json' });
  const j = await getJson(`https://en.wikipedia.org/w/api.php?${q}`) as { query?: { search?: { title: string }[] } } | null;
  for (const hit of j?.query?.search ?? []) {
    if (!sameTitle(w.title, hit.title.replace(/\s*\([^)]*\)\s*$/, ''))) continue;
    const s = await getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`) as
      { type?: string; extract?: string } | null;
    if (!s?.extract || s.type === 'disambiguation' || !byAuthor(names, s.extract)
      || !/\b(book|novel|essays?|poems?|collection|magazine|journal|treatise|memoir|published)\b/i.test(s.extract)) continue;
    const d = clean(s.extract);
    if (d) return { description: `${d}\n\n(From Wikipedia.)`, subjects: null };
  }
  return none;
}

export type Details = { description: string | null; subjects: string | null; coverUrl: string | null; sources: string[] };

/**
 * What public sources say of a book that matches: a description, subjects and (when asked for: it
 * may show another edition) a cover, each from the first source that has one.
 */
export async function findDetails(w: Want, need: { description: boolean; subjects: boolean; cover?: boolean }): Promise<Details> {
  const names = surnames(w.authors);
  const out: Details = { description: null, subjects: null, coverUrl: null, sources: [] };
  const take = (source: string, g: Got) => {
    let used = false;
    if (need.description && !out.description && g.description) { out.description = g.description; used = true; }
    if (need.subjects && !out.subjects && g.subjects) { out.subjects = g.subjects; used = true; }
    if (need.cover && !out.coverUrl && g.coverUrl) { out.coverUrl = g.coverUrl; used = true; }
    if (used && !out.sources.includes(source)) out.sources.push(source);
  };
  const done = () => (!need.description || !!out.description) && (!need.subjects || !!out.subjects) && (!need.cover || !!out.coverUrl);
  if (w.olWork) take('openlibrary', await olWork(w.olWork));
  for (const [source, f] of [['openlibrary', olSearch], ['googlebooks', google], ['wikipedia', wikipedia]] as const) {
    if (done()) break;
    if (source === 'wikipedia' && (!need.description || out.description)) break;   // Wikipedia gives only a description
    take(source, await f(w, names));
  }
  return out;
}
