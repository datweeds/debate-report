// Video Studio, Phase 2: the Video Workflow (design §4). Server-only.
//
// Who can do what:
//   Society Admins   make videos, edit and approve scripts, approve and publish videos, settings
//   members          watch the Society's published videos
//   anyone           watch a video published with a public link
//
// States (design §4.5): snapshotting → scripting → script_review → rendering → final_review →
// approved → published → unpublished; failed (with a reason and Retry) and cancelled. "Out of
// date" is a marker. The system never approves or publishes by itself: every approval is a
// person, stored with a hash of exactly what they approved, and an edit is a new version.
import crypto from 'crypto';
import path from 'path';
import { rm } from 'fs/promises';
import type { NextRequest } from 'next/server';
import type { PoolClient } from 'pg';
import pool from '@/lib/db';
import { societyContentAccess } from '@/lib/societies';
import type { SessionPayload } from '@/lib/auth';
import { loadSocietyAi, ownSpentThisMonth, platformPrices } from '@/lib/ai/gateway';
import { aiUsedThisMonth, entitlementsFor, poolSocieties } from '@/lib/plans';
import { typical } from '@/lib/argueHistory';
import { UUID_RE } from '@/lib/tasks';
import { validateManifest, VOICE_IDS, type Manifest } from './manifest';
import { takeSnapshot, NotEligible, materialHash, type Snapshot } from './snapshot';
import { checkScript, type ReviewItem } from './checks';
import { cleanPronounce } from './edit';
import { takesFor, takeStatus, renderInputs } from './takes';

import { VIDEO_DIR } from './paths';
export { VIDEO_DIR };
export const TEMPLATE_VERSION = 'hyperframes-1';
export const LENGTHS = [
  { seconds: 120, label: 'About 2 minutes', claims: 1 },
  { seconds: 210, label: 'About 3½ minutes', claims: 2 },
  { seconds: 300, label: 'About 5 minutes', claims: 3 },
  { seconds: 540, label: 'About 9 minutes (in depth)', claims: 4 },
] as const;
const LENGTH_SECONDS: number[] = LENGTHS.map(l => l.seconds);

export type Status = 'snapshotting' | 'scripting' | 'script_review' | 'rendering' | 'final_review' | 'approved' | 'published' | 'unpublished' | 'failed' | 'cancelled';
export const STATUS_LABEL: Record<Status, string> = {
  snapshotting: 'Taking a snapshot', scripting: 'Writing the script', script_review: 'Script review', rendering: 'Making the video',
  final_review: 'Final review', approved: 'Approved', published: 'Published', unpublished: 'Unpublished', failed: 'Failed', cancelled: 'Cancelled',
};

// ── Hashes ───────────────────────────────────────────────────────────────────

// Stable JSON (keys sorted), so a manifest read back from the database hashes the same
const stable = (v: unknown): string => Array.isArray(v) ? `[${v.map(stable).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().filter(k => (v as Record<string, unknown>)[k] !== undefined).map(k => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`
  : JSON.stringify(v);
export const manifestHash = (m: Manifest) => crypto.createHash('sha256').update(stable(m)).digest('hex');

// ── Access ───────────────────────────────────────────────────────────────────

export type VideoAccess = { societyId: number; session: SessionPayload | null; userId: string | null; isMember: boolean; isAdmin: boolean; societyPublic: boolean };

/** Video Studio in a Society that has it switched on (null otherwise, or if the caller can't enter). */
export async function videoAccess(req: NextRequest, rawId: string): Promise<VideoAccess | null> {
  const a = await societyContentAccess(req, rawId);   // null when the extension isn't switched on
  if (!a) return null;
  return {
    societyId: a.societyId, session: a.session, userId: a.session?.sub ?? null, isMember: a.isMember,
    isAdmin: a.canModerate && a.isMember && !!a.session, societyPublic: a.societyPublic,
  };
}

export const validId = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

// ── Settings ─────────────────────────────────────────────────────────────────

export type VideoSettings = { voice: string; target_seconds: number; visibility: 'public' | 'members'; approvers: 1 | 2; pronounce: { word: string; say: string }[] };
export const DEFAULT_SETTINGS: VideoSettings = { voice: 'bf_isabella', target_seconds: 210, visibility: 'members', approvers: 1, pronounce: [] };

export async function videoSettings(sid: number): Promise<VideoSettings> {
  const { rows: [s] } = await pool.query('SELECT voice, target_seconds, visibility, approvers, pronounce FROM video_settings WHERE customer_id = $1', [sid]);
  return s ?? DEFAULT_SETTINGS;
}

