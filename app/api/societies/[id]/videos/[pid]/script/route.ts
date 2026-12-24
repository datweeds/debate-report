import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import pool from '@/lib/db';
import { AiUnavailable } from '@/lib/ai/gateway';
import { wordCount, type Manifest } from '@/lib/video/manifest';
import type { Snapshot } from '@/lib/video/snapshot';
import { applyEdits, EditError } from '@/lib/video/edit';
import { rewriteScene, refocus, FocusError } from '@/lib/video/script';
import { videoAccess, latestForEdit, saveVersion, versionRow, log, planExemptFor } from '@/lib/video/studio';

type Params = { params: Promise<{ id: string; pid: string }> };
export const maxDuration = 60;

// POST — change the script. Always makes a new version; the one it's based on (base) must still be the latest.
//   { base, manifest }            save the editor's changes
//   { base, rewrite: sceneId }    ask the AI to write one scene again (the others are untouched)
//   { base, restore: n }          make an older version the latest again
//   { base, focus: [refs] }       focus on other claims (new scenes are written by AI, or from the debate's own words)
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const a = await videoAccess(req, id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.isAdmin) return NextResponse.json({ error: 'Only Society Admins can edit scripts' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const got = await latestForEdit(a.societyId, pid, b.base);
  if ('error' in got) return NextResponse.json({ error: got.error }, { status: got.status });
  const { p, v } = got;
  const snap = v.snapshot as Snapshot;
  let manifest: Manifest, reason: string, detail: string, ai: unknown = null;

  try {
    if (typeof b.rewrite === 'string') {
      const base = v.manifest as Manifest;
      const scene = base.scenes.find(s => s.id === b.rewrite);
      if (!scene) return NextResponse.json({ error: 'That scene isn’t in the script' }, { status: 400 });
      const words = scene.lines.reduce((n, l) => n + wordCount(l.text), 0) || 60;
      const r = await rewriteScene(snap, scene, words, { planExempt: await planExemptFor(a.userId, a.societyId) });
      manifest = { ...base, scenes: base.scenes.map(s => s.id === scene.id ? { ...s, lines: r.lines } : s) };
      manifest = applyEdits(base, manifest, snap).manifest;
      reason = `Scene ${scene.id} rewritten by AI`; detail = reason; ai = r.ai;
    } else if (Array.isArray(b.focus)) {
      const r = await refocus(snap, v.manifest as Manifest, b.focus, { useAi: true, planExempt: await planExemptFor(a.userId, a.societyId) });
      manifest = r.manifest; reason = 'Focus changed'; detail = [r.detail, ...r.notes].join('. ').slice(0, 500); ai = r.ai.used ? r.ai : null;
    } else if (b.restore !== undefined) {
      const old = await versionRow(pid, Number(b.restore));
      if (!old || old.snapshot_id !== v.snapshot_id) return NextResponse.json({ error: 'Only versions from the same snapshot can be restored' }, { status: 400 });
      manifest = old.manifest as Manifest;
      reason = `Restored version ${old.number}`; detail = reason;
    } else {
      const r = applyEdits(v.manifest as Manifest, b.manifest, snap);
      if (!r.changed.length) return NextResponse.json({ error: 'Nothing has changed' }, { status: 400 });
      manifest = r.manifest; reason = 'Edited'; detail = r.changed.join('; ').slice(0, 500);
    }
  } catch (e) {
    if (e instanceof EditError || e instanceof FocusError) return NextResponse.json({ error: e.message }, { status: 400 });
    if (e instanceof AiUnavailable) return NextResponse.json({ error: `AI isn’t available: ${e.message}` }, { status: 409 });
    if (e instanceof Error && /AI didn’t|Only the context/.test(e.message)) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialise saves on one video, so two can't both be "the next version"
    await client.query('SELECT 1 FROM video_projects WHERE id = $1 FOR UPDATE', [pid]);
    const { rows: [{ n }] } = await client.query('SELECT max(number)::int AS n FROM video_versions WHERE project_id = $1', [pid]);
    if (n !== v.number) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Someone saved a new version while you were editing. Reload to see it.' }, { status: 409 }); }
    const nv = await saveVersion(client, { projectId: pid, snapshotId: v.snapshot_id, snap, manifest, reason, by: a.userId, ai });
    // An edit after approval cancels the approval: back to script review (publication isn't touched)
    await log(client, pid, reason === 'Edited' ? 'Script edited' : reason, { by: a.userId, version: nv.number,
      detail: p.status !== 'script_review' ? `${detail}. Back to script review.` : detail });
    await client.query('COMMIT');
    return NextResponse.json({ version: nv.number, hash: nv.hash });
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
}

export const POST = lockSafe(handlePOST);
