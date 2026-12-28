// Importing a catalogue (a LibraryThing export: Excel, CSV or tab-separated; or new.vote's own
// export) and exporting one as CSV. Server-only.
//
// LibraryThing's Collections carry the library's rules, so they are read as:
//   "For Borrowing"                    → copies that can be borrowed
//   "In-house Reading Only" (or "Reference")  → copies to read in the library only
//   "Owner - X"                        → who owns the copies: the Society (the owner chosen as the
//                                         Society's, by default the commonest), else X, its owner
//   "First Edition", "Privately Printed" → those details
//   anything else                      → a tag
// Loans and private comments in the file are never imported (they name people): loans are
// listed back so a librarian can record them by hand.

import ExcelJS from 'exceljs';
import pool from '../db';
import { readIsbn } from './isbn';
import { createTitle, libraryTags, loadTitles, MAX_LIBRARY_TAGS, setTitleTags, updateTitle, titleInput, type Media, type TitleInput } from './server';
import { sealText } from '../societyCrypto';
import { lookupIsbn } from './lookup';
import { findDetails } from './describe';
import { fetchCover } from './covers';

export const MAX_IMPORT_ROWS = 20000;
export const MAX_IMPORT_BYTES = 15 * 1024 * 1024;

type Sheet = { headers: string[]; rows: string[][] };

/** CSV or tab-separated text, with quoted fields. */
function parseDelimited(text: string): Sheet {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const sep = (first.match(/\t/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? '\t' : ',';
  const out: string[][] = [];
  let row: string[] = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += ch;
    } else if (ch === '"' && field === '') q = true;
    else if (ch === sep) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = ''; if (row.some(x => x !== '')) out.push(row); row = [];
      if (out.length > MAX_IMPORT_ROWS + 1) break;
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); if (row.some(x => x !== '')) out.push(row); }
  return { headers: (out[0] ?? []).map(h => h.trim()), rows: out.slice(1) };
}

async function readSheet(name: string, buf: Buffer): Promise<Sheet> {
  if (/\.xlsx$/i.test(name) || buf.subarray(0, 2).toString('latin1') === 'PK') {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) return { headers: [], rows: [] };
    const cell = (v: ExcelJS.CellValue): string => {
      if (v == null) return '';
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      if (typeof v === 'object') {
        if ('richText' in v) return v.richText.map(r => r.text).join('');
        if ('text' in v) return String(v.text);
        if ('result' in v) return v.result == null ? '' : String(v.result);
      }
      return String(v);
    };
    const all: string[][] = [];
    ws.eachRow({ includeEmpty: false }, r => {
      if (all.length > MAX_IMPORT_ROWS + 1) return;
      const vals: string[] = [];
      for (let i = 1; i <= ws.columnCount; i++) vals.push(cell(r.getCell(i).value).trim());
      all.push(vals);
    });
    return { headers: all[0] ?? [], rows: all.slice(1) };
  }
  // UTF-16 (LibraryThing's tab-separated export) or UTF-8
  const text = buf[0] === 0xff && buf[1] === 0xfe ? buf.subarray(2).toString('utf16le') : buf.toString('utf8').replace(/^﻿/, '');
  return parseDelimited(text);
}

export type ImportRow = {
  line: number; key: string | null; input: TitleInput; tags: string[]; copies: number; ownerLabel: string | null; loanable: boolean;
  ext: Record<string, string>; loan: { patron: string; out: string; due: string } | null; skip: string | null;
};

const SKIP_COLLECTIONS = /^(your library|wishlist|read but unowned|to read|currently reading|favorites|favourites)$/i;
const NOT_OWNED = /^(wishlist|read but unowned)$/i;

