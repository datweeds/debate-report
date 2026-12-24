// Video Studio: recorded narration (server-only). A Society Admin can narrate a video in their
// own voice, on camera or not: one take per scene, uploaded as a file or recorded in the browser.
//
//   - A take belongs to the video and a scene, not to a version. It remembers the scene's words
//     when it was recorded, so a later edit to them shows the take as "recorded for earlier
//     wording" until it's recorded again or kept.
//   - Uploads are untrusted: the container is recognised from the file's first bytes (MP4/MOV,
//     WebM/Matroska, WAV, MP3, Ogg, FLAC) and ffprobe/ffmpeg are always told which demuxer to
//     use, so a file can't make them open other files or addresses. Up to 99 MB and 3 minutes,
//     with a sound track.
//   - Approving the script needs a current take for every scene in the video; the render job
//     records exactly which takes (by checksum) it used.
import crypto from 'crypto';
import path from 'path';
import { createReadStream, createWriteStream } from 'fs';
import { mkdir, open, rename, rm, stat } from 'fs/promises';
import { execFile } from 'child_process';
import type { PoolClient } from 'pg';
import pool from '@/lib/db';
import type { Manifest, Scene } from './manifest';
import { ENGINE_DIR, VIDEO_DIR } from './paths';

export const TAKE_MAX_BYTES = 99 * 1024 * 1024;     // the web server accepts 100 MB a request
export const TAKE_MAX_SECONDS = 180;
export type TakeFormat = 'mov' | 'matroska' | 'wav' | 'mp3' | 'ogg' | 'flac';
const EXT: Record<TakeFormat, string> = { mov: 'mp4', matroska: 'mkv', wav: 'wav', mp3: 'mp3', ogg: 'ogg', flac: 'flac' };

export type Take = {
  scene_id: string; text_hash: string; storage_key: string; format: TakeFormat; checksum: string; bytes: number; seconds: number;
  has_video: boolean; width: number | null; height: number | null; created_at: string; uploaded_by: string | null;
};

/** The words a scene's take should say, as a hash. */
export const sceneTextHash = (s: Scene) => crypto.createHash('sha256').update(JSON.stringify(s.lines.map(l => l.text.trim()))).digest('hex').slice(0, 32);
/** The scenes that need a take: those shown, with narration. */
export const narratedScenes = (m: Manifest) => m.scenes.filter(s => !s.hidden && s.lines.length);

export async function takesFor(db: PoolClient | typeof pool, pid: string): Promise<Take[]> {
  const { rows } = await db.query(
    `SELECT t.scene_id, t.text_hash, t.storage_key, t.format, t.checksum, t.bytes::float8 AS bytes, t.seconds, t.has_video, t.width, t.height, t.created_at,
            u.user_handle AS uploaded_by
     FROM video_takes t LEFT JOIN users u ON u.id = t.uploaded_by WHERE t.project_id = $1`, [pid]);
  return rows;
}

/** Which scenes still need a take, and which takes were recorded for different words. */
export function takeStatus(m: Manifest, takes: Take[]) {
  const missing: string[] = [], stale: string[] = [];
  for (const s of narratedScenes(m)) {
    const t = takes.find(x => x.scene_id === s.id);
    if (!t) missing.push(s.id); else if (t.text_hash !== sceneTextHash(s)) stale.push(s.id);
  }
  return { missing, stale, needed: narratedScenes(m).length };
}

/** What the render is made from: every take it uses, by checksum. */
export function renderInputs(m: Manifest, takes: Take[]) {
  return {
    presenter: m.settings.presenter ?? null,
    takes: narratedScenes(m).map(s => { const t = takes.find(x => x.scene_id === s.id)!; return { scene: s.id, storage_key: t.storage_key, checksum: t.checksum, format: t.format, has_video: t.has_video }; }),
  };
}
export type RenderInputs = ReturnType<typeof renderInputs>;

// ── Checking an upload ───────────────────────────────────────────────────────

