// Video Studio worker (pm2: video-worker, or video-worker-staging). Runs outside the web app so
// a ten-minute render never ties up the site.
//
//   script jobs   choose the statements, write the script (AI, or the template without it),
//                 run the checks and save version 1 for script review
//   render jobs   voice (or the presenter's recorded takes), pictures and assembly, by the engine in VIDEO_ENGINE_DIR (~/video-lab):
//                 at low priority, one render at a time across staging and live (a shared lock)
//   lifecycle     every 10 minutes: mark videos whose debate has changed, and alert (and for a
//                 statement removed or hidden by moderation, unpublish) when a featured
//                 statement is retracted, removed, hidden or flagged
//   tidy          every hour: remove files of videos that no longer exist
//
// Jobs are claimed one at a time (FOR UPDATE SKIP LOCKED), keyed so a retry never makes a second
// job or a second set of files, report progress, and stop when cancelled. The engine gets no
// credentials: only the job's files and the site's address.
//
//   bash scripts/video/worker.sh        (loads the app's .env files, then runs this with jiti)
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn, execFile, type ChildProcess } from 'child_process';
import { createReadStream } from 'fs';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'fs/promises';
import pool from '@/lib/db';
import { selectStatements } from '@/lib/video/select';
import { writeScript } from '@/lib/video/script';
import { meaningReview, type ReviewItem } from '@/lib/video/checks';
import { standing } from '@/lib/video/standing';
import { takeSnapshot, NotEligible, materialHash, type Snapshot } from '@/lib/video/snapshot';
import type { Manifest } from '@/lib/video/manifest';
import { sceneRefs } from '@/lib/video/edit';
import type { RenderInputs } from '@/lib/video/takes';
import { VIDEO_DIR, saveVersion, videoSettings, planExemptFor, log, unpublish, afterCancel } from '@/lib/video/studio';
import { notifyNew } from '@/lib/notify';

const ENGINE = process.env.VIDEO_ENGINE_DIR || path.join(os.homedir(), 'video-lab');
const APP_BASE = process.env.VIDEO_APP_BASE || `http://127.0.0.1:${process.env.APP_PORT || 3004}`;
const SITE = (process.env.VIDEO_SITE || process.env.NEXT_PUBLIC_BASE_URL || 'https://new.vote').replace(/\/$/, '');
const LOCK = path.join(ENGINE, '.render.lock');
const WORKER = `${os.hostname()}:${process.pid}`;
const RENDER_LIMIT_MS = 60 * 60_000;
const MAX_ATTEMPTS = 2;               // a render that fails is tried once more by itself, then waits for Retry
// How far through a render each engine step starts (for the progress bar)
const STEP_PCT: Record<string, [number, string]> = {
  voice: [3, 'Voicing the narration'], takes: [3, 'Preparing your recordings'], appView: [38, 'Capturing the argument map'],
  presenter: [41, 'Fitting your recordings to the scenes'], compose: [45, 'Laying out the scenes'],
  check: [48, 'Checking the layout'], render: [50, 'Drawing the pictures'], assemble: [92, 'Adding the voice and captions'],
};

let stopping = false;
let current: { jobId: string; child: ChildProcess | null } | null = null;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const say = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

type Job = { id: string; project_id: string; version_id: string | null; kind: 'script' | 'render'; idempotency_key: string; attempts: number; inputs: RenderInputs | null };

async function claim(kind: Job['kind']): Promise<Job | null> {
  const { rows: [j] } = await pool.query(
    `UPDATE video_jobs SET status = 'running', attempts = attempts + 1, started_at = now(), heartbeat_at = now(), worker = $2, error = NULL
     WHERE id = (SELECT id FROM video_jobs WHERE status = 'queued' AND kind = $1 ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
     RETURNING id, project_id, version_id, kind, idempotency_key, attempts, inputs`, [kind, WORKER]);
  return j ?? null;
}

const progress = (jobId: string, pct: number, step: string) =>
  pool.query(`UPDATE video_jobs SET progress = $2::jsonb, heartbeat_at = now() WHERE id = $1`, [jobId, JSON.stringify({ pct: Math.round(pct), step })]);

