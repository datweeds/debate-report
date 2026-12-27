// The Library extension: access, catalogue, copies, loans, reservations, statistics,
// reminders and the library link. Server-only.
//
// Who can do what:
//   members      search the catalogue, see their own loans, reserve books
//   librarians   catalogue, lend and take back, see who has what, contact borrowers,
//                import and export, analytics (Society Admins are librarians anyway)
//   Society Admins  also choose the librarians and set the library's rules
// Private Societies: the catalogue's text is sealed at rest, so search runs on opened rows.

import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import pool from '../db';
import { societyContentAccess } from '../societies';
import { isPrivateSociety, openRows, sealText } from '../societyCrypto';
import { pushToUsers } from '../push';
import { sendMemberNotice, PRODUCT_URL } from '../postmark';
import type { SessionPayload } from '../auth';
import { readIsbn } from './isbn';
import { UUID_RE } from '../tasks';

// ── Access ───────────────────────────────────────────────────────────────────

export type LibAccess = {
  societyId: number; session: SessionPayload | null; userId: string | null;
  isMember: boolean; isAdmin: boolean; isLibrarian: boolean;
  readOnly: boolean;        // the demo Society, a guest, or the new.vote team under emergency access
  privateSociety: boolean;
};

/** The library of a Society that has it switched on, for its members (null otherwise). */
export async function libraryAccess(req: NextRequest, rawId: string): Promise<LibAccess | null> {
  const a = await societyContentAccess(req, rawId);   // null when the Library isn't switched on
  if (!a || (!a.isMember && !a.isDemo && !a.isGuest && !a.breakGlass)) return null;
  const userId = a.session?.sub ?? null;
  let isLibrarian = a.canModerate;
  if (!isLibrarian && userId && a.isMember) {
    const { rows } = await pool.query('SELECT 1 FROM library_librarians WHERE customer_id = $1 AND user_id::text = $2', [a.societyId, userId]);
    isLibrarian = rows.length > 0;
  }
  return {
    societyId: a.societyId, session: a.session, userId, isMember: a.isMember, isAdmin: a.canModerate && a.isMember,
    isLibrarian: isLibrarian && a.isMember, readOnly: !a.isMember, privateSociety: !a.societyPublic,
  };
}

// ── Settings ─────────────────────────────────────────────────────────────────

export type LibSettings = { loan_days: number; max_loans: number; max_renewals: number; hold_days: number; keep_borrower_days: number; reminders: boolean };
export const DEFAULT_SETTINGS: LibSettings = { loan_days: 28, max_loans: 3, max_renewals: 2, hold_days: 7, keep_borrower_days: 30, reminders: true };

export async function librarySettings(sid: number): Promise<LibSettings> {
  const { rows: [s] } = await pool.query(
    'SELECT loan_days, max_loans, max_renewals, hold_days, keep_borrower_days, reminders FROM library_settings WHERE customer_id = $1', [sid]);
  return s ?? DEFAULT_SETTINGS;
}

export function readSettings(b: Record<string, unknown>, cur: LibSettings): LibSettings | string {
  const int = (k: keyof LibSettings, min: number, max: number) => {
    const v = b[k];
    if (v === undefined) return cur[k] as number;
    const n = Number(v);
    return Number.isInteger(n) && n >= min && n <= max ? n : NaN;
  };
  const s = {
    loan_days: int('loan_days', 1, 365), max_loans: int('max_loans', 1, 50), max_renewals: int('max_renewals', 0, 20),
    hold_days: int('hold_days', 1, 60), keep_borrower_days: int('keep_borrower_days', 0, 730),
    reminders: b.reminders === undefined ? cur.reminders : b.reminders === true,
  };
  for (const [k, v] of Object.entries(s)) if (typeof v === 'number' && isNaN(v)) return `That ${k.replace(/_/g, ' ')} isn’t allowed`;
  return s;
}

// ── Dates (UK) ───────────────────────────────────────────────────────────────

export const ukDay = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
export const ukHour = (d = new Date()) => Number(d.toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }));
export const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 864e5);
const showDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const isoDay = (v: unknown) => v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'string' ? v.slice(0, 10) : null;

// ── Catalogue ────────────────────────────────────────────────────────────────

export const MEDIA = ['book', 'magazine', 'ebook', 'other'] as const;
export type Media = typeof MEDIA[number];
const TITLE_SEALED = ['title', 'subtitle', 'authors', 'publisher', 'description', 'subjects', 'notes', 'series'] as const;
const COPY_SEALED = ['owner', 'shelf', 'note', 'location'] as const;

export type CopyView = {
  id: string; copy_no: number; owner: string | null; loanable: boolean; status: string; shelf: string | null; note: string | null;
  location: string | null;
  loan: { id: string; borrower: { id: string; handle: string; name: string | null } | null; out_at: string; due_on: string; renewals: number; days_late: number } | null;
};
export type TitleView = {
  id: string; title: string; subtitle: string | null; authors: string | null; publisher: string | null; year: number | null;
  pages: number | null; language: string | null; media: Media; isbn13: string | null; isbn10: string | null;
  dewey: string | null; lcc: string | null; subjects: string[]; description: string | null; notes: string | null; series: string | null;
  first_edition: boolean; privately_printed: boolean; cover: string | null; tag_ids: string[]; added: string; genres: string[];
  copies: number; loanable: number; available: number; on_loan: number; next_due: string | null; waiting: number;
  mine?: { loan_due: string | null; hold: { id: string; status: string; ready_until: string | null; position: number } | null };
  copy_list?: CopyView[];             // librarians
  locations?: string[];               // members and librarians: where its copies are kept
  source?: string | null; ext_ids?: Record<string, string>; document_id?: string | null;
};

type TitleRow = Record<string, unknown> & { id: string; title: string };

