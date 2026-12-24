import { NextRequest, NextResponse } from 'next/server';
import { videoAccess, projectRow, versionRow } from '@/lib/video/studio';
import { isKind, sendAsset } from '@/lib/video/files';

type Params = { params: Promise<{ id: string; pid: string; kind: string }> };

// GET ?version=n[&download=1] — a video's file (video, captions, transcript, poster).
// Society Admins: any version. Members: the published version only.
export async function GET(req: NextRequest, { params }: Params) {
  const { id, pid, kind } = await params;
  if (!isKind(kind)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const a = await videoAccess(req, id);
  const p = a ? await projectRow(a.societyId, pid) : null;
  if (!a || !p) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  let versionId: string | null = null;
  if (a.isAdmin) versionId = (await versionRow(pid, Number(req.nextUrl.searchParams.get('version')) || undefined))?.id ?? null;
  else if (a.isMember && p.published_version) versionId = p.published_version;
  if (!versionId) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const download = req.nextUrl.searchParams.get('download') === '1' && a.isAdmin;
  const ext = { video: 'mp4', captions: 'vtt', transcript: 'txt', poster: 'jpg' }[kind];
  return sendAsset(req, versionId, kind, download ? { download: `${p.title.slice(0, 60)}.${ext}` } : {});
}
