// Video Studio: send a video's files, with byte ranges so players can seek. Server-only.
import path from 'path';
import { createReadStream } from 'fs';
import { stat } from 'fs/promises';
import { Readable } from 'stream';
import type { NextRequest } from 'next/server';
import pool from '@/lib/db';
import { VIDEO_DIR } from './studio';

export const KINDS = { video: 'video/mp4', captions: 'text/vtt; charset=utf-8', transcript: 'text/plain; charset=utf-8', poster: 'image/jpeg' } as const;
export type FileKind = keyof typeof KINDS;
export const isKind = (k: string): k is FileKind => k in KINDS;

/** A version's file, by kind (null if it hasn't been made). */
export async function assetFor(versionId: string, kind: FileKind) {
  const { rows: [a] } = await pool.query('SELECT storage_key, checksum FROM video_assets WHERE version_id = $1 AND kind = $2', [versionId, kind]);
  if (!a) return null;
  const file = path.join(VIDEO_DIR, a.storage_key);
  if (!file.startsWith(VIDEO_DIR + path.sep)) return null;
  return { file, checksum: a.checksum as string };
}

export async function sendAsset(req: NextRequest, versionId: string, kind: FileKind, opts: { download?: string; cache?: 'private' | 'public' } = {}) {
  const a = await assetFor(versionId, kind);
  if (!a) return new Response('Not found', { status: 404 });
  return sendFile(req, a.file, KINDS[kind], a.checksum, opts);
}

/** Send a file, with byte ranges. */
export async function sendFile(req: NextRequest, file: string, type: string, checksum: string, opts: { download?: string; cache?: 'private' | 'public' } = {}) {
  const a = { file, checksum };
  const size = (await stat(a.file).catch(() => null))?.size;
  if (size == null) return new Response('Not found', { status: 404 });
  const headers: Record<string, string> = {
    'Content-Type': type, 'Accept-Ranges': 'bytes', ETag: `"${a.checksum.slice(0, 32)}"`,
    'Cache-Control': `${opts.cache ?? 'private'}, max-age=300`, 'X-Content-Type-Options': 'nosniff',
    ...(opts.download ? { 'Content-Disposition': `attachment; filename="${opts.download.replace(/[^\w.\- ]+/g, '').slice(0, 100) || 'video'}"` } : {}),
  };
  const range = req.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    // "bytes=a-b", "bytes=a-" (to the end) or "bytes=-n" (the last n bytes)
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const body = Readable.toWeb(createReadStream(a.file, { start, end })) as ReadableStream;
    return new Response(body, { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) } });
  }
  const body = Readable.toWeb(createReadStream(a.file)) as ReadableStream;
  return new Response(body, { status: 200, headers: { ...headers, 'Content-Length': String(size) } });
}
