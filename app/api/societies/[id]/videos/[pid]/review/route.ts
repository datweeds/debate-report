import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import pool from '@/lib/db';
import { AiUnavailable } from '@/lib/ai/gateway';
import { meaningReview } from '@/lib/video/checks';
import type { Manifest } from '@/lib/video/manifest';
import type { Snapshot } from '@/lib/video/snapshot';
import { videoAccess, projectRow, versionRow, planExemptFor, log } from '@/lib/video/studio';

type Params = { params: Promise<{ id: string; pid: string }> };
export const maxDuration = 60;

// POST { version } — ask the AI to read the latest script against the debate (advice only; it never blocks).
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const a = await videoAccess(req, id);
  if (!a?.isAdmin) return NextResponse.json({ error: 'Only Society Admins can do that' }, { status: 403 });
  const p = await projectRow(a.societyId, pid);
  const v = p ? await versionRow(pid) : null;
  if (!v) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  if (Number(b.version) !== v.number) return NextResponse.json({ error: 'A newer version has been saved: reload' }, { status: 409 });
  try {
    const items = await meaningReview(v.manifest as Manifest, v.snapshot as Snapshot, await planExemptFor(a.userId, a.societyId));
    await pool.query(`DELETE FROM video_review_items WHERE version_id = $1 AND origin = 'ai'`, [v.id]);
    for (const i of items) {
      await pool.query(`INSERT INTO video_review_items (version_id, origin, severity, code, scene, line, source, reason, fix) VALUES ($1, 'ai', 'advisory', $2, $3, $4, $5, $6, $7)`,
        [v.id, i.code, i.scene || null, i.line ?? null, i.source ?? null, i.reason, i.fix ?? null]);
    }
    await log(pool, pid, 'AI meaning review', { by: a.userId, version: v.number, detail: `${items.length} suggestion${items.length === 1 ? '' : 's'}` });
    return NextResponse.json({ items: items.length });
  } catch (e) {
    if (e instanceof AiUnavailable) return NextResponse.json({ error: `AI isn’t available: ${e.message}` }, { status: 409 });
    return NextResponse.json({ error: 'The AI review didn’t work this time: try again' }, { status: 502 });
  }
}

export const POST = lockSafe(handlePOST);