/** Every title (or just these), opened, with copies, availability and reservations. */
export async function loadTitles(sid: number, opts: { ids?: string[]; viewer?: string | null; librarian?: boolean; members?: boolean } = {}): Promise<TitleView[]> {
  const only = opts.ids ? 'AND t.id = ANY($2::uuid[])' : '';
  const args: unknown[] = opts.ids ? [sid, opts.ids] : [sid];
  const [{ rows: titles }, { rows: copies }, { rows: holds }] = await Promise.all([
    pool.query<TitleRow>(
      `SELECT t.*, ARRAY(SELECT tt.tag_id FROM library_title_tags tt JOIN library_tags g ON g.id = tt.tag_id
                         WHERE tt.title_id = t.id ORDER BY g.sort_order, g.created_at)::text[] AS tag_ids
       FROM library_titles t WHERE t.customer_id = $1 AND t.deleted_at IS NULL ${only}`, args),
    pool.query(
      `SELECT c.*, l.id AS loan_id, l.borrower_id, l.out_at, l.due_on, l.renewals,
              u.user_handle AS b_handle, u.user_full_name AS b_name
       FROM library_copies c
       LEFT JOIN library_loans l ON l.copy_id = c.id AND l.returned_at IS NULL
       LEFT JOIN users u ON u.id = l.borrower_id
       WHERE c.customer_id = $1 ${only.replace('t.id', 'c.title_id')} ORDER BY c.copy_no`, args),
    pool.query(
      `SELECT id, title_id, user_id::text AS user_id, status, ready_until, placed_at FROM library_holds
       WHERE customer_id = $1 AND status IN ('waiting', 'ready') ${only.replace('t.id', 'title_id')} ORDER BY placed_at`, args),
  ]);
  const opened = await openRows(sid, titles, [...TITLE_SEALED]);
  // Librarians see everything about a copy; members only where it's kept
  const openedCopies = opts.librarian ? await openRows(sid, copies, [...COPY_SEALED]) : opts.members ? await openRows(sid, copies, ['location']) : copies;
  const today = ukDay();
  const byTitle = new Map<string, typeof copies>();
  for (const c of openedCopies) byTitle.set(c.title_id, [...(byTitle.get(c.title_id) ?? []), c]);
  const holdsBy = new Map<string, typeof holds>();
  for (const h of holds) holdsBy.set(h.title_id, [...(holdsBy.get(h.title_id) ?? []), h]);

  return opened.map(t => {
    const cs = byTitle.get(t.id) ?? [];
    const live = cs.filter(c => c.status === 'available');
    const loanable = live.filter(c => c.loanable);
    const onLoan = cs.filter(c => c.loan_id);
    const hs = holdsBy.get(t.id) ?? [];
    const dues = onLoan.map(c => isoDay(c.due_on)!).sort();
    const view: TitleView = {
      id: t.id, title: String(t.title), subtitle: (t.subtitle as string) ?? null, authors: (t.authors as string) ?? null,
      publisher: (t.publisher as string) ?? null, year: (t.year as number) ?? null, pages: (t.pages as number) ?? null,
      language: (t.language as string) ?? null, media: t.media as Media, isbn13: (t.isbn13 as string) ?? null, isbn10: (t.isbn10 as string) ?? null,
      dewey: (t.dewey as string) ?? null, lcc: (t.lcc as string) ?? null,
      subjects: ((t.subjects as string) ?? '').split('\n').map(s => s.trim()).filter(Boolean),
      description: (t.description as string) ?? null, notes: (t.notes as string) ?? null, series: (t.series as string) ?? null,
      first_edition: !!t.first_edition, privately_printed: !!t.privately_printed, cover: (t.cover as string) ?? null,
      tag_ids: (t.tag_ids as string[]) ?? [], added: new Date(t.created_at as string).toISOString(), genres: [],
      copies: live.length, loanable: loanable.length,
      available: loanable.filter(c => !c.loan_id).length, on_loan: onLoan.length, next_due: dues[0] ?? null,
      waiting: hs.filter(h => h.status === 'waiting').length,
    };
    view.genres = genresOf(view).map(g => GENRES[g]);
    if (opts.librarian || opts.members) view.locations = [...new Set(cs.map(c => locationKey(c.location)).filter(Boolean))].sort();
    if (opts.viewer) {
      const mineLoan = onLoan.find(c => c.borrower_id === opts.viewer);
      const waitingList = hs.filter(h => h.status === 'waiting');
      const mineHold = hs.find(h => h.user_id === opts.viewer);
      view.mine = {
        loan_due: mineLoan ? isoDay(mineLoan.due_on) : null,
        hold: mineHold ? { id: mineHold.id, status: mineHold.status, ready_until: isoDay(mineHold.ready_until),
          position: mineHold.status === 'waiting' ? waitingList.findIndex(h => h.id === mineHold.id) + 1 : 0 } : null,
      };
    }
    if (opts.librarian) {
      view.copy_list = cs.map(c => ({
        id: c.id, copy_no: c.copy_no, owner: c.owner ?? null, loanable: c.loanable, status: c.status, shelf: c.shelf ?? null, note: c.note ?? null, location: c.location ?? null,
        loan: c.loan_id ? {
          id: c.loan_id, borrower: c.borrower_id ? { id: c.borrower_id, handle: c.b_handle, name: c.b_name ?? null } : null,
          out_at: new Date(c.out_at).toISOString(), due_on: isoDay(c.due_on)!, renewals: c.renewals,
          days_late: Math.max(0, daysBetween(isoDay(c.due_on)!, today)),
        } : null,
      }));
      view.source = (t.source as string) ?? null; view.ext_ids = (t.ext_ids as Record<string, string>) ?? {};
      view.document_id = (t.document_id as string) ?? null;
    }
    return view;
  });
}

/** What the library link (and anyone who isn't a librarian) may see of a title. */
export function publicView(t: TitleView): TitleView {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { mine: _m, copy_list: _c, source: _s, ext_ids: _e, ...rest } = t;
  return rest;
}

// ── Search ───────────────────────────────────────────────────────────────────

const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const sortTitle = (s: string) => fold(s).replace(/^(the|a|an)\s+/, '').replace(/^[^a-z0-9]+/, '');
const firstAuthor = (t: TitleView) => fold(t.authors?.split(';')[0] ?? '~');

export type SearchParams = {
  q?: string; tags?: string[]; media?: string; available?: boolean; first?: boolean; privately?: boolean; inHouse?: boolean; loanable?: boolean;
  dewey?: string; genre?: string; sort?: 'relevance' | 'title' | 'author' | 'year' | 'added'; page?: number;
  location?: string;   // members and librarians: where copies are kept
  owner?: string;   // librarians: whose copies ('-' is the Society's own); others' searches have no copy owners to match
};

/** Who a copy belongs to, as the Owners filter names it: '-' for the Society's own. */
export const ownerKey = (owner: string | null | undefined) => (owner ?? '').trim().replace(/\s+/g, ' ') || '-';
/** Where a copy is kept, tidied for the Location filter ('' when not set). */
export const locationKey = (location: string | null | undefined) => (location ?? '').trim().replace(/\s+/g, ' ');

// Subject areas: the ten main classes of the Dewey Decimal Classification, from a book's Dewey number
export const DEWEY_CLASSES: Record<string, string> = {
  '0': 'General works', '1': 'Philosophy & psychology', '2': 'Religion', '3': 'Social sciences', '4': 'Language',
  '5': 'Science', '6': 'Technology & practical arts', '7': 'Arts & recreation', '8': 'Literature', '9': 'History & geography',
};
// Genres: worked out from what public catalogues say about a book (the subjects filled in from Open
// Library and Google Books, its Dewey number and its Library of Congress class), so nobody maintains
// them by hand. A book can have several. Tags, by contrast, are the librarians' own.
export const GENRES: Record<string, string> = {
  fiction: 'Fiction and Literature', poetry: 'Poetry', religion: 'Religion & Spirituality', philosophy: 'Philosophy',
  psychology: 'Psychology', myth: 'Myths & Folklore', history: 'History', biography: 'Biography & Memoir', arts: 'Arts',
  music: 'Music', science: 'Science & Nature', health: 'Health & Wellbeing', food: 'Food & Cooking', society: 'Society & Politics',
  language: 'Language', travel: 'Travel', reference: 'Reference',
};
const GENRE_WORDS: [string, RegExp][] = [
  ['poetry', /\bpo(etry|ems?|ets?)\b|\bverse\b|\bsongs?\b/],
  ['fiction', /\bfiction\b|\bnovels?\b|\bliterature\b|\bshort stories\b|\bdrama\b|\bplays\b/],
  ['religion', /religio|spiritual|myst(ic|ery)|sufi|christian|buddh|hindu|islam|judaism|god\b|theolog|esoteric|occult|meditat|prayer|bible|gospel|church|gurdjieff|fourth way|enlightenment|soul\b/],
  ['philosophy', /philosoph|ethics|metaphysic|consciousness/],
  ['psychology', /psycholog|self-(help|realization|actualization)|personality|mind and body/],
  ['myth', /myth|folklore|legend|fairy|tales\b|customs|tradition/],
  ['biography', /biograph|memoir|autobiograph|diar(y|ies)|letters\b|correspondence/],
  ['history', /\bhistory\b|historical|antiquit|civili[sz]ation|archaeolog/],
  ['music', /\bmusic|composer|piano|hymns?\b|folk-?songs?/],
  ['arts', /\barts?\b|painting|sculpture|architecture|dance|dancing|movements\b|photograph|theat(er|re)|film/],
  ['science', /\bscience|physics|astronom|cosmolog|biolog|chemistry|mathemat|nature\b|natural history|ecolog|evolution/],
  ['health', /health|medicine|medical|healing|nutrition|diet\b|exercise|yoga/],
  ['food', /cook|recipe|food|gastronom|baking|kitchen/],
  ['society', /politic|sociolog|econom|social\b|society\b|education|law\b|government/],
  ['language', /\blanguage|linguistic|grammar|dictionar/],
  ['travel', /travel|journey|voyage|description and travel|guidebooks?/],
];
const DEWEY_GENRE = (d: string): string | null => {
  const n = parseFloat(d);
  if (isNaN(n)) return null;
  if (n >= 800 && n < 900) return /^8\d1/.test(d) ? 'poetry' : 'fiction';
  if (n >= 780 && n < 790) return 'music';
  if (n >= 641 && n < 642) return 'food';
  if (n >= 610 && n < 620) return 'health';
  if (n >= 920 && n < 930) return 'biography';
  if (n >= 398 && n < 399) return 'myth';
  if (n >= 390 && n < 400) return 'myth';
  if (n >= 130 && n < 140) return 'religion';
  if (n >= 150 && n < 160) return 'psychology';
  const top = Math.floor(n / 100);
  return ['reference', 'philosophy', 'religion', 'society', 'language', 'science', 'health', 'arts', 'fiction', 'history'][top] ?? null;
};
const LCC_GENRE = (l: string): string | null => {
  const c = l.trim().toUpperCase();
  if (/^B[L-X]/.test(c)) return 'religion';
  if (/^BF/.test(c)) return 'psychology';
  if (/^GR/.test(c)) return 'myth';
  if (/^GV/.test(c)) return 'arts';
  if (/^CT/.test(c)) return 'biography';
  if (/^TX/.test(c)) return 'food';
  if (/^P[N-Z]/.test(c)) return 'fiction';
  if (/^P/.test(c)) return 'language';
  return ({ A: 'reference', Z: 'reference', B: 'philosophy', C: 'history', D: 'history', E: 'history', F: 'history', G: 'travel', H: 'society', J: 'society', K: 'society',
    L: 'society', M: 'music', N: 'arts', Q: 'science', R: 'health', S: 'science' } as Record<string, string>)[c[0]] ?? null;
};
export function genresOf(t: Pick<TitleView, 'subjects' | 'dewey' | 'lcc'>): string[] {
  const out = new Set<string>();
  const subj = fold(t.subjects.join(' | '));
  if (subj) for (const [g, re] of GENRE_WORDS) if (re.test(subj)) out.add(g);
  const fromClass = (t.dewey && DEWEY_GENRE(t.dewey)) || (t.lcc && LCC_GENRE(t.lcc)) || null;
  if (fromClass) out.add(fromClass);
  return [...out].slice(0, 4);
}