async function cancelled(jobId: string) {
  const { rows: [j] } = await pool.query('SELECT cancel_requested FROM video_jobs WHERE id = $1', [jobId]);
  return !j || j.cancel_requested;
}

async function finishCancelled(job: Job) {
  await pool.query(`UPDATE video_jobs SET status = 'cancelled', finished_at = now() WHERE id = $1`, [job.id]);
  await afterCancel(job.project_id, job.kind);
}

async function fail(job: Job, reason: string, detail?: string) {
  const again = job.kind === 'render' && job.attempts < MAX_ATTEMPTS && !detail?.includes('NotEligible');
  await pool.query(`UPDATE video_jobs SET status = $2, error = $3, finished_at = CASE WHEN $2 = 'failed' THEN now() END, progress = '{}' WHERE id = $1`,
    [job.id, again ? 'queued' : 'failed', (detail ?? reason).slice(-800)]);
  if (again) { say(`job ${job.id}: failed (${reason}); trying once more`); return; }
  await pool.query(`UPDATE video_projects SET status = 'failed', failure = $2, failed_stage = $3, updated_at = now() WHERE id = $1 AND status NOT IN ('cancelled')`,
    [job.project_id, reason, job.kind]);
  await log(pool, job.project_id, job.kind === 'script' ? 'Writing the script failed' : 'Making the video failed', { detail: reason });
}

// ── Script ───────────────────────────────────────────────────────────────────

async function runScript(job: Job) {
  const t0 = Date.now();
  const snapId = job.idempotency_key.replace(/^script:/, '');
  const { rows: [r] } = await pool.query(
    `SELECT p.customer_id, p.settings, p.created_by, p.status, s.data FROM video_projects p JOIN video_snapshots s ON s.project_id = p.id AND s.id = $2 WHERE p.id = $1`,
    [job.project_id, snapId]);
  if (!r || r.status === 'cancelled') return finishCancelled(job);
  // A retry after a crash: the version may already exist
  const { rows: [done] } = await pool.query('SELECT 1 FROM video_versions WHERE project_id = $1 AND snapshot_id = $2', [job.project_id, snapId]);
  if (done) { await pool.query(`UPDATE video_jobs SET status = 'done', finished_at = now() WHERE id = $1`, [job.id]); return; }

  const snap = r.data as Snapshot;
  const s = r.settings as { voice: string; targetSeconds: number; firstSide: 'for' | 'against' };
  await progress(job.id, 10, 'Choosing the most debated arguments');
  const sel = selectStatements(snap, { targetSeconds: s.targetSeconds, firstSide: s.firstSide });
  const planExempt = await planExemptFor(r.created_by, r.customer_id);
  await progress(job.id, 25, 'Writing the narration');
  const { manifest, notes, ai } = await writeScript(snap, sel, { voice: s.voice, targetSeconds: s.targetSeconds, useAi: true, planExempt });
  const pronounce = (await videoSettings(r.customer_id)).pronounce;
  if (pronounce.length) manifest.settings.pronounce = pronounce;
  // Narration carries over from the video's last version (a new snapshot), or from how it was started
  const { rows: [prev] } = await pool.query(`SELECT manifest->'settings' AS s FROM video_versions WHERE project_id = $1 ORDER BY number DESC LIMIT 1`, [job.project_id]);
  const narration = prev ? prev.s?.narration : (r.settings as { narration?: string }).narration;
  if (narration === 'recorded') { manifest.settings.narration = 'recorded'; if (prev?.s?.presenter) manifest.settings.presenter = prev.s.presenter; }
  if (await cancelled(job.id)) return finishCancelled(job);

  let extra: ReviewItem[] = [];
  if (ai.used) {
    await progress(job.id, 75, 'Reviewing the meaning');
    try { extra = await meaningReview(manifest, snap, planExempt); }
    catch (e) { notes.push(`The AI meaning review couldn’t run (${(e as Error).message}); the exact checks still did.`); }
  }
  if (sel.oneSided) notes.push(`Only the ${sel.oneSided === 'for' ? 'supporters' : 'opponents'} have arguments that can be featured, so the video is one-sided.`);
  if (await cancelled(job.id)) return finishCancelled(job);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const v = await saveVersion(client, { projectId: job.project_id, snapshotId: snapId, snap, manifest, reason: ai.used ? 'Script written by AI' : 'Script from the debate’s own words (no AI)',
      by: null, notes, ai: ai.used ? ai : null, extraItems: extra });
    await client.query(`UPDATE video_jobs SET status = 'done', finished_at = now(), version_id = $2, progress = '{"pct":100,"step":"Done"}',
                          cost = $3::jsonb WHERE id = $1`, [job.id, v.id, JSON.stringify({ seconds: (Date.now() - t0) / 1000, ai })]);
    await log(client, job.project_id, 'Script ready for review', { version: v.number, detail: ai.used ? `Written by ${ai.model ?? 'AI'}` : 'No AI: written from the debate’s own words' });
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
}