function mapRows(sheet: Sheet): { format: string; rows: ImportRow[]; privateComments: number } {
  const idx = (...names: string[]) => { for (const n of names) { const i = sheet.headers.findIndex(h => h.toLowerCase() === n.toLowerCase()); if (i >= 0) return i; } return -1; };
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  const lt = idx('Book ID', 'Book Id') >= 0;
  const nv = idx('ISBN-13') >= 0 && idx('Authors') >= 0;
  const c = {
    id: idx('Book ID', 'Book Id'), work: idx('Work id', 'Work ID'), title: idx('Title'), subtitle: idx('Subtitle'),
    author: idx('Primary Author', 'Authors', 'Author'), author2: idx('Secondary Author'), role2: idx('Secondary Author Role'),
    publication: idx('Publication'), publisher: idx('Publisher'), date: idx('Date', 'Year'), pages: idx('Page Count', 'Pages'),
    language: idx('Languages', 'Language'), media: idx('Media'), isbns: idx('ISBNs'), isbn: idx('ISBN', 'ISBN-13'), isbn10: idx('ISBN-10'),
    dewey: idx('Dewey Decimal', 'Dewey'), lcc: idx('LC Classification', 'LCC'), subjects: idx('Subjects'), comment: idx('Comment', 'Notes'),
    review: idx('Review', 'Description'), privateComment: idx('Private Comment'), tags: idx('Tags'), collections: idx('Collections'),
    copies: idx('Copies'), series: idx('Series'), first: idx('First edition'), priv: idx('Privately printed'), inHouse: idx('In-house only copies'),
    owners: idx('Owners'), patron: idx('Lending Patron'), status: idx('Lending Status'), start: idx('Lending Start'), end: idx('Lending End'),
  };
  let privateComments = 0;
  const rows = sheet.rows.slice(0, MAX_IMPORT_ROWS).map((r, i): ImportRow => {
    let title = get(r, c.title), subtitle = get(r, c.subtitle) || null;
    if (lt && !subtitle) { const m = /^(.{2,}?):\s+(.+)$/.exec(title); if (m) { title = m[1]; subtitle = m[2]; } }
    const authors = [get(r, c.author), ...get(r, c.author2).split('|').map((a, k) => {
      const role = get(r, c.role2).split('|')[k]?.trim();
      return a.trim() && a.includes(',') ? `${a.trim()}${role && role !== 'Primary Contributor' ? ` (${role})` : ''}` : '';
    })].filter(Boolean).join('; ') || null;
    const pub = get(r, c.publication);
    const publisher = get(r, c.publisher) || (pub ? pub.split(/\s\(|,/)[0].trim() : '') || null;
    const yearM = /(1[4-9]\d\d|20\d\d)/.exec(get(r, c.date) || pub);
    const isbnRaw = [...get(r, c.isbns).replace(/[[\]]/g, '').split(','), ...get(r, c.isbn).replace(/[[\]]/g, '').split(','), get(r, c.isbn10)];
    const isbn = isbnRaw.map(x => readIsbn(x.trim())).find(Boolean) ?? null;
    const mediaRaw = get(r, c.media).toLowerCase();
    const media: Media = /magazine|journal|periodical/.test(mediaRaw) ? 'magazine' : /ebook|e-book|kindle|digital/.test(mediaRaw) ? 'ebook'
      : !mediaRaw || /book|paperback|hardcover|hardback/.test(mediaRaw) ? 'book' : 'other';
    const language = get(r, c.language).split(',').map(x => x.trim()).find(x => x && !/undetermined/i.test(x)) ?? null;
    const tags = get(r, c.tags).split(',').map(x => x.trim()).filter(Boolean);
    let loanable = true, ownerLabel: string | null = null, first = /^(yes|true|1)$/i.test(get(r, c.first)), priv = /^(yes|true|1)$/i.test(get(r, c.priv));
    let skip: string | null = null;
    for (const col of get(r, c.collections).split(',').map(x => x.trim()).filter(Boolean)) {
      if (/^for borrowing$/i.test(col)) continue;
      if (/in-?house|reference only|not for (loan|borrowing)/i.test(col)) loanable = false;
      else if (/^owner\s*[-–:]\s*(.+)$/i.test(col)) ownerLabel = /^owner\s*[-–:]\s*(.+)$/i.exec(col)![1].trim();
      else if (/^first edition$/i.test(col)) first = true;
      else if (/privately printed/i.test(col)) priv = true;
      else if (NOT_OWNED.test(col)) skip = `In “${col}”, so not owned`;
      else if (!SKIP_COLLECTIONS.test(col)) tags.push(col);
    }
    if (nv) { if (get(r, c.owners)) ownerLabel = get(r, c.owners).split(';')[0].trim(); }
    let copies = Math.max(1, Math.min(50, parseInt(get(r, c.copies), 10) || 1));
    if (nv && /^\d+$/.test(get(r, c.inHouse)) && Number(get(r, c.inHouse)) >= copies) loanable = false;
    if (get(r, c.privateComment)) privateComments++;
    const lending = get(r, c.status);
    const pages = parseInt(get(r, c.pages), 10);
    if (!title) skip = 'No title';
    if (media === 'ebook') copies = Math.min(copies, 1);
    return {
      line: i + 2, key: get(r, c.id) || null,
      input: {
        title: title.slice(0, 300), subtitle: subtitle?.slice(0, 300) ?? null, authors: authors?.slice(0, 1000) ?? null, publisher: publisher?.slice(0, 200) ?? null,
        year: yearM ? Number(yearM[1]) : null, pages: pages > 0 && pages < 50000 ? pages : null, language, media,
        isbn13: isbn?.isbn13 ?? null, isbn10: isbn?.isbn10 ?? null, dewey: get(r, c.dewey).slice(0, 40) || null, lcc: get(r, c.lcc).slice(0, 60) || null,
        subjects: get(r, c.subjects).split(/\||\n/).map(s => s.replace(/\s*>\s*/g, ' — ').trim()).filter(Boolean).join('\n') || null,
        description: get(r, c.review).slice(0, 8000) || null, notes: (get(r, c.comment) !== get(r, c.review) ? get(r, c.comment) : '').slice(0, 4000) || null,
        series: get(r, c.series).slice(0, 200) || null, first_edition: first, privately_printed: priv,
      },
      tags: [...new Map(tags.map(t => [t.toLowerCase(), t.slice(0, 40)] as [string, string]).reverse()).values()],
      copies, ownerLabel, loanable,
      ext: Object.fromEntries(Object.entries({ lt_book: get(r, c.id), lt_work: get(r, c.work) }).filter(([, v]) => v)),
      loan: /checked out|on loan/i.test(lending) ? { patron: get(r, c.patron), out: get(r, c.start), due: get(r, c.end) } : null,
      skip,
    };
  });
  return { format: lt ? 'LibraryThing' : nv ? 'new.vote' : 'spreadsheet', rows, privateComments };
}

export type ImportPlan = Awaited<ReturnType<typeof planImport>>;

/** Read the file and say what importing it would do, without changing anything. */
export async function planImport(sid: number, fileName: string, buf: Buffer, opts: { societyOwner?: string | null } = {}) {
  const sheet = await readSheet(fileName, buf);
  if (!sheet.headers.length) return { ok: false as const, error: 'The file is empty, or isn’t a spreadsheet' };
  const { format, rows, privateComments } = mapRows(sheet);
  if (!sheet.headers.some(h => /^title$/i.test(h))) return { ok: false as const, error: 'The file has no “Title” column. Export from LibraryThing as Excel, CSV or tab-separated, with all columns.' };
  const existing = await loadTitles(sid);
  const byLt = new Set<string>();
  const { rows: ltRows } = await pool.query(`SELECT ext_ids->>'lt_book' AS k FROM library_titles WHERE customer_id = $1 AND deleted_at IS NULL AND ext_ids ? 'lt_book'`, [sid]);
  for (const r of ltRows) byLt.add(r.k);
  const byIsbn = new Set(existing.map(t => t.isbn13).filter(Boolean));
  const owners: Record<string, number> = {};
  for (const r of rows) if (!r.skip && r.ownerLabel) owners[r.ownerLabel] = (owners[r.ownerLabel] ?? 0) + r.copies;
  const societyOwner = opts.societyOwner !== undefined ? opts.societyOwner : Object.entries(owners).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  for (const r of rows) {
    if (r.skip) continue;
    if (r.key && byLt.has(r.key)) r.skip = 'Already in the catalogue';
    else if (!r.key && r.input.isbn13 && byIsbn.has(r.input.isbn13)) r.skip = 'A book with this ISBN is already in the catalogue';
  }
  const tagsNow = new Set((await libraryTags(sid)).map(t => t.name.toLowerCase()));
  // Each new tag once, in its commonest spelling ("Work Books" over a stray "work books")
  const spellings = new Map<string, Map<string, number>>();
  for (const t of rows.filter(r => !r.skip).flatMap(r => r.tags)) {
    if (tagsNow.has(t.toLowerCase())) continue;
    const m = spellings.get(t.toLowerCase()) ?? new Map<string, number>();
    m.set(t, (m.get(t) ?? 0) + 1); spellings.set(t.toLowerCase(), m);
  }
  const newTags = [...spellings.values()].map(m => [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  const take = rows.filter(r => !r.skip);
  return {
    ok: true as const, format, rows, societyOwner, owners,
    summary: {
      inFile: rows.length, toAdd: take.length, copies: take.reduce((n, r) => n + r.copies, 0),
      withIsbn: take.filter(r => r.input.isbn13).length, inHouse: take.filter(r => !r.loanable).length,
      skipped: rows.filter(r => r.skip).map(r => ({ line: r.line, title: r.input.title, why: r.skip! })),
      newTags, privateComments,
      loans: rows.filter(r => r.loan).map(r => ({ title: r.input.title, patron: r.loan!.patron, out: r.loan!.out, due: r.loan!.due })),
      media: take.reduce<Record<string, number>>((m, r) => ({ ...m, [r.input.media]: (m[r.input.media] ?? 0) + 1 }), {}),
    },
  };
}

// Background filling of descriptions and covers after an import (gently: one book at a time)
const progress = new Map<number, { total: number; done: number; running: boolean }>();
export const enrichProgress = (sid: number) => progress.get(sid) ?? null;

const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Fill in one book from public sources, only where it's empty: by its ISBN (details and a cover,
 * once: "filled"), then a description and subjects (which its genres are read from) by its title
 * and author (once: "details"). Nothing a librarian typed is replaced.
 */
export async function enrichTitle(sid: number, id: string, userId: string | null) {
  const cur = await titleInput(sid, id);
  if (!cur) return;
  const { rows: [row] } = await pool.query('SELECT cover, ext_ids FROM library_titles WHERE id = $1', [id]);
  const ext = (row?.ext_ids ?? {}) as Record<string, string>;
  const next: TitleInput = { ...cur };
  if (next.isbn13 && !ext.filled) {
    const found = await lookupIsbn(next.isbn13);
    if (found) {
      for (const k of ['subtitle', 'publisher', 'year', 'pages', 'language', 'description', 'subjects', 'dewey', 'lcc'] as const) {
        if (next[k] == null && found[k] != null) (next as Record<string, unknown>)[k] = found[k];
      }
      if (!next.authors && found.authors) next.authors = found.authors;
      if (Object.keys(found.ext).length) await pool.query(`UPDATE library_titles SET ext_ids = ext_ids || $2::jsonb WHERE id = $1`, [id, JSON.stringify(found.ext)]);
      Object.assign(ext, found.ext);
      if (!row?.cover && found.coverUrl) await fetchCover(sid, id, found.coverUrl, userId);
    }
    await pool.query(`UPDATE library_titles SET ext_ids = ext_ids || '{"filled":"1"}'::jsonb WHERE id = $1`, [id]);
    await pause(1000);
  }
  if ((!next.description || !next.subjects) && !ext.details) {
    const d = await findDetails({ title: next.title, authors: next.authors, olWork: ext.ol_work ?? null },
      { description: !next.description, subjects: !next.subjects });
    if (!next.description && d.description) next.description = d.description;
    if (!next.subjects && d.subjects) next.subjects = d.subjects;
    await pool.query(`UPDATE library_titles SET ext_ids = ext_ids || '{"details":"1"}'::jsonb WHERE id = $1`, [id]);
  }
  if (Object.keys(next).some(k => next[k as keyof TitleInput] !== cur[k as keyof TitleInput])) await updateTitle(sid, id, next);
}

async function enrich(sid: number, ids: string[], userId: string | null) {
  progress.set(sid, { total: ids.length, done: 0, running: true });
  for (const id of ids) {
    try { await enrichTitle(sid, id, userId); } catch (e) { console.error('[library] enrich', e); }
    const p = progress.get(sid)!; p.done++;
    await pause(1000);
  }
  progress.get(sid)!.running = false;
}

/** Fill in books that still lack a description, subjects or cover, from sources not yet tried for them. */
export async function enrichMissing(sid: number, userId: string | null): Promise<number> {
  if (progress.get(sid)?.running) return 0;
  const { rows } = await pool.query(
    `SELECT id FROM library_titles
     WHERE customer_id = $1 AND deleted_at IS NULL AND (
       (isbn13 IS NOT NULL AND (cover IS NULL OR description IS NULL) AND NOT ext_ids ? 'filled')
       OR ((description IS NULL OR subjects IS NULL) AND NOT ext_ids ? 'details'))
     ORDER BY created_at`, [sid]);
  if (rows.length) void enrich(sid, rows.map(r => r.id), userId);
  return rows.length;
}

/** Import the rows a plan would add. Returns how many titles and copies were added. */
export async function runImport(sid: number, plan: Extract<ImportPlan, { ok: true }>, userId: string | null, opts: { enrich: boolean }) {
  const tags = await libraryTags(sid);
  const tagId = new Map(tags.map(t => [t.name.toLowerCase(), t.id]));
  const PALETTE = ['#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6', '#ef4444', '#eab308', '#64748b'];
  let order = tags.length;
  for (const name of plan.summary.newTags) {
    if (tagId.size >= MAX_LIBRARY_TAGS) break;
    const { rows: [t] } = await pool.query(
      'INSERT INTO library_tags (customer_id, name, color, sort_order) VALUES ($1, $2, $3, $4) RETURNING id',
      [sid, await sealText(sid, name), PALETTE[order % PALETTE.length], order]);
    order++;
    tagId.set(name.toLowerCase(), t.id);
  }
  const added: string[] = [];
  let copies = 0;
  for (const r of plan.rows) {
    if (r.skip) continue;
    const owner = r.ownerLabel && r.ownerLabel !== plan.societyOwner ? r.ownerLabel : null;
    const id = await createTitle(sid, r.input, userId, { source: plan.format === 'LibraryThing' ? 'librarything' : 'import', ext: r.ext, copies: r.copies, owner, loanable: r.loanable });
    const ids = r.tags.map(t => tagId.get(t.toLowerCase())).filter((x): x is string => !!x);
    if (ids.length) await setTitleTags(sid, id, ids);
    added.push(id); copies += r.copies;
  }
  if (opts.enrich && added.length && !progress.get(sid)?.running) void enrich(sid, added, userId);
  return { titles: added.length, copies };
}

// ── Export ───────────────────────────────────────────────────────────────────

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s;
};

export async function exportCsv(sid: number): Promise<string> {
  const [titles, tags] = await Promise.all([loadTitles(sid, { librarian: true }), libraryTags(sid)]);
  const tagName = new Map(tags.map(t => [t.id, t.name]));
  const head = ['Title', 'Subtitle', 'Authors', 'Publisher', 'Year', 'Pages', 'Language', 'Media', 'ISBN-13', 'ISBN-10', 'Dewey', 'LCC',
    'Subjects', 'Series', 'Tags', 'Copies', 'In-house only copies', 'Owners', 'First edition', 'Privately printed', 'Description', 'Notes', 'Added', 'Has cover', 'LibraryThing book ID'];
  const lines = [head.join(',')];
  for (const t of titles.sort((a, b) => a.title.localeCompare(b.title))) {
    const cs = t.copy_list ?? [];
    const owners = [...new Set(cs.map(c => c.owner ?? 'The Society'))].join('; ');
    lines.push([t.title, t.subtitle, t.authors, t.publisher, t.year, t.pages, t.language, t.media, t.isbn13, t.isbn10, t.dewey, t.lcc,
      t.subjects.join(' | '), t.series, t.tag_ids.map(id => tagName.get(id)).filter(Boolean).join(', '), cs.length, cs.filter(c => !c.loanable).length,
      owners, t.first_edition ? 'yes' : '', t.privately_printed ? 'yes' : '', t.description, t.notes, t.added.slice(0, 10), t.cover ? 'yes' : '', t.ext_ids?.lt_book ?? ''].map(csvCell).join(','));
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}