// Library of Congress classes, mapped to the nearest Dewey main class (for books with no Dewey number)
const LCC_TO_DEWEY: Record<string, string> = { A: '0', Z: '0', B: '1', C: '9', D: '9', E: '9', F: '9', G: '9', H: '3', J: '3', K: '3', L: '3',
  M: '7', N: '7', P: '8', Q: '5', R: '6', S: '6', T: '6', U: '6', V: '6' };
export function deweyClass(d: string | null, lcc?: string | null): string | null {
  if (d && /^\d/.test(d.trim())) return d.trim()[0];
  const l = (lcc ?? '').trim().toUpperCase();
  if (!/^[A-Z]/.test(l)) return null;
  if (/^B[L-X]/.test(l)) return '2';          // BL–BX: religion
  if (/^GV/.test(l)) return '7';              // recreation
  if (/^P[A-M]?\d/.test(l) && /^P[B-H]/.test(l)) return '4';   // languages
  return LCC_TO_DEWEY[l[0]] ?? null;
}
export const PAGE_SIZE = 48;

export function readSearch(sp: URLSearchParams): SearchParams {
  const sort = sp.get('sort');
  return {
    q: (sp.get('q') ?? '').slice(0, 200), tags: (sp.get('tags') ?? '').split(',').filter(x => UUID_RE.test(x)).slice(0, 10),
    media: MEDIA.includes(sp.get('media') as Media) ? sp.get('media')! : undefined,
    available: sp.get('available') === '1', first: sp.get('first') === '1', privately: sp.get('privately') === '1', inHouse: sp.get('inhouse') === '1',
    loanable: sp.get('loanable') === '1', genre: (sp.get('genre') ?? '') in GENRES ? sp.get('genre')! : undefined, dewey: /^\d$/.test(sp.get('dewey') ?? '') ? sp.get('dewey')! : undefined,
    sort: sort === 'author' || sort === 'year' || sort === 'added' || sort === 'relevance' ? sort : 'title',
    page: Math.max(0, Math.min(1000, parseInt(sp.get('page') ?? '0', 10) || 0)),
    owner: (sp.get('owner') ?? '').trim().slice(0, 120) || undefined,
    location: (sp.get('location') ?? '').trim().slice(0, 120) || undefined,
  };
}

export function searchTitles(all: TitleView[], p: SearchParams) {
  const words = fold(p.q ?? '').split(/\s+/).filter(Boolean);
  let list = all.filter(t => {
    if (p.media && t.media !== p.media) return false;
    if (p.available && t.available === 0) return false;
    if (p.first && !t.first_edition) return false;
    if (p.privately && !t.privately_printed) return false;
    if (p.inHouse && !(t.copies > 0 && t.loanable === 0)) return false;
    if (p.loanable && !t.loanable) return false;
    if (p.dewey && deweyClass(t.dewey, t.lcc) !== p.dewey) return false;
    if (p.genre && !genresOf(t).includes(p.genre)) return false;
    if (p.tags?.length && !p.tags.every(id => t.tag_ids.includes(id))) return false;
    if (p.owner && t.copy_list && !t.copy_list.some(c => ownerKey(c.owner) === p.owner)) return false;
    if (p.location && t.locations && !t.locations.includes(p.location)) return false;
    if (!words.length) return true;
    const hay = fold([t.title, t.subtitle, t.authors, t.publisher, t.series, t.subjects.join(' '), t.notes, t.description,
      t.isbn13, t.isbn10, t.year, t.dewey, t.lcc].filter(Boolean).join(' '));
    return words.every(w => hay.includes(w));
  });
  // Best match: words in the title count most, then authors, then subjects and series, then anything else
  const score = new Map<string, number>();
  if (words.length && p.sort === 'relevance') {
    for (const t of list) {
      const ti = fold(`${t.title} ${t.subtitle ?? ''}`), au = fold(t.authors ?? ''), su = fold(`${t.subjects.join(' ')} ${t.series ?? ''}`);
      score.set(t.id, words.reduce((n, w) => n + (ti.includes(w) ? 6 : au.includes(w) ? 4 : su.includes(w) ? 2 : 1), 0) + (fold(t.title).startsWith(words.join(' ')) ? 3 : 0));
    }
  }
  const cmp = {
    relevance: (a: TitleView, b: TitleView) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0) || sortTitle(a.title).localeCompare(sortTitle(b.title)),
    title: (a: TitleView, b: TitleView) => sortTitle(a.title).localeCompare(sortTitle(b.title)),
    author: (a: TitleView, b: TitleView) => firstAuthor(a).localeCompare(firstAuthor(b)) || sortTitle(a.title).localeCompare(sortTitle(b.title)),
    year: (a: TitleView, b: TitleView) => (b.year ?? -1) - (a.year ?? -1) || sortTitle(a.title).localeCompare(sortTitle(b.title)),
    added: (a: TitleView, b: TitleView) => b.added.localeCompare(a.added),
  }[p.sort ?? 'title'];
  list = list.sort(cmp);
  // Counts for the filter sidebar, among the books found
  const tagCounts: Record<string, number> = {};
  const facets = { available: 0, loanable: 0, inHouse: 0, first: 0, privately: 0, media: {} as Record<string, number>, dewey: {} as Record<string, number>, genre: {} as Record<string, number>,
    owners: undefined as Record<string, number> | undefined, locations: undefined as Record<string, number> | undefined };
  for (const t of list) {
    // Owners only for librarians: only their searches carry the copies
    if (t.copy_list) {
      facets.owners ??= {};
      for (const k of new Set(t.copy_list.map(c => ownerKey(c.owner)))) facets.owners[k] = (facets.owners[k] ?? 0) + 1;
    }
    if (t.locations) {
      facets.locations ??= {};
      for (const k of t.locations) facets.locations[k] = (facets.locations[k] ?? 0) + 1;
    }
    for (const id of t.tag_ids) tagCounts[id] = (tagCounts[id] ?? 0) + 1;
    if (t.available) facets.available++;
    if (t.loanable) facets.loanable++;
    if (t.copies > 0 && t.loanable === 0) facets.inHouse++;
    if (t.first_edition) facets.first++;
    if (t.privately_printed) facets.privately++;
    facets.media[t.media] = (facets.media[t.media] ?? 0) + 1;
    const d = deweyClass(t.dewey, t.lcc);
    if (d) facets.dewey[d] = (facets.dewey[d] ?? 0) + 1;
    for (const g of genresOf(t)) facets.genre[g] = (facets.genre[g] ?? 0) + 1;
  }
  const page = p.page ?? 0;
  return { total: list.length, page, pages: Math.max(1, Math.ceil(list.length / PAGE_SIZE)), titles: list.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), tagCounts, facets };
}

// ── Tags ─────────────────────────────────────────────────────────────────────

