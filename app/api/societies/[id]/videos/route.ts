import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { VOICE_IDS, VOICES } from '@/lib/video/manifest';
import { videoAccess, listProjects, videoSettings, debatesFor, videoCost, planExemptFor, createProject, validId, LENGTHS, STATUS_LABEL } from '@/lib/video/studio';

type Params = { params: Promise<{ id: string }> };

// GET — Society Admins: every video, the Society's debates, settings and what a script costs.
//       Members: the published videos they may watch.
export async function GET(req: NextRequest, { params }: Params) {
  const a = await videoAccess(req, (await params).id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.isAdmin) {
    return NextResponse.json({ admin: false, videos: await listProjects(a.societyId, { publishedOnly: true, members: a.isMember }) });
  }
  const [videos, debates, settings, cost] = await Promise.all([
    listProjects(a.societyId), debatesFor(a.societyId), videoSettings(a.societyId),
    planExemptFor(a.userId, a.societyId).then(ex => videoCost(a.societyId, ex)).catch(() => null),
  ]);
  return NextResponse.json({ admin: true, videos, debates, settings, cost, voices: VOICES, lengths: LENGTHS, statusLabels: STATUS_LABEL });
}

// POST { debateId, targetSeconds, voice, visibility, firstSide?, narration? } — start a video: snapshot now, script in the background.
async function handlePOST(req: NextRequest, { params }: Params) {
  const a = await videoAccess(req, (await params).id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.isAdmin) return NextResponse.json({ error: 'Only Society Admins can make videos' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (!validId(b.debateId)) return NextResponse.json({ error: 'Choose a debate' }, { status: 400 });
  const targetSeconds = Number(b.targetSeconds);
  if (!LENGTHS.some(l => l.seconds === targetSeconds)) return NextResponse.json({ error: 'Choose a length' }, { status: 400 });
  if (typeof b.voice !== 'string' || !VOICE_IDS.includes(b.voice)) return NextResponse.json({ error: 'Choose a voice' }, { status: 400 });
  if (b.visibility !== 'public' && b.visibility !== 'members') return NextResponse.json({ error: 'Choose who it’s for' }, { status: 400 });
  const firstSide = b.firstSide === 'for' || b.firstSide === 'against' ? b.firstSide : undefined;
  const narration = b.narration === 'recorded' ? 'recorded' : 'voice';
  const r = await createProject(a, { debateId: b.debateId, targetSeconds, voice: b.voice, visibility: b.visibility, firstSide, narration });
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r, { status: 201 });
}

export const POST = lockSafe(handlePOST);