export function readSettings(b: Record<string, unknown>, cur: VideoSettings): VideoSettings | string {
  const s = { ...cur };
  if (b.voice !== undefined) { if (typeof b.voice !== 'string' || !VOICE_IDS.includes(b.voice)) return 'That voice isn’t offered'; s.voice = b.voice; }
  if (b.target_seconds !== undefined) { const n = Number(b.target_seconds); if (!LENGTH_SECONDS.includes(n)) return 'That length isn’t offered'; s.target_seconds = n; }
  if (b.visibility !== undefined) { if (b.visibility !== 'public' && b.visibility !== 'members') return 'Choose public or members'; s.visibility = b.visibility; }
  if (b.approvers !== undefined) { const n = Number(b.approvers); if (n !== 1 && n !== 2) return 'One or two approvers'; s.approvers = n; }
  if (b.pronounce !== undefined) s.pronounce = cleanPronounce(b.pronounce);
  return s;
}

export async function saveSettings(sid: number, s: VideoSettings) {
  await pool.query(
    `INSERT INTO video_settings (customer_id, voice, target_seconds, visibility, approvers, pronounce, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, now())
     ON CONFLICT (customer_id) DO UPDATE SET voice = $2, target_seconds = $3, visibility = $4, approvers = $5, pronounce = $6::jsonb, updated_at = now()`,
    [sid, s.voice, s.target_seconds, s.visibility, s.approvers, JSON.stringify(s.pronounce)]);
}

// ── Cost and credit (AI only: voice and rendering run on new.vote's own server) ──

export async function videoCost(societyId: number, planExempt: boolean) {
  const s = await loadSocietyAi(societyId);
  const [script, review] = await Promise.all([typical('video.script', { i: 6_000, o: 2_000 }), typical('video.review', { i: 6_000, o: 900 })]);
  if (s?.mode === 'off') return { mode: 'off' as const, script: 0, review: 0, scene: 0, left: null, limit: null, shared: 1, exempt: planExempt };
  const p = s?.mode === 'own' ? { i: s.standard_in_usd, o: s.standard_out_usd } : platformPrices('standard');
  const usd = (t: { i: number; o: number }) => (t.i * p.i + t.o * p.o) / 1_000_000;
  const priced = { script: usd(script), review: usd(review), scene: usd({ i: script.i * 0.6, o: script.o / 5 }) };
  if (s?.mode === 'own') {
    const limit = s.monthly_budget_usd;
    return { mode: 'own' as const, ...priced, limit, left: limit == null ? null : Math.max(0, limit - await ownSpentThisMonth(s.customer_id)), shared: 1, exempt: planExempt };
  }
  if (!planExempt) {
    const e = await entitlementsFor(societyId);
    if (e.enforced) {
      const [used, ids] = await Promise.all([aiUsedThisMonth(societyId), poolSocieties(e.pool)]);
      return { mode: 'platform' as const, ...priced, limit: e.limits.aiUsdMonth, left: Math.max(0, e.limits.aiUsdMonth - used), shared: ids.length, exempt: false };
    }
  }
  return { mode: 'platform' as const, ...priced, limit: null, left: null, shared: 1, exempt: planExempt };
}

/** A Sys Admin who runs the Society isn't held to the plan's AI allowance (as with the AI Argument Generator). */
export async function planExemptFor(userId: string | null, sid: number) {
  if (!userId) return false;
  const { rows: [r] } = await pool.query(
    `SELECT u.is_sys_admin AND EXISTS (SELECT 1 FROM customer_roles r WHERE r.tenant_id = $2 AND r.user_id = u.id::text AND r.role = 'customer_admin') AS ok
     FROM users u WHERE u.id::text = $1`, [userId, sid]);
  return !!r?.ok;
}

// ── History ──────────────────────────────────────────────────────────────────

export async function log(db: PoolClient | typeof pool, projectId: string, action: string, opts: { by?: string | null; version?: number | null; detail?: string | null } = {}) {
  await db.query('INSERT INTO video_log (project_id, version_number, action, detail, by_user) VALUES ($1, $2, $3, $4, $5)',
    [projectId, opts.version ?? null, action, opts.detail ?? null, opts.by ?? null]);
}

// ── Debates a video can be made of ───────────────────────────────────────────

export async function debatesFor(sid: number) {
  const { rows } = await pool.query(
    `SELECT s.id, s.stat_title AS title, s.stat_status AS status, s.created_at,
            (SELECT count(*)::int FROM statements c WHERE c.resolution_id = s.id AND c.stat_type = 'claim' AND c.retracted_at IS NULL) AS claims,
            c.visibility = 'public' AND COALESCE(s.debate_visibility, 'public') = 'public' AS open_to_all
     FROM statements s JOIN customers c ON c.id = s.customer_id
     WHERE s.customer_id = $1 AND s.stat_type = 'resolution'
     ORDER BY s.created_at DESC LIMIT 200`, [sid]);
  return rows;
}