export const MAX_LIBRARY_TAGS = 60;
export type LibTag = { id: string; name: string; color: string; sort_order: number };
export async function libraryTags(sid: number): Promise<LibTag[]> {
  const { rows } = await pool.query('SELECT id, name, color, sort_order FROM library_tags WHERE customer_id = $1 ORDER BY sort_order, created_at', [sid]);
  return openRows(sid, rows, ['name']);
}
export async function readTagIds(sid: number, v: unknown): Promise<string[] | string> {
  if (!Array.isArray(v)) return 'That wasn’t understood';
  const ids = [...new Set(v.filter((x): x is string => typeof x === 'string' && UUID_RE.test(x)))];
  if (!ids.length) return [];
  const { rows } = await pool.query('SELECT id FROM library_tags WHERE customer_id = $1 AND id = ANY($2::uuid[])', [sid, ids]);
  if (rows.length !== ids.length) return 'A tag has been deleted: reload the page and try again';
  return ids;
}
export async function setTitleTags(sid: number, titleId: string, ids: string[]) {
  await pool.query('DELETE FROM library_title_tags WHERE title_id = $1', [titleId]);
  if (ids.length) await pool.query('INSERT INTO library_title_tags (title_id, tag_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING', [titleId, ids]);
}

// ── Titles ───────────────────────────────────────────────────────────────────

export type TitleInput = {
  title: string; subtitle: string | null; authors: string | null; publisher: string | null; year: number | null; pages: number | null;
  language: string | null; media: Media; isbn13: string | null; isbn10: string | null; dewey: string | null; lcc: string | null;
  subjects: string | null; description: string | null; notes: string | null; series: string | null;
  first_edition: boolean; privately_printed: boolean;
};

const txt = (v: unknown, max: number) => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

/** A title's fields as sent: the cleaned input, or what's wrong. `partial` keeps what isn't sent. */
export function readTitle(b: Record<string, unknown>, cur?: TitleInput): TitleInput | string {
  const has = (k: string) => b[k] !== undefined || !cur;
  const pick = <K extends keyof TitleInput>(k: K, v: TitleInput[K]) => (has(k) ? v : cur![k]);
  const title = pick('title', txt(b.title, 300) as string);
  if (!title) return 'Give the book a title';
  const int = (v: unknown, min: number, max: number) => { if (v === null || v === '' || v === undefined) return null; const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : NaN; };
  const year = pick('year', int(b.year, 1000, 2100));
  const pages = pick('pages', int(b.pages, 1, 50000));
  if (Number.isNaN(year)) return 'The year should be a year, such as 1975';
  if (Number.isNaN(pages)) return 'Pages should be a number';
  let isbn13 = cur?.isbn13 ?? null, isbn10 = cur?.isbn10 ?? null;
  if (has('isbn')) {
    const raw = txt(b.isbn, 40);
    if (raw) {
      const i = readIsbn(raw);
      if (!i) return 'That isn’t a valid ISBN (10 or 13 digits; check for a typing mistake)';
      isbn13 = i.isbn13; isbn10 = i.isbn10;
    } else { isbn13 = null; isbn10 = null; }
  }
  const media = pick('media', (MEDIA.includes(b.media as Media) ? b.media : 'book') as Media);
  return {
    title, subtitle: pick('subtitle', txt(b.subtitle, 300)), authors: pick('authors', txt(b.authors, 1000)),
    publisher: pick('publisher', txt(b.publisher, 200)), year, pages, language: pick('language', txt(b.language, 40)), media,
    isbn13, isbn10, dewey: pick('dewey', txt(b.dewey, 40)), lcc: pick('lcc', txt(b.lcc, 60)),
    subjects: pick('subjects', txt(b.subjects, 3000)), description: pick('description', txt(b.description, 8000)),
    notes: pick('notes', txt(b.notes, 4000)), series: pick('series', txt(b.series, 200)),
    first_edition: has('first_edition') ? b.first_edition === true : cur!.first_edition,
    privately_printed: has('privately_printed') ? b.privately_printed === true : cur!.privately_printed,
  };
}

/** The stored fields of a title, opened (for editing a part of it). */
export async function titleInput(sid: number, id: string): Promise<TitleInput | null> {
  const { rows } = await pool.query('SELECT * FROM library_titles WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL', [id, sid]);
  if (!rows[0]) return null;
  const [t] = await openRows(sid, rows, [...TITLE_SEALED]);
  return {
    title: t.title, subtitle: t.subtitle, authors: t.authors, publisher: t.publisher, year: t.year, pages: t.pages, language: t.language,
    media: t.media, isbn13: t.isbn13, isbn10: t.isbn10, dewey: t.dewey, lcc: t.lcc, subjects: t.subjects, description: t.description,
    notes: t.notes, series: t.series, first_edition: t.first_edition, privately_printed: t.privately_printed,
  };
}

async function sealedTitle(sid: number, t: TitleInput) {
  const s = (v: string | null) => sealText(sid, v);
  return [await s(t.title), await s(t.subtitle), await s(t.authors), await s(t.publisher), await s(t.description), await s(t.subjects),
    await s(t.notes), await s(t.series)];
}

export async function createTitle(sid: number, t: TitleInput, by: string | null, extra: { source?: string | null; ext?: Record<string, string>; copies?: number;
  owner?: string | null; loanable?: boolean; shelf?: string | null; location?: string | null } = {}): Promise<string> {
  const sealed = await sealedTitle(sid, t);
  const { rows: [r] } = await pool.query(
    `INSERT INTO library_titles (customer_id, title, subtitle, authors, publisher, description, subjects, notes, series,
       year, pages, language, media, isbn13, isbn10, dewey, lcc, first_edition, privately_printed, source, ext_ids, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id`,
    [sid, ...sealed, t.year, t.pages, t.language, t.media, t.isbn13, t.isbn10, t.dewey, t.lcc, t.first_edition, t.privately_printed,
      extra.source ?? 'manual', JSON.stringify(extra.ext ?? {}), by]);
  const n = Math.max(0, Math.min(50, extra.copies ?? 1));
  for (let i = 1; i <= n; i++) await addCopy(sid, r.id, { owner: extra.owner ?? null, loanable: extra.loanable ?? true, shelf: extra.shelf ?? null, location: extra.location ?? null });
  return r.id;
}

export async function updateTitle(sid: number, id: string, t: TitleInput) {
  const sealed = await sealedTitle(sid, t);
  await pool.query(
    `UPDATE library_titles SET title=$3, subtitle=$4, authors=$5, publisher=$6, description=$7, subjects=$8, notes=$9, series=$10,
       year=$11, pages=$12, language=$13, media=$14, isbn13=$15, isbn10=$16, dewey=$17, lcc=$18, first_edition=$19, privately_printed=$20, updated_at=now()
     WHERE id = $1 AND customer_id = $2`,
    [id, sid, ...sealed, t.year, t.pages, t.language, t.media, t.isbn13, t.isbn10, t.dewey, t.lcc, t.first_edition, t.privately_printed]);
}

/** Another title already in the catalogue with this ISBN, if any. */
export async function titleWithIsbn(sid: number, isbn13: string | null, except?: string): Promise<string | null> {
  if (!isbn13) return null;
  const { rows } = await pool.query(
    'SELECT id FROM library_titles WHERE customer_id = $1 AND isbn13 = $2 AND deleted_at IS NULL AND id IS DISTINCT FROM $3::uuid LIMIT 1', [sid, isbn13, except ?? null]);
  return rows[0]?.id ?? null;
}

// ── Copies ───────────────────────────────────────────────────────────────────

export async function addCopy(sid: number, titleId: string, c: { owner: string | null; loanable: boolean; shelf: string | null; note?: string | null; location?: string | null }) {
  const { rows: [r] } = await pool.query(
    `INSERT INTO library_copies (customer_id, title_id, copy_no, owner, loanable, shelf, note, location)
     VALUES ($1, $2, (SELECT COALESCE(MAX(copy_no), 0) + 1 FROM library_copies WHERE title_id = $2), $3, $4, $5, $6, $7) RETURNING id, copy_no`,
    [sid, titleId, await sealText(sid, c.owner), c.loanable, await sealText(sid, c.shelf), await sealText(sid, c.note ?? null), await sealText(sid, c.location ?? null)]);
  return r as { id: string; copy_no: number };
}

export async function copyOf(sid: number, copyId: string) {
  if (!UUID_RE.test(copyId)) return null;
  const { rows: [c] } = await pool.query(
    `SELECT c.*, l.id AS loan_id FROM library_copies c LEFT JOIN library_loans l ON l.copy_id = c.id AND l.returned_at IS NULL
     WHERE c.id = $1 AND c.customer_id = $2`, [copyId, sid]);
  return c ?? null;
}

