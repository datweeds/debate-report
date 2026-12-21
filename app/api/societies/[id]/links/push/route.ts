import { NextRequest, NextResponse } from 'next/server';
import { societyContentAccess } from '@/lib/societies';
import { pushTargets, setPushes } from '@/lib/societyLinks';
import { lockSafe } from '@/lib/lockSafe';

type Params = { params: Promise<{ id: string }> };

// Society Admins push an event, folder or document to the Societies this one sends to.
// GET ?kind=&id= — where it could go and where it already goes;
// POST { kind, id, linkIds } — push it to those, and stop pushing it to the others.
export async function GET(req: NextRequest, { params }: Params) {
  const a = await societyContentAccess(req, (await params).id);
  if (!a?.canModerate) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const sp = req.nextUrl.searchParams;
  const r = await pushTargets(a.societyId, sp.get('kind'), sp.get('id'));
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}

async function handlePOST(req: NextRequest, { params }: Params) {
  const a = await societyContentAccess(req, (await params).id);
  if (!a?.canModerate || !a.session) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const r = await setPushes(a.societyId, a.session.sub, body.kind, body.id, body.linkIds);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}

export const POST = lockSafe(handlePOST);