// ── Making a video ───────────────────────────────────────────────────────────

export type NewVideo = { debateId: string; targetSeconds: number; voice: string; visibility: 'public' | 'members'; firstSide?: 'for' | 'against'; narration?: 'voice' | 'recorded' };

/** Take the snapshot and queue the script. Refuses debates that aren't eligible. */
export async function createProject(a: VideoAccess, v: NewVideo): Promise<{ id: string } | { error: string; status: number }> {
  const { rows: [d] } = await pool.query(`SELECT id, stat_title FROM statements WHERE id = $1 AND customer_id = $2 AND stat_type = 'resolution'`, [v.debateId, a.societyId]);
  if (!d) return { error: 'That debate isn’t in this Society', status: 404 };
  let snap: Snapshot;
  try { snap = await takeSnapshot(v.debateId); }
  catch (e) { if (e instanceof NotEligible) return { error: e.message, status: 409 }; throw e; }
  if (!snap.statements.some(s => s.type === 'claim')) return { error: 'This debate has no arguments yet, so there’s nothing to make a video of.', status: 409 };
  // Alternate which side speaks first, video by video, unless chosen
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM video_projects WHERE customer_id = $1', [a.societyId]);
  const firstSide = v.firstSide ?? (n % 2 ? 'against' : 'for');
  const settings = { voice: v.voice, targetSeconds: v.targetSeconds, visibility: v.visibility, firstSide, ...(v.narration === 'recorded' ? { narration: 'recorded' } : {}) };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [p] } = await client.query(
      `INSERT INTO video_projects (customer_id, debate_id, title, status, settings, created_by) VALUES ($1, $2, $3, 'scripting', $4::jsonb, $5) RETURNING id`,
      [a.societyId, v.debateId, snap.resolution.title.slice(0, 200), JSON.stringify(settings), a.userId]);
    await client.query('INSERT INTO video_snapshots (id, project_id, data, hash, captured_at) VALUES ($1, $2, $3::jsonb, $4, $5)',
      [snap.id, p.id, JSON.stringify(snap), snap.hash, snap.capturedAt]);
    await client.query(`INSERT INTO video_jobs (project_id, kind, idempotency_key) VALUES ($1, 'script', $2)`, [p.id, `script:${snap.id}`]);
    await log(client, p.id, 'Video started', { by: a.userId, detail: `Snapshot of the debate taken; the script is being written` });
    await client.query('COMMIT');
    return { id: p.id };
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
}

/** A fresh snapshot of the debate and a new script (for an out-of-date video, or to start again). */
export async function refreshProject(a: VideoAccess, pid: string): Promise<{ ok: true } | { error: string; status: number }> {
  const p = await projectRow(a.societyId, pid);
  if (!p) return { error: 'Not found', status: 404 };
  if (['snapshotting', 'scripting', 'rendering'].includes(p.status)) return { error: 'Wait for the current step to finish, or cancel it', status: 409 };
  let snap: Snapshot;
  try { snap = await takeSnapshot(p.debate_id); }
  catch (e) { if (e instanceof NotEligible) return { error: e.message, status: 409 }; throw e; }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO video_snapshots (id, project_id, data, hash, captured_at) VALUES ($1, $2, $3::jsonb, $4, $5)',
      [snap.id, pid, JSON.stringify(snap), snap.hash, snap.capturedAt]);
    await client.query(`INSERT INTO video_jobs (project_id, kind, idempotency_key) VALUES ($1, 'script', $2)`, [pid, `script:${snap.id}`]);
    // Publication isn't touched: the published version stays up until another is published
    await client.query(`UPDATE video_projects SET status = 'scripting', failure = NULL, failed_stage = NULL, updated_at = now() WHERE id = $1`, [pid]);
    await log(client, pid, 'New snapshot', { by: a.userId, detail: 'A new script is being written from the debate as it stands now' });
    await client.query('COMMIT');
    return { ok: true };
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
}

// ── Reading ──────────────────────────────────────────────────────────────────

export async function projectRow(sid: number, pid: string) {
  if (!validId(pid)) return null;
  const { rows: [p] } = await pool.query('SELECT * FROM video_projects WHERE id = $1 AND customer_id = $2', [pid, sid]);
  return p ?? null;
}