// ── People ───────────────────────────────────────────────────────────────────

export async function isSocietyMember(sid: number, userId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 WHERE EXISTS (SELECT 1 FROM customer_members WHERE customer_id = $1 AND user_id::text = $2)
        OR EXISTS (SELECT 1 FROM customer_roles WHERE tenant_id = $1 AND user_id::text = $2 AND role = 'customer_admin')`, [sid, userId]);
  return rows.length > 0;
}

/** How a member can be reached: a verified email, and/or devices with notifications on for this Society. */
export async function reachOf(sid: number, userIds: string[]): Promise<Map<string, { email: boolean; push: boolean }>> {
  const out = new Map<string, { email: boolean; push: boolean }>();
  if (!userIds.length) return out;
  const { rows } = await pool.query(
    `SELECT u.id::text AS id, (u.email IS NOT NULL AND u.email_verified_at IS NOT NULL) AS email,
            EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = u.id)
              AND NOT COALESCE(p.muted_kinds, '{}') @> ARRAY['library']::text[]
              AND NOT COALESCE(p.muted_societies, '{}') @> ARRAY[$2]::int[] AS push
     FROM users u LEFT JOIN push_prefs p ON p.user_id = u.id WHERE u.id::text = ANY($1::text[])`, [userIds, sid]);
  for (const r of rows) out.set(r.id, { email: r.email, push: r.push });
  return out;
}

const libUrl = (sid: number, titleId?: string) => `/society/${sid}/library${titleId ? `?book=${titleId}` : ''}`;

/**
 * Tell a member something about their library books, by notification and (if they have
 * a verified address) email. `title` is left out of anything sent from a private Society.
 * `respectPrefs`: automatic notices honour "Email me reminders"; a librarian's message is sent anyway.
 */
async function tellMember(sid: number, userId: string, m: { heading: string; line: string; privateLine: string; titleId?: string; message?: string | null; respectPrefs: boolean }): Promise<string[]> {
  const [{ rows: [s] }, priv] = await Promise.all([pool.query('SELECT name, status FROM customers WHERE id = $1', [sid]), isPrivateSociety(sid)]);
  if (!s || s.status === 'closed') return [];
  const line = priv ? m.privateLine : m.line;
  const channels: string[] = [];
  const reach = (await reachOf(sid, [userId])).get(userId);
  if (reach?.push) {
    await pushToUsers([userId], { title: m.heading.replace('{society}', s.name), body: (m.message ? `${line} ${m.message}` : line).slice(0, 160), url: libUrl(sid, m.titleId), tag: `${sid}:library` },
      { kind: 'library', societyId: sid });
    channels.push('push');
  }
  const { rows: [u] } = await pool.query(
    `SELECT u.email, COALESCE(p.email_reminders, true) AS on, COALESCE(p.muted_societies, '{}') AS muted
     FROM users u LEFT JOIN push_prefs p ON p.user_id = u.id
     WHERE u.id::text = $1 AND u.email IS NOT NULL AND u.email_verified_at IS NOT NULL`, [userId]);
  if (u && (!m.respectPrefs || (u.on && !(u.muted as number[]).includes(sid)))) {
    const body = [
      m.message ? `A message from the librarian of ${s.name}:\n\n${m.message}\n` : null,
      line,
      `Your library: ${PRODUCT_URL}${libUrl(sid, m.titleId)}`,
      m.message ? 'To reply, contact the librarian in person or through the Society.' : 'To stop these emails, switch off “Email me reminders” in Profile → Notifications: ' + `${PRODUCT_URL}/profile#notifications`,
    ].filter(Boolean).join('\n\n');
    await sendMemberNotice({ to: u.email, subject: m.heading.replace('{society}', s.name), text: body });
    channels.push('email');
  }
  return channels;
}

// ── Loans ────────────────────────────────────────────────────────────────────

type Result<T = Record<string, unknown>> = ({ ok: true } & T) | { ok: false; status: number; error: string };

async function titleName(sid: number, titleId: string | null): Promise<string> {
  if (!titleId) return 'a book';
  const { rows } = await pool.query('SELECT title FROM library_titles WHERE id = $1', [titleId]);
  if (!rows[0]) return 'a book';
  return (await openRows(sid, rows, ['title']))[0].title;
}

