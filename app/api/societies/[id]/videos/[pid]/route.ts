import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { featurableClaims, rankedClaims, focusCount } from '@/lib/video/select';
import {
  videoAccess, projectDetail, projectRow, acceptItem, approve, requestChanges, publish, unpublish, reopenUnpublished,
  retry, cancelStep, cancelProject, refreshProject, deleteProject, videoCost, planExemptFor,
} from '@/lib/video/studio';

type Params = { params: Promise<{ id: string; pid: string }> };

// GET ?version=n — Society Admins: one video, for the review screens.
export async function GET(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const a = await videoAccess(req, id);
  if (!a?.isAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const n = Number(req.nextUrl.searchParams.get('version')) || undefined;
  const d = await projectDetail(a.societyId, pid, n);
  if (!d) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  // Claims that could be swapped into each argument scene
  const swaps = d.snapshot ? {
    for: featurableClaims(d.snapshot, 'for').map(s => ({ ref: s.ref, title: s.title })),
    against: featurableClaims(d.snapshot, 'against').map(s => ({ ref: s.ref, title: s.title })),
  } : { for: [], against: [] };
  const cost = await planExemptFor(a.userId, a.societyId).then(ex => videoCost(a.societyId, ex)).catch(() => null);
  // Every claim that could be in focus, most active first, with what its activity is made of
  const activity = d.snapshot ? rankedClaims(d.snapshot).map(r => ({ ref: r.c.ref, side: r.c.side, title: r.c.title, ...r.a })) : [];
  const suggested = focusCount(Number((d.project.settings as { targetSeconds?: number })?.targetSeconds) || 210);
  return NextResponse.json({ ...d, swaps, cost, me: a.userId, activity, suggested });
}

// PATCH { action, … } — the workflow's steps. Every one is a person's action; nothing here is automatic.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const a = await videoAccess(req, id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.isAdmin) return NextResponse.json({ error: 'Only Society Admins can do that' }, { status: 403 });
  if (!await projectRow(a.societyId, pid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const err = (e: string | null, status = 409) => e ? NextResponse.json({ error: e }, { status }) : NextResponse.json({ ok: true });
  switch (b.action) {
    case 'accept':          // { item, reason }: accept an advisory item, with a reason
      return err(await acceptItem(a.societyId, pid, String(b.item ?? ''), String(b.reason ?? ''), a.userId!), 400);
    case 'approve_script':  // { version, hash }
    case 'approve_video': { // { version, hash }: the video file's checksum
      const r = await approve(a, pid, b.action === 'approve_script' ? 'script' : 'final', b.version, b.hash);
      return 'error' in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
    }
    case 'request_changes': // { reason }
      return err(await requestChanges(a, pid, String(b.reason ?? '')));
    case 'publish': {       // { visibility }
      const r = await publish(a, pid, b.visibility);
      return 'error' in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
    }
    case 'unpublish':
      if (!await unpublish(pid, a.societyId, a.userId, String(b.reason ?? '').slice(0, 300) || 'Unpublished by a Society Admin')) return err('It isn’t published');
      return err(null);
    case 'reopen':          // an unpublished video back to "approved", ready to publish again
      await reopenUnpublished(pid, a.societyId);
      return err(null);
    case 'retry':
      return err(await retry(a, pid));
    case 'stop':
      return err(await cancelStep(a, pid));
    case 'cancel':
      return err(await cancelProject(a, pid));
    case 'refresh': {       // a fresh snapshot and a new script
      const r = await refreshProject(a, pid);
      return 'error' in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
    }
    default:
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }
}

async function handleDELETE(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const a = await videoAccess(req, id);
  if (!a?.isAdmin) return NextResponse.json({ error: 'Only Society Admins can do that' }, { status: 403 });
  const e = await deleteProject(a, pid);
  return e ? NextResponse.json({ error: e }, { status: 409 }) : NextResponse.json({ ok: true });
}

export const PATCH = lockSafe(handlePATCH);
export const DELETE = lockSafe(handleDELETE);