export async function listProjects(sid: number, opts: { publishedOnly?: boolean; members?: boolean } = {}) {
  const { rows } = await pool.query(
    `SELECT p.id, p.title, p.debate_id, p.status, p.settings, p.failure, p.visibility, p.share_token, p.published_at,
            p.published_version IS NOT NULL AS live, p.out_of_date_at, jsonb_array_length(p.alerts) AS alerts, p.created_at, p.updated_at,
            v.number AS version, a.seconds, pv.number AS published_number, pa.seconds AS published_seconds,
            (SELECT progress FROM video_jobs j WHERE j.project_id = p.id AND j.status IN ('queued', 'running') ORDER BY j.created_at DESC LIMIT 1) AS progress
     FROM video_projects p
     LEFT JOIN LATERAL (SELECT id, number FROM video_versions WHERE project_id = p.id ORDER BY number DESC LIMIT 1) v ON true
     LEFT JOIN video_assets a ON a.version_id = v.id AND a.kind = 'video'
     LEFT JOIN video_versions pv ON pv.id = p.published_version
     LEFT JOIN video_assets pa ON pa.version_id = pv.id AND pa.kind = 'video'
     WHERE p.customer_id = $1 ${opts.publishedOnly ? `AND p.published_version IS NOT NULL ${opts.members ? '' : "AND p.visibility = 'public'"}` : ''}
     ORDER BY p.updated_at DESC LIMIT 200`, [sid]);
  return rows;
}

export async function versionRow(pid: string, number?: number) {
  const { rows: [v] } = await pool.query(
    `SELECT v.*, s.data AS snapshot FROM video_versions v JOIN video_snapshots s ON s.id = v.snapshot_id
     WHERE v.project_id = $1 ${number ? 'AND v.number = $2' : ''} ORDER BY v.number DESC LIMIT 1`, number ? [pid, number] : [pid]);
  return v ?? null;
}

/** Everything the review screens need about one video. */
export async function projectDetail(sid: number, pid: string, number?: number) {
  const p = await projectRow(sid, pid);
  if (!p) return null;
  const v = await versionRow(pid, number);
  const [latest, versions, items, approvals, assets, jobs, history, settings] = await Promise.all([
    pool.query('SELECT max(number)::int AS n FROM video_versions WHERE project_id = $1', [pid]).then(r => r.rows[0]?.n ?? 0),
    pool.query(`SELECT v.number, v.reason, v.created_at, u.user_handle AS by FROM video_versions v LEFT JOIN users u ON u.id = v.created_by WHERE v.project_id = $1 ORDER BY v.number DESC`, [pid]).then(r => r.rows),
    v ? pool.query(`SELECT i.id, i.origin, i.severity, i.code, i.scene, i.line, i.source, i.reason, i.fix, i.accepted_reason, i.accepted_at, u.user_handle AS accepted_by
                    FROM video_review_items i LEFT JOIN users u ON u.id = i.accepted_by WHERE i.version_id = $1
                    ORDER BY (i.severity = 'blocking') DESC, i.origin, i.scene NULLS FIRST`, [v.id]).then(r => r.rows) : [],
    v ? pool.query(`SELECT a.stage, a.content_hash, a.created_at, a.revoked_at, u.user_handle AS by, a.approved_by::text AS by_id
                    FROM video_approvals a LEFT JOIN users u ON u.id = a.approved_by WHERE a.version_id = $1 ORDER BY a.created_at`, [v.id]).then(r => r.rows) : [],
    v ? pool.query('SELECT kind, checksum, bytes, seconds, created_at FROM video_assets WHERE version_id = $1', [v.id]).then(r => r.rows) : [],
    pool.query(`SELECT id, kind, status, attempts, progress, error, cost, created_at, started_at, finished_at, cancel_requested,
                       (SELECT number FROM video_versions WHERE id = j.version_id) AS version
                FROM video_jobs j WHERE project_id = $1 ORDER BY created_at DESC LIMIT 10`, [pid]).then(r => r.rows),
    pool.query(`SELECT l.action, l.detail, l.version_number, l.at, u.user_handle AS by FROM video_log l LEFT JOIN users u ON u.id = l.by_user
                WHERE l.project_id = $1 ORDER BY l.at DESC LIMIT 100`, [pid]).then(r => r.rows),
    videoSettings(sid),
  ]);
  const { rows: [snapRow] } = await pool.query('SELECT data FROM video_snapshots WHERE project_id = $1 ORDER BY captured_at DESC LIMIT 1', [pid]);
  const report = v ? await readReport(sid, pid, v.number) : null;
  return {
    project: p, version: v ? { id: v.id, number: v.number, manifest: v.manifest, hash: v.manifest_hash, reason: v.reason, notes: v.notes, ai: v.ai, created_at: v.created_at } : null,
    snapshot: (v?.snapshot ?? snapRow?.data ?? null) as Snapshot | null,
    latest, versions, items, approvals, assets, jobs, history, approversNeeded: settings.approvers, report,
  };
}

