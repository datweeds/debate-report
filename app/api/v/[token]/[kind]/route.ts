import { NextRequest, NextResponse } from 'next/server';
import { isKind, sendAsset } from '@/lib/video/files';
import { publishedVideo } from '@/lib/video/published';
import { getSessionFromRequest } from '@/lib/auth';

type Params = { params: Promise<{ token: string; kind: string }> };

// GET — a published video's file, by its link. Public links: anyone. Members' links: the Society's members.
// Unpublishing (or switching the extension off) stops these at once.
export async function GET(req: NextRequest, { params }: Params) {
  const { token, kind } = await params;
  if (!isKind(kind)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const v = await publishedVideo(token, await getSessionFromRequest(req));
  if (!v || !v.canWatch) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return sendAsset(req, v.versionId, kind, { cache: v.visibility === 'public' ? 'public' : 'private' });
}
