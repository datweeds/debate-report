// Book covers: a librarian's photo or upload, or a copy of one from Open Library or
// Google Books. Kept in our own storage and screened like every other image. Server-only.

import { writeFile, mkdir, unlink } from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import pool from '../db';
import { screenImageUpload } from '../imageScan';
import { downloadCover } from './lookup';

const PREFIX = '/uploads/library/';
const DIR = path.join(process.cwd(), 'public', 'uploads', 'library');
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const MAX_COVER_BYTES = 5 * 1024 * 1024;

async function removeFile(p: string | null) {
  if (!p?.startsWith(PREFIX)) return;
  await unlink(path.join(DIR, path.basename(p))).catch(() => {});
}

/** Store a cover for a title, replacing any old one. */
export async function saveCover(sid: number, titleId: string, bytes: Buffer, mime: string, userId: string | null): Promise<{ ok: true; cover: string } | { ok: false; error: string }> {
  const ext = EXT[mime];
  if (!ext) return { ok: false, error: 'A cover must be a JPEG, PNG or WebP image' };
  if (bytes.length > MAX_COVER_BYTES) return { ok: false, error: 'A cover must be 5 MB or smaller' };
  const screen = await screenImageUpload({ bytes, mime, fileName: null, userId, societyId: sid, where: 'Library cover' });
  if (!screen.ok) return { ok: false, error: screen.error };
  const { rows: [t] } = await pool.query('SELECT cover FROM library_titles WHERE id = $1 AND customer_id = $2', [titleId, sid]);
  if (!t) return { ok: false, error: 'That book isn’t in the catalogue' };
  await mkdir(DIR, { recursive: true });
  const name = `${sid}-${crypto.randomBytes(9).toString('hex')}.${ext}`;
  await writeFile(path.join(DIR, name), bytes);
  await pool.query('UPDATE library_titles SET cover = $3, updated_at = now() WHERE id = $1 AND customer_id = $2', [titleId, sid, PREFIX + name]);
  await removeFile(t.cover);
  return { ok: true, cover: PREFIX + name };
}

/** Copy a cover from Open Library or Google Books. */
export async function fetchCover(sid: number, titleId: string, url: string, userId: string | null) {
  const got = await downloadCover(url);
  if (!got) return { ok: false as const, error: 'No cover could be found there' };
  return saveCover(sid, titleId, got.bytes, got.mime, userId);
}

export async function clearCover(sid: number, titleId: string) {
  const { rows: [t] } = await pool.query('SELECT cover FROM library_titles WHERE id = $1 AND customer_id = $2', [titleId, sid]);
  if (!t) return;
  await pool.query('UPDATE library_titles SET cover = NULL, updated_at = now() WHERE id = $1', [titleId]);
  await removeFile(t.cover);
}

// ── Bulk covers: match image file names to books ─────────────────────────────

export type CoverMatch = { name: string; titleId: string | null; how: 'librarything' | 'isbn' | 'title' | null; candidates: string[] };

const foldName = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\.[a-z0-9]{2,5}$/, '').replace(/[_\-.+]+/g, ' ').replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim();
const foldTitle = (s: string) => foldName(s).replace(/^(the|a|an) /, '');

/**
 * Which book each file is for, from its name: a LibraryThing book ID (as in the export's "Book ID"),
 * an ISBN, or the title (the whole title, or enough of its start to be the only match).
 */
export function matchCoverNames(names: string[], titles: { id: string; title: string; isbn13: string | null; isbn10: string | null; lt_book?: string }[]): CoverMatch[] {
  const byLt = new Map(titles.filter(t => t.lt_book).map(t => [t.lt_book!, t.id]));
  const byIsbn = new Map<string, string>();
  for (const t of titles) { if (t.isbn13) byIsbn.set(t.isbn13, t.id); if (t.isbn10) byIsbn.set(t.isbn10, t.id); }
  const folded = titles.map(t => ({ id: t.id, f: foldTitle(t.title) })).filter(t => t.f);
  return names.map(name => {
    const base = name.replace(/\.[A-Za-z0-9]{2,5}$/, '');
    const runs = [...(base.match(/\d{5,13}X?/gi) ?? []), ...(base.replace(/[\s-]/g, '').match(/\d{9,13}X?/gi) ?? [])];
    for (const run of runs) {
      if (byLt.has(run)) return { name, titleId: byLt.get(run)!, how: 'librarything', candidates: [] };
      if (byIsbn.has(run.toUpperCase())) return { name, titleId: byIsbn.get(run.toUpperCase())!, how: 'isbn', candidates: [] };
    }
    const f = foldTitle(base);
    if (f.length < 3) return { name, titleId: null, how: null, candidates: [] };
    const exact = folded.filter(t => t.f === f);
    if (exact.length === 1) return { name, titleId: exact[0].id, how: 'title', candidates: [] };
    const starts = folded.filter(t => t.f.startsWith(f) || (f.startsWith(t.f) && t.f.length >= 8));
    if (starts.length === 1 && f.length >= 6) return { name, titleId: starts[0].id, how: 'title', candidates: [] };
    const near = (exact.length ? exact : starts.length ? starts : folded.filter(t => f.length >= 6 && t.f.includes(f))).slice(0, 6);
    return { name, titleId: null, how: null, candidates: near.map(t => t.id) };
  });
}