async function readReport(sid: number, pid: string, number: number) {
  try {
    const { readFile } = await import('fs/promises');
    return JSON.parse(await readFile(path.join(VIDEO_DIR, String(sid), pid, `v${number}`, 'render-report.json'), 'utf8'));
  } catch { return null; }
}

// ── Versions ─────────────────────────────────────────────────────────────────

/** Save a new version (never change one) and run the exact checks on it. */
export async function saveVersion(db: PoolClient, o: {
  projectId: string; snapshotId: string; snap: Snapshot; manifest: Manifest; reason: string; by: string | null;
  notes?: string[]; ai?: unknown; extraItems?: ReviewItem[];
}) {
  const m = validateManifest(o.manifest);
  const hash = manifestHash(m);
  const { rows: [{ n }] } = await db.query('SELECT COALESCE(max(number), 0) + 1 AS n FROM video_versions WHERE project_id = $1', [o.projectId]);
  const { rows: [v] } = await db.query(
    `INSERT INTO video_versions (project_id, number, snapshot_id, manifest, manifest_hash, template_version, reason, notes, ai, created_by)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8::jsonb, $9::jsonb, $10) RETURNING id, number`,
    [o.projectId, n, o.snapshotId, JSON.stringify(m), hash, TEMPLATE_VERSION, o.reason, JSON.stringify(o.notes ?? []), o.ai ? JSON.stringify(o.ai) : null, o.by]);
  const items = [...checkScript(m, o.snap), ...(o.extraItems ?? [])];
  for (const i of items) {
    await db.query(
      `INSERT INTO video_review_items (version_id, origin, severity, code, scene, line, source, reason, fix) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [v.id, o.extraItems?.includes(i) ? 'ai' : 'check', i.severity, i.code, i.scene || null, i.line ?? null, i.source ?? null, i.reason, i.fix ?? null]);
  }
  // Advisory items already accepted on the version before, for the same reason in the same place, stay accepted
  await db.query(
    `UPDATE video_review_items n SET accepted_reason = o.accepted_reason, accepted_by = o.accepted_by, accepted_at = o.accepted_at
     FROM video_review_items o JOIN video_versions ov ON ov.id = o.version_id
     WHERE n.version_id = $1 AND ov.project_id = $2 AND ov.number = $3 - 1 AND n.severity = 'advisory' AND o.accepted_at IS NOT NULL
       AND o.code = n.code AND o.reason = n.reason AND o.scene IS NOT DISTINCT FROM n.scene`, [v.id, o.projectId, v.number]);
  await db.query(`UPDATE video_projects SET status = 'script_review', failure = NULL, failed_stage = NULL, updated_at = now() WHERE id = $1`, [o.projectId]);
  return { id: v.id as string, number: v.number as number, hash };
}

/** The version an edit is based on must still be the latest, so two people's edits never silently overwrite each other. */
export async function latestForEdit(sid: number, pid: string, baseNumber: unknown) {
  const p = await projectRow(sid, pid);
  if (!p) return { error: 'Not found', status: 404 } as const;
  if (!['script_review', 'final_review', 'approved', 'published', 'unpublished'].includes(p.status)) return { error: 'The script can’t be edited at this step', status: 409 } as const;
  const v = await versionRow(pid);
  if (!v) return { error: 'There’s no script yet', status: 409 } as const;
  if (Number(baseNumber) !== v.number) return { error: `Someone saved version ${v.number} while you were editing. Reload to see it, then make your change again.`, status: 409 } as const;
  return { p, v } as const;
}

// ── Review items and approvals ───────────────────────────────────────────────

export async function acceptItem(sid: number, pid: string, itemId: string, reason: string, by: string) {
  if (!validId(itemId)) return 'Not found';
  const r = reason.replace(/\s+/g, ' ').trim().slice(0, 300);
  if (r.length < 3) return 'Give a short reason for accepting it';
  const { rowCount } = await pool.query(
    `UPDATE video_review_items i SET accepted_reason = $4, accepted_by = $5, accepted_at = now()
     FROM video_versions v JOIN video_projects p ON p.id = v.project_id
     WHERE i.id = $3 AND i.version_id = v.id AND v.project_id = $2 AND p.customer_id = $1 AND i.severity = 'advisory'
       AND v.number = (SELECT max(number) FROM video_versions WHERE project_id = $2)`, [sid, pid, itemId, r, by]);
  return rowCount ? null : 'Only advisory items on the latest version can be accepted; blocking ones must be fixed';
}

/** Why this version's script can't be approved yet (null if it can). */
export async function scriptBlockers(versionId: string): Promise<string | null> {
  const { rows: [c] } = await pool.query(
    `SELECT count(*) FILTER (WHERE severity = 'blocking')::int AS blocking,
            count(*) FILTER (WHERE severity = 'advisory' AND accepted_at IS NULL)::int AS open
     FROM video_review_items WHERE version_id = $1 AND origin <> 'render'`, [versionId]);
  if (c.blocking) return `${c.blocking} blocking item${c.blocking === 1 ? '' : 's'} must be fixed first`;
  if (c.open) return `${c.open} advisory item${c.open === 1 ? '' : 's'} must be accepted (with a reason) or fixed first`;
  return null;
}

/** Approve the script (stage 'script') or the finished video (stage 'final'). */
export async function approve(a: VideoAccess, pid: string, stage: 'script' | 'final', number: unknown, hash: unknown): Promise<{ ok: true; status: Status } | { error: string; status: number }> {
  const p = await projectRow(a.societyId, pid);
  if (!p) return { error: 'Not found', status: 404 };
  const v = await versionRow(pid);
  if (!v || Number(number) !== v.number) return { error: 'A newer version has been saved: review that one', status: 409 };
  const need = (await videoSettings(a.societyId)).approvers;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [locked] } = await client.query('SELECT status FROM video_projects WHERE id = $1 FOR UPDATE', [pid]);
    if (stage === 'script') {
      if (locked.status !== 'script_review') throw new Refusal('The script isn’t waiting for review');
      if (hash !== v.manifest_hash) throw new Refusal('The script has changed since you opened it: reload and review it again');
      const why = await scriptBlockers(v.id);
      if (why) throw new Refusal(why);
      const m = v.manifest as Manifest;
      if (m.settings.narration === 'recorded') {
        const t = takeStatus(m, await takesFor(client, pid));
        if (t.missing.length) throw new Refusal(`Record ${t.missing.length === 1 ? 'one more scene' : `${t.missing.length} more scenes`} first (${t.needed - t.missing.length} of ${t.needed} recorded)`);
        if (t.stale.length) throw new Refusal(`${t.stale.length === 1 ? 'One recording was' : `${t.stale.length} recordings were`} made before the words changed: record ${t.stale.length === 1 ? 'it' : 'them'} again, or keep ${t.stale.length === 1 ? 'it' : 'them'}`);
      }
    } else {
      if (locked.status !== 'final_review') throw new Refusal('The video isn’t waiting for final review');
      const { rows: [file] } = await client.query(`SELECT checksum FROM video_assets WHERE version_id = $1 AND kind = 'video'`, [v.id]);
      if (!file || hash !== file.checksum) throw new Refusal('The video has changed since you opened it: reload and watch it again');
      const { rows: [b] } = await client.query(`SELECT count(*)::int AS n FROM video_review_items WHERE version_id = $1 AND origin = 'render' AND severity = 'blocking'`, [v.id]);
      if (b.n) throw new Refusal('The checks on the finished video found a problem that must be fixed first');
    }
    await client.query(
      `INSERT INTO video_approvals (version_id, stage, approved_by, content_hash) VALUES ($1, $2, $3, $4)
       ON CONFLICT (version_id, stage, approved_by) DO UPDATE SET content_hash = $4, created_at = now(), revoked_at = NULL`, [v.id, stage, a.userId, hash]);
    const { rows: [{ n }] } = await client.query(
      `SELECT count(DISTINCT approved_by)::int AS n FROM video_approvals WHERE version_id = $1 AND stage = $2 AND revoked_at IS NULL AND content_hash = $3`, [v.id, stage, hash]);
    let status: Status = locked.status;
    let made = false;
    if (n >= need) {
      if (stage === 'script') {
        // With recorded narration, the render is made from these exact takes
        const m = v.manifest as Manifest;
        const inputs = m.settings.narration === 'recorded' ? renderInputs(m, await takesFor(client, pid)) : null;
        const key = inputs ? `render:${v.id}:${crypto.createHash('sha256').update(stable(inputs)).digest('hex').slice(0, 24)}` : `render:${v.id}`;
        // The same script (and takes) already made into this version's video: nothing to make again
        const { rows: [last] } = await client.query(
          `SELECT idempotency_key, status FROM video_jobs WHERE version_id = $1 AND kind = 'render' ORDER BY COALESCE(finished_at, created_at) DESC LIMIT 1`, [v.id]);
        const { rows: [file] } = await client.query(`SELECT 1 FROM video_assets WHERE version_id = $1 AND kind = 'video'`, [v.id]);
        if (last?.idempotency_key === key && last.status === 'done' && file) { status = 'final_review'; made = true; }
        else {
          status = 'rendering';
          await client.query(
            `INSERT INTO video_jobs (project_id, version_id, kind, idempotency_key, inputs) VALUES ($1, $2, 'render', $3, $4::jsonb)
             ON CONFLICT (idempotency_key) DO UPDATE SET status = 'queued', cancel_requested = false, error = NULL, progress = '{}', finished_at = NULL, attempts = 0
             WHERE video_jobs.status NOT IN ('queued', 'running')`, [pid, v.id, key, inputs ? JSON.stringify(inputs) : null]);
        }
      } else status = 'approved';
      await client.query('UPDATE video_projects SET status = $2, updated_at = now() WHERE id = $1', [pid, status]);
    }
    await log(client, pid, stage === 'script' ? 'Script approved' : 'Video approved', { by: a.userId, version: v.number,
      detail: n >= need ? (stage === 'script' ? (made ? 'Nothing has changed since this video was made, so it’s back for final review' : 'The voice and pictures are being made') : 'Ready to publish') : `Approval ${n} of ${need}` });
    await client.query('COMMIT');
    return { ok: true, status };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e instanceof Refusal) return { error: e.message, status: 409 };
    throw e;
  } finally { client.release(); }
}

class Refusal extends Error {}

/** From final review (or approved): back to script review, cancelling approvals of this version. */
export async function requestChanges(a: VideoAccess, pid: string, reason: string) {
  const r = reason.replace(/\s+/g, ' ').trim().slice(0, 500);
  const v = await versionRow(pid);
  const { rowCount } = await pool.query(
    `UPDATE video_projects SET status = 'script_review', updated_at = now() WHERE id = $1 AND customer_id = $2 AND status IN ('final_review', 'approved')`, [pid, a.societyId]);
  if (!rowCount) return 'Changes can be requested at final review';
  if (v) await pool.query('UPDATE video_approvals SET revoked_at = now() WHERE version_id = $1 AND revoked_at IS NULL', [v.id]);
  await log(pool, pid, 'Changes requested', { by: a.userId, version: v?.number, detail: r || null });
  return null;
}

// ── Publishing ───────────────────────────────────────────────────────────────

export async function publish(a: VideoAccess, pid: string, visibility: unknown): Promise<{ token: string } | { error: string; status: number }> {
  if (visibility !== 'public' && visibility !== 'members') return { error: 'Choose who can watch it', status: 400 };
  const p = await projectRow(a.societyId, pid);
  if (!p) return { error: 'Not found', status: 404 };
  if (p.status !== 'approved') return { error: 'Only an approved video can be published', status: 409 };
  const v = await versionRow(pid);
  const need = (await videoSettings(a.societyId)).approvers;
  const { rows: [ok] } = await pool.query(
    `SELECT count(DISTINCT ap.approved_by)::int AS n FROM video_approvals ap JOIN video_assets f ON f.version_id = ap.version_id AND f.kind = 'video'
     WHERE ap.version_id = $1 AND ap.stage = 'final' AND ap.revoked_at IS NULL AND ap.content_hash = f.checksum`, [v.id]);
  if (ok.n < need) return { error: 'The video needs its final approval first', status: 409 };
  // Open publication only for debates visitors can read
  if (visibility === 'public') {
    try { await takeSnapshot(p.debate_id); }
    catch (e) { if (e instanceof NotEligible) return { error: e.message, status: 409 }; throw e; }
    const { rows: [d] } = await pool.query(
      `SELECT c.visibility = 'public' AND COALESCE(s.debate_visibility, 'public') = 'public' AS open FROM statements s JOIN customers c ON c.id = s.customer_id WHERE s.id = $1`, [p.debate_id]);
    if (!d?.open) return { error: 'Only videos of debates anyone can read may have a public link. Publish it to members instead.', status: 409 };
  }
  const token = p.share_token ?? crypto.randomBytes(12).toString('base64url');
  await pool.query(
    `UPDATE video_projects SET status = 'published', share_token = $2, visibility = $3, published_version = $4, published_at = now(), published_by = $5,
            alerts = '[]', updated_at = now() WHERE id = $1`, [pid, token, visibility, v.id, a.userId]);
  await log(pool, pid, 'Published', { by: a.userId, version: v.number, detail: visibility === 'public' ? 'Anyone with the link can watch it' : 'Society members can watch it' });
  return { token };
}

export async function unpublish(pid: string, sid: number, by: string | null, why: string) {
  const { rows: [p] } = await pool.query(
    `UPDATE video_projects SET published_version = NULL, published_at = NULL,
            status = CASE WHEN status = 'published' THEN 'unpublished' ELSE status END, updated_at = now()
     WHERE id = $1 AND customer_id = $2 AND published_version IS NOT NULL RETURNING id`, [pid, sid]);
  if (p) await log(pool, pid, 'Unpublished', { by, detail: why });
  return !!p;
}

/** Back to approved, so an unpublished video can be published again (its final approval still stands). */
export async function reopenUnpublished(pid: string, sid: number) {
  await pool.query(`UPDATE video_projects SET status = 'approved', updated_at = now() WHERE id = $1 AND customer_id = $2 AND status = 'unpublished'`, [pid, sid]);
}

// ── Jobs: retry and cancel ───────────────────────────────────────────────────

export async function retry(a: VideoAccess, pid: string) {
  const p = await projectRow(a.societyId, pid);
  if (!p || p.status !== 'failed') return 'Only a failed step can be retried';
  const { rows: [j] } = await pool.query(
    `SELECT id, kind FROM video_jobs WHERE project_id = $1 AND status IN ('failed', 'cancelled') ORDER BY created_at DESC LIMIT 1`, [pid]);
  if (!j) return 'There’s nothing to retry';
  await pool.query(`UPDATE video_jobs SET status = 'queued', error = NULL, progress = '{}', cancel_requested = false, finished_at = NULL WHERE id = $1`, [j.id]);
  await pool.query(`UPDATE video_projects SET status = $2, failure = NULL, failed_stage = NULL, updated_at = now() WHERE id = $1`, [pid, j.kind === 'script' ? 'scripting' : 'rendering']);
  await log(pool, pid, 'Retried', { by: a.userId, detail: j.kind === 'script' ? 'Writing the script again' : 'Making the video again' });
  return null;
}

/** Stop the step in progress. A render goes back to script review; a script with no version yet, to cancelled. */
export async function cancelStep(a: VideoAccess, pid: string) {
  const { rows: [j] } = await pool.query(
    `UPDATE video_jobs SET cancel_requested = true, status = CASE WHEN status = 'queued' THEN 'cancelled' ELSE status END,
            finished_at = CASE WHEN status = 'queued' THEN now() ELSE finished_at END
     WHERE id = (SELECT id FROM video_jobs WHERE project_id = $1 AND status IN ('queued', 'running') ORDER BY created_at DESC LIMIT 1)
     RETURNING kind, status`, [pid]);
  if (!j) return 'Nothing is running';
  if (j.status === 'cancelled') await afterCancel(pid, j.kind);   // the worker does this for a running job
  await log(pool, pid, 'Stopped', { by: a.userId, detail: j.kind === 'render' ? 'Making the video was stopped' : 'Writing the script was stopped' });
  return null;
}

export async function afterCancel(pid: string, kind: string) {
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM video_versions WHERE project_id = $1', [pid]);
  await pool.query(`UPDATE video_projects SET status = $2, updated_at = now() WHERE id = $1 AND status IN ('scripting', 'rendering', 'snapshotting')`,
    [pid, kind === 'render' || n ? 'script_review' : 'cancelled']);
  if (kind === 'render') {
    const v = await versionRow(pid);
    if (v) await pool.query(`UPDATE video_approvals SET revoked_at = now() WHERE version_id = $1 AND stage = 'script' AND revoked_at IS NULL`, [v.id]);
  }
}

/** Cancel a video that isn't published (design: any unpublished video may be cancelled). */
export async function cancelProject(a: VideoAccess, pid: string) {
  const p = await projectRow(a.societyId, pid);
  if (!p) return 'Not found';
  if (p.published_version) return 'Unpublish it first';
  await pool.query(`UPDATE video_jobs SET cancel_requested = true, status = CASE WHEN status = 'queued' THEN 'cancelled' ELSE status END WHERE project_id = $1 AND status IN ('queued', 'running')`, [pid]);
  await pool.query(`UPDATE video_projects SET status = 'cancelled', updated_at = now() WHERE id = $1`, [pid]);
  await log(pool, pid, 'Cancelled', { by: a.userId });
  return null;
}

/** Delete a video, its versions and its files. */
export async function deleteProject(a: VideoAccess, pid: string) {
  const p = await projectRow(a.societyId, pid);
  if (!p) return 'Not found';
  if (p.published_version) return 'Unpublish it first';
  const { rows: [running] } = await pool.query(`SELECT 1 FROM video_jobs WHERE project_id = $1 AND status = 'running'`, [pid]);
  if (running) return 'Stop the step in progress first';
  await pool.query('DELETE FROM video_projects WHERE id = $1', [pid]);
  await rm(path.join(VIDEO_DIR, String(a.societyId), pid), { recursive: true, force: true }).catch(() => {});
  return null;
}

// ── Lifecycle (run by the worker) ────────────────────────────────────────────

export const materialOf = (snap: Snapshot) => materialHash(snap);