export async function checkout(a: LibAccess, b: { copyId: unknown; borrowerId: unknown; dueOn?: unknown; override?: unknown }): Promise<Result<{ loanId: string; dueOn: string }>> {
  const sid = a.societyId;
  const copy = typeof b.copyId === 'string' ? await copyOf(sid, b.copyId) : null;
  if (!copy) return { ok: false, status: 404, error: 'That copy isn’t in the catalogue' };
  if (copy.loan_id) return { ok: false, status: 409, error: 'That copy is already on loan' };
  if (copy.status !== 'available') return { ok: false, status: 409, error: `That copy is marked ${copy.status}` };
  if (!copy.loanable) return { ok: false, status: 409, error: 'That copy is for in-house reading only' };
  const borrower = typeof b.borrowerId === 'string' && UUID_RE.test(b.borrowerId) ? b.borrowerId : null;
  if (!borrower || !(await isSocietyMember(sid, borrower))) return { ok: false, status: 400, error: 'Choose a member of the Society to lend it to' };
  const s = await librarySettings(sid);
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM library_loans WHERE customer_id = $1 AND borrower_id = $2 AND returned_at IS NULL', [sid, borrower]);
  if (n >= s.max_loans && b.override !== true) return { ok: false, status: 409, error: `They already have ${n} book${n === 1 ? '' : 's'} out (the limit is ${s.max_loans}). Lend it anyway?` };
  // Set aside for someone else?
  const { rows: ready } = await pool.query(
    `SELECT h.user_id::text AS uid, u.user_handle FROM library_holds h LEFT JOIN users u ON u.id = h.user_id
     WHERE h.title_id = $1 AND h.status = 'ready' AND h.user_id IS DISTINCT FROM $2::uuid`, [copy.title_id, borrower]);
  const { rows: [{ free }] } = await pool.query(
    `SELECT count(*)::int AS free FROM library_copies c WHERE c.title_id = $1 AND c.loanable AND c.status = 'available'
       AND NOT EXISTS (SELECT 1 FROM library_loans l WHERE l.copy_id = c.id AND l.returned_at IS NULL)`, [copy.title_id]);
  if (ready.length >= free && b.override !== true) return { ok: false, status: 409, error: `This book is set aside for @${ready[0].user_handle}. Lend it anyway?` };
  const today = ukDay();
  let due = addDays(today, s.loan_days);
  if (typeof b.dueOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.dueOn)) {
    if (b.dueOn < today) return { ok: false, status: 400, error: 'The due date can’t be in the past' };
    due = b.dueOn;
  }
  const { rows: [loan] } = await pool.query(
    `INSERT INTO library_loans (customer_id, copy_id, title_id, borrower_id, due_on, out_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [sid, copy.id, copy.title_id, borrower, due, a.userId]);
  await pool.query(`UPDATE library_holds SET status = 'collected', closed_at = now() WHERE title_id = $1 AND user_id = $2 AND status IN ('waiting', 'ready')`, [copy.title_id, borrower]);
  const name = await titleName(sid, copy.title_id);
  void tellMember(sid, borrower, { heading: 'Borrowed from {society}’s library', line: `You’ve borrowed “${name}”. It’s due back ${showDay(due)}.`,
    privateLine: `You’ve borrowed a book. It’s due back ${showDay(due)}.`, titleId: copy.title_id, respectPrefs: true }).catch(e => console.error('[library] notice', e));
  return { ok: true, loanId: loan.id, dueOn: due };
}

async function loanOf(sid: number, loanId: string) {
  if (!UUID_RE.test(loanId)) return null;
  const { rows: [l] } = await pool.query('SELECT * FROM library_loans WHERE id = $1 AND customer_id = $2', [loanId, sid]);
  return l ?? null;
}

/** Make the first waiting reservation ready, if a copy is free for it. Returns who it's set aside for. */
async function promoteHold(sid: number, titleId: string): Promise<string | null> {
  const s = await librarySettings(sid);
  const { rows: [free] } = await pool.query(
    `SELECT (SELECT count(*) FROM library_copies c WHERE c.title_id = $1 AND c.status = 'available' AND c.loanable
               AND NOT EXISTS (SELECT 1 FROM library_loans l WHERE l.copy_id = c.id AND l.returned_at IS NULL))::int
          - (SELECT count(*) FROM library_holds WHERE title_id = $1 AND status = 'ready')::int AS n`, [titleId]);
  if (free.n <= 0) return null;
  const { rows: [h] } = await pool.query(
    `UPDATE library_holds SET status = 'ready', ready_until = $2
     WHERE id = (SELECT id FROM library_holds WHERE title_id = $1 AND status = 'waiting' AND user_id IS NOT NULL ORDER BY placed_at LIMIT 1)
     RETURNING user_id::text AS uid`, [titleId, addDays(ukDay(), s.hold_days)]);
  if (!h) return null;
  const name = await titleName(sid, titleId);
  void tellMember(sid, h.uid, { heading: 'A book you reserved is ready – {society}', line: `“${name}” is set aside for you until ${showDay(addDays(ukDay(), s.hold_days))}. Ask a librarian for it.`,
    privateLine: `A book you reserved is set aside for you until ${showDay(addDays(ukDay(), s.hold_days))}. Ask a librarian for it.`, titleId, respectPrefs: false }).catch(e => console.error('[library] notice', e));
  const { rows: [u] } = await pool.query('SELECT user_handle FROM users WHERE id::text = $1', [h.uid]);
  return u?.user_handle ?? null;
}

export async function returnLoan(a: LibAccess, loanId: string): Promise<Result<{ setAsideFor: string | null; late: boolean }>> {
  const l = await loanOf(a.societyId, loanId);
  if (!l) return { ok: false, status: 404, error: 'That loan wasn’t found' };
  if (l.returned_at) return { ok: false, status: 409, error: 'That book has already been returned' };
  const { rows: [r] } = await pool.query(
    `UPDATE library_loans SET returned_at = now(), in_by = $2, late = ((now() AT TIME ZONE 'Europe/London')::date > due_on)
     WHERE id = $1 AND returned_at IS NULL RETURNING late`, [l.id, a.userId]);
  const setAsideFor = l.title_id ? await promoteHold(a.societyId, l.title_id) : null;
  return { ok: true, setAsideFor, late: !!r?.late };
}

export async function renewLoan(a: LibAccess, loanId: string, override: boolean): Promise<Result<{ dueOn: string }>> {
  const l = await loanOf(a.societyId, loanId);
  if (!l || l.returned_at) return { ok: false, status: 404, error: 'That loan wasn’t found' };
  const s = await librarySettings(a.societyId);
  if (l.renewals >= s.max_renewals && !override) return { ok: false, status: 409, error: `It has been renewed ${l.renewals} time${l.renewals === 1 ? '' : 's'} (the limit is ${s.max_renewals}). Renew anyway?` };
  const { rows: [w] } = await pool.query(`SELECT count(*)::int AS n FROM library_holds WHERE title_id = $1 AND status = 'waiting'`, [l.title_id]);
  if (w.n > 0 && !override) return { ok: false, status: 409, error: `${w.n} member${w.n === 1 ? ' is' : 's are'} waiting for this book. Renew anyway?` };
  const today = ukDay();
  const from = isoDay(l.due_on)! > today ? isoDay(l.due_on)! : today;
  const due = addDays(from, s.loan_days);
  await pool.query(`UPDATE library_loans SET due_on = $2, renewals = renewals + 1, reminded = '{}' WHERE id = $1`, [l.id, due]);
  return { ok: true, dueOn: due };
}

export async function setDue(a: LibAccess, loanId: string, dueOn: unknown): Promise<Result<{ dueOn: string }>> {
  const l = await loanOf(a.societyId, loanId);
  if (!l || l.returned_at) return { ok: false, status: 404, error: 'That loan wasn’t found' };
  if (typeof dueOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dueOn) || isNaN(Date.parse(dueOn))) return { ok: false, status: 400, error: 'Choose a date' };
  await pool.query(`UPDATE library_loans SET due_on = $2, reminded = '{}' WHERE id = $1`, [l.id, dueOn]);
  return { ok: true, dueOn };
}

export async function contactBorrower(a: LibAccess, loanId: string, message: unknown): Promise<Result<{ channels: string[] }>> {
  const l = await loanOf(a.societyId, loanId);
  if (!l) return { ok: false, status: 404, error: 'That loan wasn’t found' };
  if (!l.borrower_id) return { ok: false, status: 409, error: 'Who borrowed this book is no longer kept, so they can’t be contacted from here' };
  const text = typeof message === 'string' ? message.trim().slice(0, 2000) : '';
  if (!text) return { ok: false, status: 400, error: 'Write a message' };
  const name = await titleName(a.societyId, l.title_id);
  const due = isoDay(l.due_on)!;
  const about = l.returned_at ? `About “${name}”, which you returned.` : `About “${name}”, due back ${showDay(due)}.`;
  const channels = await tellMember(a.societyId, l.borrower_id, {
    heading: 'Message from the librarian – {society}', line: about, privateLine: l.returned_at ? 'About a book you borrowed.' : `About a book you have out, due back ${showDay(due)}.`,
    titleId: l.title_id ?? undefined, message: text, respectPrefs: false,
  });
  if (!channels.length) return { ok: false, status: 409, error: 'This member has no verified email address and no notifications switched on, so they can’t be reached from here. Contact them in person.' };
  await pool.query('INSERT INTO library_contacts (customer_id, loan_id, sent_by, channels) VALUES ($1, $2, $3, $4)', [a.societyId, l.id, a.userId, channels]);
  return { ok: true, channels };
}

/** Librarians: current loans, and recent returns while the borrower is still kept. */
export async function loanLists(sid: number) {
  const { rows } = await pool.query(
    `SELECT l.id, l.title_id, l.copy_id, c.copy_no, l.borrower_id::text AS borrower_id, u.user_handle AS handle, u.user_full_name AS name,
            l.out_at, l.due_on, l.returned_at, l.late, l.renewals,
            (SELECT max(k.sent_at) FROM library_contacts k WHERE k.loan_id = l.id) AS contacted_at
     FROM library_loans l LEFT JOIN library_copies c ON c.id = l.copy_id LEFT JOIN users u ON u.id = l.borrower_id
     WHERE l.customer_id = $1 AND (l.returned_at IS NULL OR (l.borrower_id IS NOT NULL AND l.returned_at > now() - interval '90 days'))
     ORDER BY l.returned_at IS NOT NULL, l.due_on, l.out_at DESC LIMIT 500`, [sid]);
  const titleIds = [...new Set(rows.map(r => r.title_id).filter(Boolean))];
  const { rows: ts } = titleIds.length ? await pool.query('SELECT id, title, authors, cover FROM library_titles WHERE id = ANY($1::uuid[])', [titleIds]) : { rows: [] };
  const titles = new Map((await openRows(sid, ts, ['title', 'authors'])).map(t => [t.id, t]));
  const reach = await reachOf(sid, [...new Set(rows.map(r => r.borrower_id).filter(Boolean))]);
  const today = ukDay();
  const loans = rows.map(r => {
    const due = isoDay(r.due_on)!;
    const t = titles.get(r.title_id);
    return {
      id: r.id, title_id: r.title_id, title: t?.title ?? '(deleted)', authors: t?.authors ?? null, cover: t?.cover ?? null, copy_no: r.copy_no,
      borrower: r.borrower_id ? { id: r.borrower_id, handle: r.handle, name: r.name ?? null, ...(reach.get(r.borrower_id) ?? { email: false, push: false }) } : null,
      out_at: new Date(r.out_at).toISOString(), due_on: due, returned_at: r.returned_at ? new Date(r.returned_at).toISOString() : null,
      late: r.late, renewals: r.renewals, days_left: daysBetween(today, due), contacted_at: r.contacted_at ? new Date(r.contacted_at).toISOString() : null,
    };
  });
  return { current: loans.filter(l => !l.returned_at), returned: loans.filter(l => l.returned_at) };
}

// ── Reservations ─────────────────────────────────────────────────────────────

export async function placeHold(a: LibAccess, titleId: unknown): Promise<Result<{ id: string; status: string }>> {
  if (!a.userId || typeof titleId !== 'string' || !UUID_RE.test(titleId)) return { ok: false, status: 400, error: 'Choose a book' };
  const [t] = await loadTitles(a.societyId, { ids: [titleId], viewer: a.userId });
  if (!t) return { ok: false, status: 404, error: 'That book isn’t in the catalogue' };
  if (!t.copies) return { ok: false, status: 409, error: 'The library has no copy of this book at the moment' };
  if (t.mine?.loan_due) return { ok: false, status: 409, error: 'You have this book already' };
  if (t.mine?.hold) return { ok: false, status: 409, error: 'You’ve already reserved this book' };
  const { rows: [h] } = await pool.query(
    'INSERT INTO library_holds (customer_id, title_id, user_id) VALUES ($1, $2, $3) RETURNING id', [a.societyId, titleId, a.userId]);
  // A free copy (or one to read in the library) can be set aside straight away
  const promoted = t.available > t.waiting || (t.loanable === 0 && t.copies > 0) ? await promoteHold(a.societyId, titleId) : null;
  return { ok: true, id: h.id, status: promoted ? 'ready' : 'waiting' };
}

export async function changeHold(a: LibAccess, holdId: string, action: unknown): Promise<Result> {
  if (!UUID_RE.test(holdId)) return { ok: false, status: 404, error: 'Not found' };
  const { rows: [h] } = await pool.query('SELECT * FROM library_holds WHERE id = $1 AND customer_id = $2', [holdId, a.societyId]);
  if (!h || !['waiting', 'ready'].includes(h.status)) return { ok: false, status: 404, error: 'That reservation wasn’t found' };
  const mine = h.user_id && h.user_id === a.userId;
  if (action === 'cancel') {
    if (!mine && !a.isLibrarian) return { ok: false, status: 403, error: 'Forbidden' };
    await pool.query(`UPDATE library_holds SET status = 'cancelled', closed_at = now() WHERE id = $1`, [h.id]);
    if (h.status === 'ready') await promoteHold(a.societyId, h.title_id);
    return { ok: true };
  }
  if (action === 'ready') {
    if (!a.isLibrarian) return { ok: false, status: 403, error: 'Forbidden' };
    if (h.status !== 'waiting') return { ok: false, status: 409, error: 'It’s already set aside' };
    const s = await librarySettings(a.societyId);
    await pool.query(`UPDATE library_holds SET status = 'ready', ready_until = $2 WHERE id = $1`, [h.id, addDays(ukDay(), s.hold_days)]);
    const name = await titleName(a.societyId, h.title_id);
    if (h.user_id) void tellMember(a.societyId, h.user_id, { heading: 'A book you reserved is ready – {society}', line: `“${name}” is set aside for you. Ask a librarian for it.`,
      privateLine: 'A book you reserved is set aside for you. Ask a librarian for it.', titleId: h.title_id, respectPrefs: false }).catch(() => {});
    return { ok: true };
  }
  return { ok: false, status: 400, error: 'That wasn’t understood' };
}

export async function holdLists(sid: number) {
  const { rows } = await pool.query(
    `SELECT h.id, h.title_id, h.status, h.placed_at, h.ready_until, h.user_id::text AS user_id, u.user_handle AS handle, u.user_full_name AS name
     FROM library_holds h LEFT JOIN users u ON u.id = h.user_id WHERE h.customer_id = $1 AND h.status IN ('waiting', 'ready') ORDER BY h.placed_at`, [sid]);
  const ids = [...new Set(rows.map(r => r.title_id))];
  const titles = new Map((await loadTitles(sid, { ids })).map(t => [t.id, t]));
  return rows.map(r => ({
    id: r.id, title_id: r.title_id, title: titles.get(r.title_id)?.title ?? '(deleted)', available: titles.get(r.title_id)?.available ?? 0,
    status: r.status, placed_at: new Date(r.placed_at).toISOString(), ready_until: isoDay(r.ready_until),
    member: r.user_id ? { id: r.user_id, handle: r.handle, name: r.name ?? null } : null,
  }));
}

/** A member's own books: what they have out and what they've reserved. */
export async function myLibrary(sid: number, userId: string) {
  const [{ rows: loans }, { rows: holds }] = await Promise.all([
    pool.query(`SELECT id, title_id, due_on, out_at, renewals FROM library_loans WHERE customer_id = $1 AND borrower_id = $2 AND returned_at IS NULL ORDER BY due_on`, [sid, userId]),
    pool.query(`SELECT id, title_id, status, ready_until, placed_at FROM library_holds WHERE customer_id = $1 AND user_id = $2 AND status IN ('waiting', 'ready') ORDER BY placed_at`, [sid, userId]),
  ]);
  const ids = [...new Set([...loans, ...holds].map(r => r.title_id).filter(Boolean))];
  const titles = new Map((await loadTitles(sid, { ids, viewer: userId })).map(t => [t.id, t]));
  const today = ukDay();
  return {
    loans: loans.map(l => ({ id: l.id, title: titles.get(l.title_id) ? publicView(titles.get(l.title_id)!) : null, due_on: isoDay(l.due_on)!,
      out_at: new Date(l.out_at).toISOString(), renewals: l.renewals, days_left: daysBetween(today, isoDay(l.due_on)!) })),
    holds: holds.map(h => ({ id: h.id, title: titles.get(h.title_id) ? publicView(titles.get(h.title_id)!) : null, status: h.status,
      ready_until: isoDay(h.ready_until), position: titles.get(h.title_id)?.mine?.hold?.position ?? 0 })),
  };
}

// ── Statistics ───────────────────────────────────────────────────────────────

export async function libraryStats(sid: number) {
  const today = ukDay();
  const [{ rows: [c] }, { rows: media }, { rows: [l] }, { rows: monthly }, { rows: top }, { rows: byTag }, { rows: [h] }] = await Promise.all([
    pool.query(
      `SELECT (SELECT count(*) FROM library_titles WHERE customer_id = $1 AND deleted_at IS NULL)::int AS titles,
              count(*) FILTER (WHERE c.status = 'available')::int AS copies,
              count(*) FILTER (WHERE c.status = 'available' AND c.loanable)::int AS loanable,
              count(*) FILTER (WHERE c.status = 'available' AND NOT c.loanable)::int AS in_house,
              count(*) FILTER (WHERE c.status = 'available' AND c.owner IS NOT NULL)::int AS lent_to_library,
              count(*) FILTER (WHERE c.status = 'missing')::int AS missing,
              (SELECT count(*) FROM library_titles t WHERE t.customer_id = $1 AND t.deleted_at IS NULL
                 AND NOT EXISTS (SELECT 1 FROM library_loans x WHERE x.title_id = t.id))::int AS never_borrowed
       FROM library_copies c JOIN library_titles t ON t.id = c.title_id AND t.deleted_at IS NULL WHERE c.customer_id = $1`, [sid]),
    pool.query(`SELECT media, count(*)::int AS n FROM library_titles WHERE customer_id = $1 AND deleted_at IS NULL GROUP BY media ORDER BY n DESC`, [sid]),
    pool.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE returned_at IS NULL)::int AS current,
              count(*) FILTER (WHERE returned_at IS NULL AND due_on < $2::date)::int AS overdue,
              count(*) FILTER (WHERE returned_at IS NULL AND due_on BETWEEN $2::date AND $2::date + 3)::int AS due_soon,
              count(*) FILTER (WHERE returned_at IS NOT NULL)::int AS returned,
              count(*) FILTER (WHERE returned_at IS NOT NULL AND NOT late)::int AS on_time,
              count(*) FILTER (WHERE returned_at IS NOT NULL AND late)::int AS late,
              round(avg(extract(epoch FROM returned_at - out_at) / 86400) FILTER (WHERE returned_at IS NOT NULL))::int AS avg_days,
              COALESCE(sum(renewals), 0)::int AS renewals,
              count(DISTINCT borrower_id) FILTER (WHERE returned_at IS NULL)::int AS borrowers_now
       FROM library_loans WHERE customer_id = $1`, [sid, today]),
    pool.query(
      `WITH m AS (SELECT generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') AS month)
       SELECT to_char(m.month, 'YYYY-MM') AS month,
              (SELECT count(*) FROM library_loans l WHERE l.customer_id = $1 AND date_trunc('month', l.out_at) = m.month)::int AS lent,
              (SELECT count(*) FROM library_loans l WHERE l.customer_id = $1 AND date_trunc('month', l.returned_at) = m.month AND NOT l.late)::int AS on_time,
              (SELECT count(*) FROM library_loans l WHERE l.customer_id = $1 AND date_trunc('month', l.returned_at) = m.month AND l.late)::int AS late
       FROM m ORDER BY m.month`, [sid]),
    pool.query(
      `SELECT l.title_id, count(*)::int AS n FROM library_loans l JOIN library_titles t ON t.id = l.title_id AND t.deleted_at IS NULL
       WHERE l.customer_id = $1 GROUP BY l.title_id ORDER BY n DESC LIMIT 8`, [sid]),
    pool.query(
      `SELECT g.id, g.name, g.color, count(l.id)::int AS n FROM library_tags g
       JOIN library_title_tags tt ON tt.tag_id = g.id JOIN library_loans l ON l.title_id = tt.title_id
       WHERE g.customer_id = $1 GROUP BY g.id ORDER BY n DESC LIMIT 10`, [sid]),
    pool.query(`SELECT count(*) FILTER (WHERE status = 'waiting')::int AS waiting, count(*) FILTER (WHERE status = 'ready')::int AS ready FROM library_holds WHERE customer_id = $1`, [sid]),
  ]);
  const topTitles = top.length ? await loadTitles(sid, { ids: top.map(t => t.title_id) }) : [];
  const names = new Map(topTitles.map(t => [t.id, t.title]));
  const tags = await openRows(sid, byTag, ['name']);
  return {
    catalogue: { ...c, media },
    loans: { ...l, avg_days: l.avg_days ?? null, on_time_pct: l.returned ? Math.round((l.on_time / l.returned) * 100) : null },
    holds: h, monthly,
    top: top.map(t => ({ id: t.title_id, title: names.get(t.title_id) ?? '(deleted)', n: t.n })),
    byTag: tags.map(t => ({ id: t.id, name: t.name, color: t.color, n: t.n })),
  };
}