/** The container, from the file's first bytes (null if it isn't one we accept). */
export function sniff(b: Buffer): TakeFormat | null {
  const s = (a: number, z: number) => b.toString('latin1', a, z);
  if (b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'matroska';
  if (['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(s(4, 8))) return 'mov';
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WAVE') return 'wav';
  if (s(0, 4) === 'OggS') return 'ogg';
  if (s(0, 4) === 'fLaC') return 'flac';
  if (s(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'mp3';
  return null;
}

const tool = (name: 'ffmpeg' | 'ffprobe', args: string[]) => new Promise<string>((res, rej) =>
  execFile(path.join(ENGINE_DIR, 'bin', name), ['-hide_banner', ...(name === 'ffmpeg' ? ['-nostdin'] : []), ...args],
    { timeout: 90_000, maxBuffer: 8 << 20, env: { PATH: process.env.PATH ?? '/usr/bin:/bin' } as unknown as NodeJS.ProcessEnv },
    (e, out, err) => e ? rej(new Error(String(err || e.message).trim().split('\n').slice(-2).join(' '))) : res(out)));

type Probe = { seconds: number; hasAudio: boolean; hasVideo: boolean; width: number | null; height: number | null };
async function probe(file: string, format: TakeFormat): Promise<Probe> {
  const j = JSON.parse(await tool('ffprobe', ['-v', 'error', '-f', format, '-print_format', 'json', '-show_format', '-show_streams', file]));
  type St = { codec_type: string; width?: number; height?: number; disposition?: { attached_pic?: number }; side_data_list?: { rotation?: number }[]; tags?: { rotate?: string } };
  const streams = (j.streams ?? []) as St[];
  const v = streams.find(x => x.codec_type === 'video' && !x.disposition?.attached_pic);   // cover art in a sound file isn't a picture
  const rot = Math.abs(Number(v?.side_data_list?.find(d => d.rotation != null)?.rotation ?? v?.tags?.rotate ?? 0)) % 180 === 90;
  return {
    seconds: Number(j.format?.duration), hasAudio: streams.some(x => x.codec_type === 'audio'), hasVideo: !!v,
    width: v ? (rot ? v.height : v.width) ?? null : null, height: v ? (rot ? v.width : v.height) ?? null : null,
  };
}

const sha256 = (file: string) => new Promise<string>((res, rej) => {
  const h = crypto.createHash('sha256');
  createReadStream(file).on('data', d => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
});

export class TakeError extends Error {}

/** Save a scene's take from an upload's body, replacing any take it had. */
export async function saveTake(sid: number, pid: string, sceneId: string, textHash: string, body: ReadableStream<Uint8Array>, by: string | null): Promise<Take> {
  const dir = path.join(VIDEO_DIR, String(sid), pid, 'takes');
  await mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.up-${crypto.randomBytes(6).toString('hex')}`);
  const cleanup: string[] = [tmp];
  try {
    // Write it to disk, stopping at the size limit
    let bytes = 0;
    const out = createWriteStream(tmp);
    const reader = body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > TAKE_MAX_BYTES) { await reader.cancel().catch(() => {}); throw new TakeError(`That file is over ${TAKE_MAX_BYTES >> 20} MB. Record each scene separately, or at a lower quality.`); }
        if (!out.write(value)) await new Promise<void>(r => out.once('drain', () => r()));
      }
    } finally { await new Promise<void>(r => out.end(() => r())); }
    if (bytes < 1000) throw new TakeError('That file is empty');

    const head = Buffer.alloc(16);
    const fh = await open(tmp, 'r'); try { await fh.read(head, 0, 16, 0); } finally { await fh.close(); }
    const format = sniff(head);
    if (!format) throw new TakeError('That isn’t a video or sound file we can use. Use MP4, MOV, WebM, WAV, MP3, M4A, Ogg or FLAC.');

    // WebM from a browser's recorder doesn't record its length: copy it into a fresh file that does
    let file = tmp;
    if (format === 'matroska') {
      const fixed = `${tmp}.mkv`; cleanup.push(fixed);
      await tool('ffmpeg', ['-loglevel', 'error', '-f', 'matroska', '-i', tmp, '-map', '0:v:0?', '-map', '0:a:0?', '-c', 'copy', '-f', 'matroska', fixed])
        .catch(e => { throw new TakeError(`That recording couldn’t be read (${(e as Error).message.slice(0, 120)})`); });
      file = fixed;
    }
    const p = await probe(file, format).catch(() => { throw new TakeError('That file couldn’t be read. Is it a complete video or sound file?'); });
    if (!p.hasAudio) throw new TakeError('That file has no sound. The take needs your voice.');
    if (!Number.isFinite(p.seconds) || p.seconds < 1) throw new TakeError('That take is too short');
    if (p.seconds > TAKE_MAX_SECONDS) throw new TakeError(`That take is ${Math.round(p.seconds)} seconds. Keep each scene under ${TAKE_MAX_SECONDS / 60} minutes.`);

    const checksum = await sha256(file);
    const size = (await stat(file)).size;
    const name = `${sceneId}-${checksum.slice(0, 10)}.${EXT[format]}`;
    await rename(file, path.join(dir, name));
    const key = path.join(String(sid), pid, 'takes', name);
    const { rows: [old] } = await pool.query(
      `SELECT storage_key FROM video_takes WHERE project_id = $1 AND scene_id = $2`, [pid, sceneId]);
    await pool.query(
      `INSERT INTO video_takes (project_id, scene_id, text_hash, storage_key, format, checksum, bytes, seconds, has_video, width, height, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (project_id, scene_id) DO UPDATE SET text_hash = $3, storage_key = $4, format = $5, checksum = $6, bytes = $7, seconds = $8,
         has_video = $9, width = $10, height = $11, uploaded_by = $12, created_at = now()`,
      [pid, sceneId, textHash, key, format, checksum, size, p.seconds, p.hasVideo, p.width, p.height, by]);
    if (old && old.storage_key !== key) await rm(path.join(VIDEO_DIR, old.storage_key), { force: true }).catch(() => {});
    return (await takesFor(pool, pid)).find(t => t.scene_id === sceneId)!;
  } finally {
    for (const f of cleanup) await rm(f, { force: true }).catch(() => {});
  }
}

export async function deleteTake(pid: string, sceneId: string) {
  const { rows: [t] } = await pool.query('DELETE FROM video_takes WHERE project_id = $1 AND scene_id = $2 RETURNING storage_key', [pid, sceneId]);
  if (t) await rm(path.join(VIDEO_DIR, t.storage_key), { force: true }).catch(() => {});
  return !!t;
}

/** Keep a take after its scene's words changed (the presenter says it still fits). */
export async function keepTake(pid: string, sceneId: string, textHash: string) {
  const { rowCount } = await pool.query('UPDATE video_takes SET text_hash = $3 WHERE project_id = $1 AND scene_id = $2', [pid, sceneId, textHash]);
  return !!rowCount;
}

/** The take's file and how to serve it. */
export function takeFile(t: Take) {
  const file = path.join(VIDEO_DIR, t.storage_key);
  if (!file.startsWith(VIDEO_DIR + path.sep)) return null;
  const type = t.format === 'mov' ? (t.has_video ? 'video/mp4' : 'audio/mp4') : t.format === 'matroska' ? (t.has_video ? 'video/webm' : 'audio/webm')
    : ({ wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', flac: 'audio/flac' } as const)[t.format];
  return { file, type };
}
