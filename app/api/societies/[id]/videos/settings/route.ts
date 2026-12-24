import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { videoAccess, videoSettings, readSettings, saveSettings } from '@/lib/video/studio';

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const a = await videoAccess(req, (await params).id);
  if (!a?.isAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ settings: await videoSettings(a.societyId) });
}

// PATCH { voice?, target_seconds?, visibility?, approvers?, pronounce? } — the Society's defaults.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const a = await videoAccess(req, (await params).id);
  if (!a?.isAdmin) return NextResponse.json({ error: 'Only Society Admins can change these settings' }, { status: 403 });
  const s = readSettings(await req.json().catch(() => ({})), await videoSettings(a.societyId));
  if (typeof s === 'string') return NextResponse.json({ error: s }, { status: 400 });
  await saveSettings(a.societyId, s);
  return NextResponse.json({ settings: s });
}

export const PATCH = lockSafe(handlePATCH);