// ── The library link ─────────────────────────────────────────────────────────

const hashToken = (raw: string) => crypto.createHash('sha256').update(`library-link:${raw}`).digest('hex');

export async function currentLink(sid: number) {
  const { rows: [l] } = await pool.query(
    `SELECT id, created_at, expires_at, last_used_at, uses FROM library_links
     WHERE customer_id = $1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now()) ORDER BY created_at DESC LIMIT 1`, [sid]);
  return l ?? null;
}

/** A new library link (the old one stops working). The token is shown once. */
export async function newLink(sid: number, by: string | null, days: number | null): Promise<{ token: string; expires_at: string | null }> {
  const token = crypto.randomBytes(18).toString('base64url');
  await pool.query('UPDATE library_links SET revoked_at = now() WHERE customer_id = $1 AND revoked_at IS NULL', [sid]);
  const { rows: [l] } = await pool.query(
    `INSERT INTO library_links (customer_id, token_hash, created_by, expires_at) VALUES ($1, $2, $3, CASE WHEN $4::int IS NULL THEN NULL ELSE now() + make_interval(days => $4::int) END)
     RETURNING expires_at`, [sid, hashToken(token), by, days]);
  return { token, expires_at: l.expires_at ? new Date(l.expires_at).toISOString() : null };
}

