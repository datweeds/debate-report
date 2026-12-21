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