// ── Render ───────────────────────────────────────────────────────────────────

const sha256 = (file: string) => new Promise<string>((res, rej) => {
  const h = crypto.createHash('sha256');
  createReadStream(file).on('data', d => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
});
const run = (cmd: string, args: string[]) => new Promise<string>((res, rej) => execFile(cmd, args, { maxBuffer: 16 << 20 }, (e, out) => e ? rej(e) : res(out)));

async function runRender(job: Job) {
  const t0 = Date.now();
  const { rows: [r] } = await pool.query(
    `SELECT p.customer_id, p.status, v.number, v.manifest, s.data AS snapshot
     FROM video_versions v JOIN video_projects p ON p.id = v.project_id JOIN video_snapshots s ON s.id = v.snapshot_id
     WHERE v.id = $1 AND p.id = $2`, [job.version_id, job.project_id]);
  if (!r || r.status !== 'rendering') return finishCancelled(job);
  const sid = r.customer_id as number;
  const rel = path.join(String(sid), job.project_id, `v${r.number}`);
  const dir = path.join(VIDEO_DIR, rel);
  // A retry starts clean, so it never leaves two sets of files
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const snap = r.snapshot as Snapshot;
  await writeFile(path.join(dir, 'manifest.json'), JSON.stringify(r.manifest, null, 2));
  await writeFile(path.join(dir, 'snapshot.json'), JSON.stringify(snap, null, 2));
  await writeFile(path.join(dir, 'standing.json'), JSON.stringify(standing(snap), null, 2));
  // Recorded narration: the exact takes approved with the script, checked by checksum
  if ((r.manifest as Manifest).settings.narration === 'recorded') {
    if (!job.inputs?.takes?.length) return fail({ ...job, attempts: 99 }, 'The recordings for this video weren’t found. Approve the script again.');
    await mkdir(path.join(dir, 'takes'), { recursive: true });
    const scenes: Record<string, { file: string; format: string; hasVideo: boolean }> = {};
    for (const t of job.inputs.takes) {
      const src = path.join(VIDEO_DIR, t.storage_key), name = `${t.scene}${path.extname(t.storage_key)}`;
      if (!src.startsWith(VIDEO_DIR + path.sep) || await sha256(src).catch(() => null) !== t.checksum)
        return fail({ ...job, attempts: 99 }, 'A recording has changed or gone since the script was approved. Check the recordings, then approve the script again.');
      await copyFile(src, path.join(dir, 'takes', name));
      scenes[t.scene] = { file: name, format: t.format, hasVideo: t.has_video };
    }
    await writeFile(path.join(dir, 'takes.json'), JSON.stringify({ presenter: job.inputs.presenter, scenes }, null, 2));
  }
  await progress(job.id, 1, 'Waiting for another video to finish');

  // Only what the engine needs: no database, AI or other credentials
  const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: os.homedir(), LANG: 'C.UTF-8', VIDEO_SITE: SITE, THREADS: '3' } as unknown as NodeJS.ProcessEnv;
  const child = spawn('flock', [LOCK, 'nice', '-n', '10', 'node', path.join(ENGINE, 'engine', 'make.mjs'), dir, '--base', APP_BASE],
    { cwd: path.join(ENGINE, 'engine'), env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  current = { jobId: job.id, child };
  let tail = '';
  const keep = (b: Buffer) => { tail = (tail + b.toString()).slice(-4000); };
  child.stdout!.on('data', (b: Buffer) => {
    keep(b);
    for (const m of b.toString().matchAll(/^start: (\w+)/gm)) { const s = STEP_PCT[m[1]]; if (s) void progress(job.id, s[0], s[1]); }
  });
  child.stderr!.on('data', keep);
  const kill = () => { try { process.kill(-child.pid!, 'SIGTERM'); } catch {} setTimeout(() => { try { process.kill(-child.pid!, 'SIGKILL'); } catch {} }, 5000); };
  let stoppedBy = null as 'cancel' | 'timeout' | 'shutdown' | null;
  const beat = setInterval(async () => {
    try {
      await pool.query('UPDATE video_jobs SET heartbeat_at = now() WHERE id = $1', [job.id]);
      if (await cancelled(job.id)) { stoppedBy = 'cancel'; kill(); }
      else if (Date.now() - t0 > RENDER_LIMIT_MS) { stoppedBy = 'timeout'; kill(); }
      else if (stopping) { stoppedBy = 'shutdown'; kill(); }
    } catch (e) { say('heartbeat', (e as Error).message); }
  }, 5000);
  const code = await new Promise<number | null>(res => child.on('close', c => res(c)));
  clearInterval(beat);
  if (stopping) {
    // Shutting down (a deploy): back in the queue, to start again when the worker is back
    await pool.query(`UPDATE video_jobs SET status = 'queued', progress = '{}', attempts = attempts - 1 WHERE id = $1`, [job.id]);
    current = null;
    return;
  }
  current = null;
  if (stoppedBy === 'cancel') return finishCancelled(job);
  if (stoppedBy === 'timeout') return fail(job, 'Making the video took longer than an hour, so it was stopped.');
  if (code !== 0) return fail(job, 'Making the video failed. Retry it; if it fails again, the new.vote team can see why.', tail.replace(/\s+/g, ' '));

  const report = JSON.parse(await readFile(path.join(dir, 'render-report.json'), 'utf8')) as { seconds: number; items: ReviewItem[]; steps: Record<string, number>; voice: unknown };
  // A poster frame from the opening scene
  let posterAt = 5;
  try { const tl = JSON.parse(await readFile(path.join(dir, 'timeline.json'), 'utf8')); const o = tl.scenes.find((s: { id: string }) => s.id === 'opening'); if (o) posterAt = o.start + 2.5; } catch {}
  await run(path.join(ENGINE, 'bin', 'ffmpeg'), ['-y', '-loglevel', 'error', '-ss', String(posterAt), '-i', path.join(dir, 'video.mp4'), '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '3', path.join(dir, 'poster.jpg')]);
  // Intermediate files aren't kept
  for (const f of ['render.mp4', 'frames', 'voice-todo.json', 'takes', 'hf']) await rm(path.join(dir, f), { recursive: true, force: true });

  const files: [string, string, number | null][] = [
    ['video', 'video.mp4', report.seconds], ['captions', 'video.vtt', null], ['transcript', 'video-transcript.txt', null], ['poster', 'poster.jpg', null], ['report', 'render-report.json', null]];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [kind, name, seconds] of files) {
      const f = path.join(dir, name);
      await client.query(
        `INSERT INTO video_assets (version_id, kind, storage_key, checksum, bytes, seconds) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (version_id, kind) DO UPDATE SET storage_key = $3, checksum = $4, bytes = $5, seconds = $6, created_at = now()`,
        [job.version_id, kind, path.join(rel, name), await sha256(f), (await stat(f)).size, seconds]);
    }
    await client.query(`DELETE FROM video_review_items WHERE version_id = $1 AND origin = 'render'`, [job.version_id]);
    for (const i of report.items ?? []) {
      await client.query(`INSERT INTO video_review_items (version_id, origin, severity, code, scene, reason) VALUES ($1, 'render', $2, $3, $4, $5)`,
        [job.version_id, i.severity === 'blocking' ? 'blocking' : 'advisory', i.code, i.scene ?? null, i.reason]);
    }
    await client.query(`UPDATE video_jobs SET status = 'done', finished_at = now(), progress = '{"pct":100,"step":"Done"}', cost = $2::jsonb WHERE id = $1`,
      [job.id, JSON.stringify({ seconds: (Date.now() - t0) / 1000, steps: report.steps, voice: report.voice, template: 'hyperframes', engine: ENGINE })]);
    await client.query(`UPDATE video_projects SET status = 'final_review', updated_at = now() WHERE id = $1 AND status = 'rendering'`, [job.project_id]);
    await log(client, job.project_id, 'Video ready for final review', { version: r.number, detail: `${Math.round(report.seconds)} seconds, made in ${Math.round((Date.now() - t0) / 60000)} min` });
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
}

// ── Loops ────────────────────────────────────────────────────────────────────

async function loop(kind: Job['kind'], runner: (j: Job) => Promise<void>) {
  while (!stopping) {
    let job: Job | null = null;
    try {
      job = await claim(kind);
      if (!job) { await sleep(3000); continue; }
      say(`${kind} job ${job.id} (project ${job.project_id}, attempt ${job.attempts})`);
      await runner(job);
      say(`${kind} job ${job.id} finished`);
    } catch (e) {
      say(`${kind} job ${job?.id ?? '?'} error`, (e as Error).stack ?? e);
      if (job) await fail(job, kind === 'script' ? 'Writing the script failed. Retry it.' : 'Making the video failed. Retry it.', (e as Error).message).catch(() => {});
      await sleep(3000);
    }
  }
}

// Jobs whose worker stopped without saying so: back in the queue, or failed after too many tries
async function recoverStale() {
  const { rows } = await pool.query(
    `SELECT id, project_id, kind, attempts FROM video_jobs WHERE status = 'running' AND heartbeat_at < now() - interval '3 minutes'`);
  for (const j of rows) {
    if (j.attempts < 3) await pool.query(`UPDATE video_jobs SET status = 'queued', progress = '{}' WHERE id = $1`, [j.id]);
    else await fail({ ...j, attempts: 99 }, 'The step stopped unexpectedly several times. Retry it, or ask the new.vote team.');
    say(`recovered stale job ${j.id}`);
  }
}

async function adminsOf(sid: number): Promise<string[]> {
  const { rows } = await pool.query(`SELECT user_id::text AS id FROM customer_roles WHERE tenant_id = $1 AND role = 'customer_admin'`, [sid]);
  return rows.map(r => r.id);
}

const WHAT: Record<string, string> = { deleted: 'was deleted', retracted: 'was retracted', hidden: 'was hidden by moderation', flagged: 'was flagged and is awaiting moderation' };

async function lifecycle() {
  const { rows } = await pool.query(
    `SELECT p.id, p.customer_id, p.debate_id, p.status, p.published_version, p.alerts, p.out_of_date_at
     FROM video_projects p
     WHERE p.status NOT IN ('cancelled', 'snapshotting', 'scripting') AND (p.published_version IS NOT NULL OR p.status IN ('script_review', 'final_review', 'approved', 'rendering'))
       AND (p.checked_at IS NULL OR p.checked_at < now() - interval '10 minutes')
     ORDER BY p.checked_at NULLS FIRST LIMIT 20`);
  for (const p of rows) {
    try {
      await pool.query('UPDATE video_projects SET checked_at = now() WHERE id = $1', [p.id]);
      const url = `/society/${p.customer_id}/videos?p=${p.id}`;
      let now: Snapshot;
      try { now = await takeSnapshot(p.debate_id); }
      catch (e) {
        if (!(e instanceof NotEligible)) throw e;
        if (p.published_version && await unpublish(p.id, p.customer_id, null, `Unpublished automatically: ${e.message}`)) {
          notifyNew({ societyId: p.customer_id, kind: 'debates', authorId: null, url, private: true, to: await adminsOf(p.customer_id), heading: 'A video in {society} was unpublished' });
        }
        continue;
      }
      const { rows: [v] } = await pool.query(
        `SELECT v.manifest, s.data FROM video_versions v JOIN video_snapshots s ON s.id = v.snapshot_id
         WHERE v.project_id = $1 ${p.published_version ? 'AND v.id = $2' : ''} ORDER BY v.number DESC LIMIT 1`,
        p.published_version ? [p.id, p.published_version] : [p.id]);
      if (!v) continue;
      const changed = materialHash(now) !== materialHash(v.data as Snapshot);
      if (changed !== !!p.out_of_date_at) {
        await pool.query(`UPDATE video_projects SET out_of_date_at = ${changed ? 'now()' : 'NULL'} WHERE id = $1`, [p.id]);
        if (changed) await log(pool, p.id, 'Debate changed', { detail: 'The debate has changed since this video’s snapshot' });
      }
      // Featured statements, now
      const m = v.manifest as Manifest;
      const refs = [...new Set(m.scenes.filter(s => !s.hidden).flatMap(s => sceneRefs(s.onScreen)).filter(r => r !== 'R'))];
      const old = (p.alerts ?? []) as { ref: string; what: string }[];
      const fresh: { ref: string; what: string; at: string }[] = [];
      for (const ref of refs) {
        const st = now.statements.find(s => s.ref === ref);
        const what = !st ? 'deleted' : st.hidden ? 'hidden' : st.retracted ? 'retracted' : st.flagged ? 'flagged' : null;
        if (what && !old.some(a => a.ref === ref && a.what === what)) fresh.push({ ref, what, at: new Date().toISOString() });
      }
      if (!fresh.length) continue;
      await pool.query(`UPDATE video_projects SET alerts = alerts || $2::jsonb, updated_at = now() WHERE id = $1`, [p.id, JSON.stringify(fresh)]);
      const detail = fresh.map(a => `${a.ref} ${WHAT[a.what]}`).join('; ');
      await log(pool, p.id, 'Featured statement changed', { detail });
      // Safety first: removed or hidden by moderation → unpublish; retracted or flagged → alert only
      const unpub = p.published_version && fresh.some(a => a.what === 'deleted' || a.what === 'hidden')
        && await unpublish(p.id, p.customer_id, null, `Unpublished automatically for safety: ${detail}`);
      notifyNew({ societyId: p.customer_id, kind: 'debates', authorId: null, url, private: true, to: await adminsOf(p.customer_id),
        heading: unpub ? 'A video in {society} was unpublished: a statement it features was removed' : 'A statement featured in a video in {society} has changed' });
    } catch (e) { say('lifecycle', p.id, (e as Error).message); }
  }
}

async function tidy() {
  const societies = await readdir(VIDEO_DIR).catch(() => [] as string[]);
  for (const sid of societies) {
    const projects = await readdir(path.join(VIDEO_DIR, sid)).catch(() => [] as string[]);
    if (!projects.length) continue;
    const { rows } = await pool.query('SELECT id::text FROM video_projects WHERE id::text = ANY($1)', [projects]);
    const live = new Set(rows.map(r => r.id));
    for (const pid of projects) if (!live.has(pid)) { await rm(path.join(VIDEO_DIR, sid, pid), { recursive: true, force: true }); say(`tidied ${sid}/${pid}`); }
  }
}

function every(ms: number, f: () => Promise<void>, name: string) {
  const go = async () => { if (stopping) return; try { await f(); } catch (e) { say(name, (e as Error).message); } setTimeout(go, ms); };
  setTimeout(go, 5000);
}

async function shutdown(sig: string) {
  if (stopping) return;
  stopping = true;
  say(`${sig}: stopping`);
  if (current?.child?.pid) { try { process.kill(-current.child.pid, 'SIGTERM'); } catch {} }
  // The render loop puts its job back in the queue; give it a moment (pm2 waits 15 s)
  for (let i = 0; i < 24 && current; i++) await sleep(500);
  await sleep(500);
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

say(`video worker ${WORKER}: engine ${ENGINE}, app ${APP_BASE}, site ${SITE}, files ${VIDEO_DIR}`);
every(60_000, recoverStale, 'recover');
every(10 * 60_000, lifecycle, 'lifecycle');
every(60 * 60_000, tidy, 'tidy');
void loop('script', runScript);
void loop('render', runRender);