export async function revokeLink(sid: number) {
  await pool.query('UPDATE library_links SET revoked_at = now() WHERE customer_id = $1 AND revoked_at IS NULL', [sid]);
}

/** The Society a library link opens, if it still works (and the Library is still on). */
export async function linkSociety(raw: string): Promise<{ id: number; name: string; visibility: string; hero_image: string | null } | null> {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]{20,40}$/.test(raw)) return null;
  const { rows: [r] } = await pool.query(
    `SELECT c.id, c.name, c.visibility, c.hero_image, l.id AS link_id FROM library_links l JOIN customers c ON c.id = l.customer_id
     WHERE l.token_hash = $1 AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at > now())
       AND 'library' = ANY(c.enabled_extensions) AND c.status IS DISTINCT FROM 'closed' AND c.suspended_at IS NULL`, [hashToken(raw)]);
  if (!r) return null;
  await pool.query('UPDATE library_links SET uses = uses + 1, last_used_at = now() WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < now() - interval \'1 minute\')', [r.link_id]);
  return { id: r.id, name: r.name, visibility: r.visibility, hero_image: r.hero_image };
}

// Library-link searches: a few a second is plenty for a person, and stops anyone copying the catalogue wholesale
const hits = new Map<string, number[]>();
export function linkThrottled(key: string, limit = 90, windowMs = 5 * 60_000): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter(t => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < windowMs)) hits.delete(k);
  return list.length > limit;
}

// ── The hourly pass: reminders, reservations that weren't collected, forgetting borrowers ──

export async function libraryPass(now = new Date(), opts: { force?: boolean } = {}): Promise<{ forgotten: number; expired: number; reminded: number }> {
  // Forget who borrowed a book, once its return is old enough
  const { rowCount: forgotten } = await pool.query(
    `UPDATE library_loans l SET borrower_id = NULL, forgotten_at = now()
     WHERE l.returned_at IS NOT NULL AND l.borrower_id IS NOT NULL
       AND l.returned_at < now() - make_interval(days => COALESCE((SELECT s.keep_borrower_days FROM library_settings s WHERE s.customer_id = l.customer_id), 30))`);
  await pool.query(
    `UPDATE library_holds h SET user_id = NULL
     WHERE h.status IN ('collected', 'cancelled', 'expired') AND h.user_id IS NOT NULL
       AND h.closed_at < now() - make_interval(days => COALESCE((SELECT s.keep_borrower_days FROM library_settings s WHERE s.customer_id = h.customer_id), 30))`);

  // Reservations set aside but not collected in time
  const today = ukDay(now);
  const { rows: expired } = await pool.query(
    `UPDATE library_holds SET status = 'expired', closed_at = now() WHERE status = 'ready' AND ready_until < $1::date RETURNING customer_id, title_id`, [today]);
  for (const e of expired) await promoteHold(e.customer_id, e.title_id).catch(err => console.error('[library] promote', err));

  // Reminders: two days before, on the day, then at 1, 7 and 28 days late (08:00 to 20:00 UK time)
  const hour = ukHour(now);
  if (!opts.force && (hour < 8 || hour >= 20)) return { forgotten: forgotten ?? 0, expired: expired.length, reminded: 0 };
  const { rows: due } = await pool.query(
    `SELECT l.id, l.customer_id AS sid, l.borrower_id::text AS uid, l.title_id, l.due_on, l.reminded, ($1::date - l.due_on) AS late
     FROM library_loans l JOIN customers c ON c.id = l.customer_id
     LEFT JOIN library_settings s ON s.customer_id = l.customer_id
     WHERE l.returned_at IS NULL AND l.borrower_id IS NOT NULL AND COALESCE(s.reminders, true)
       AND 'library' = ANY(c.enabled_extensions) AND c.status IS DISTINCT FROM 'closed' AND c.suspended_at IS NULL
       AND l.due_on <= $1::date + 2`, [today]);
  let reminded = 0;
  for (const r of due) {
    const late = Number(r.late);
    const kind = late <= -1 ? 'soon' : late === 0 ? 'due' : late < 7 ? 'late' : late < 28 ? 'week' : 'month';
    if ((r.reminded as string[]).includes(kind)) continue;
    const { rowCount } = await pool.query(`UPDATE library_loans SET reminded = array_append(reminded, $2) WHERE id = $1 AND NOT ($2 = ANY(reminded))`, [r.id, kind]);
    if (!rowCount) continue;
    const name = await titleName(r.sid, r.title_id);
    const dueDay = showDay(isoDay(r.due_on)!);
    const [heading, line, privateLine] = kind === 'soon' ? ['Library book due back soon – {society}', `“${name}” is due back ${dueDay}.`, `A library book is due back ${dueDay}.`]
      : kind === 'due' ? ['Library book due back today – {society}', `“${name}” is due back today.`, 'A library book is due back today.']
      : ['Library book overdue – {society}', `“${name}” was due back ${dueDay} (${late} day${late === 1 ? '' : 's'} ago). Please return it, or ask a librarian to renew it.`,
        `A library book was due back ${dueDay} (${late} day${late === 1 ? '' : 's'} ago). Please return it, or ask a librarian to renew it.`];
    await tellMember(r.sid, r.uid, { heading, line, privateLine, titleId: r.title_id, respectPrefs: true }).catch(err => console.error('[library] reminder', err));
    reminded++;
  }
  return { forgotten: forgotten ?? 0, expired: expired.length, reminded };
}
