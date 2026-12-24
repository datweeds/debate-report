import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import pool from '@/lib/db';
import type { Manifest } from '@/lib/video/manifest';
import { videoAccess, projectRow, versionRow } from '@/lib/video/studio';
import { takesFor, takeStatus, sceneTextHash, saveTake, deleteTake, keepTake, takeFile, TakeError, TAKE_MAX_BYTES, TAKE_MAX_SECONDS } from '@/lib/video/takes';
import { sendFile } from '@/lib/video/files';

type Params = { params: Promise<{ id: string; pid: string }> };
// An upload can take a while on a slow connection
export const maxDuration = 300;

async function load(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const a = await videoAccess(req, id);
  if (!a?.isAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const p = await projectRow(a.societyId, pid);
  const v = p ? await versionRow(pid) : null;
  if (!p || !v) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return { a, p, v, m: v.manifest as Manifest };
}

// GET — Society Admins: the takes, scene by scene, against the latest version's words.
//   ?scene=<id>   that scene's take itself (for playing back)
export async function GET(req: NextRequest, ctx: Params) {
  const l = await load(req, ctx);
  if (l instanceof NextResponse) return l;
  const takes = await takesFor(pool, l.p.id);
  const scene = req.nextUrl.searchParams.get('scene');
  if (scene) {
    const t = takes.find(x => x.scene_id === scene), f = t && takeFile(t);
    return t && f ? sendFile(req, f.file, f.type, t.checksum) : NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const hashes = Object.fromEntries(l.m.scenes.map(s => [s.id, sceneTextHash(s)]));
  return NextResponse.json({
    takes: takes.map(t => ({ scene: t.scene_id, current: hashes[t.scene_id] === t.text_hash, seconds: t.seconds, bytes: t.bytes, hasVideo: t.has_video,
      width: t.width, height: t.height, by: t.uploaded_by, at: t.created_at, checksum: t.checksum.slice(0, 12) })),
    status: takeStatus(l.m, takes), limits: { bytes: TAKE_MAX_BYTES, seconds: TAKE_MAX_SECONDS },
  });
}

// The takes can change only while the script is being reviewed, and only for a recorded video
function editable(p: { status: string }, m: Manifest, scene: string | null) {
  if (p.status !== 'script_review') return 'Recordings can be changed at script review. Request changes first.';
  if (m.settings.narration !== 'recorded') return 'This video uses the generated voice. Choose your own recording under Voice and narration first.';
  const s = m.scenes.find(x => x.id === scene);
  if (!s) return 'That scene isn’t in the script';
  if (s.hidden) return 'That scene is hidden, so it needs no recording';
  return null;
}

// POST ?scene=<id> — the take itself as the request body (a video or sound file). Replaces any take the scene had.
async function handlePOST(req: NextRequest, ctx: Params) {
  const l = await load(req, ctx);
  if (l instanceof NextResponse) return l;
  const scene = req.nextUrl.searchParams.get('scene');
  const why = editable(l.p, l.m, scene);
  if (why) return NextResponse.json({ error: why }, { status: 409 });
  const len = Number(req.headers.get('content-length') || 0);
  if (len > TAKE_MAX_BYTES) return NextResponse.json({ error: `That file is over ${TAKE_MAX_BYTES >> 20} MB. Record each scene separately, or at a lower quality.` }, { status: 413 });
  if (!req.body) return NextResponse.json({ error: 'Send the recording' }, { status: 400 });
  const s = l.m.scenes.find(x => x.id === scene)!;
  try {
    const t = await saveTake(l.a.societyId, l.p.id, s.id, sceneTextHash(s), req.body, l.a.userId);
    return NextResponse.json({ ok: true, seconds: t.seconds, hasVideo: t.has_video });
  } catch (e) {
    if (e instanceof TakeError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}

// PATCH { scene, action: 'keep' } — keep a take after the scene's words changed
// DELETE ?scene=<id> — remove a take
async function handlePATCH(req: NextRequest, ctx: Params) {
  const l = await load(req, ctx);
  if (l instanceof NextResponse) return l;
  const b = await req.json().catch(() => ({}));
  const scene = typeof b.scene === 'string' ? b.scene : null;
  const why = editable(l.p, l.m, scene);
  if (why) return NextResponse.json({ error: why }, { status: 409 });
  if (b.action !== 'keep') return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  const s = l.m.scenes.find(x => x.id === scene)!;
  return await keepTake(l.p.id, s.id, sceneTextHash(s)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'That scene has no recording' }, { status: 404 });
}

async function handleDELETE(req: NextRequest, ctx: Params) {
  const l = await load(req, ctx);
  if (l instanceof NextResponse) return l;
  const scene = req.nextUrl.searchParams.get('scene');
  if (l.p.status !== 'script_review') return NextResponse.json({ error: 'Recordings can be changed at script review' }, { status: 409 });
  return scene && await deleteTake(l.p.id, scene) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Not found' }, { status: 404 });
}

export const POST = lockSafe(handlePOST);
export const PATCH = lockSafe(handlePATCH);
export const DELETE = lockSafe(handleDELETE);
