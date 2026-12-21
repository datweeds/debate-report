import { NextRequest, NextResponse } from 'next/server';
import { moderatedSociety } from '@/lib/societies';
import { decideLink, endLink, linkState, requestLink, suggestSocieties } from '@/lib/societyLinks';
import { lockSafe } from '@/lib/lockSafe';

type Params = { params: Promise<{ id: string }> };

// Linked Societies, for this Society's admins: who it sends to and receives from.
// GET — the state (?q=: Societies to suggest in the invite box); POST { society } — invite a Society to receive what this one pushes;
// PATCH { linkId, accept } — answer an invitation; DELETE ?link= — withdraw, stop sending or stop receiving.
export async function GET(req: NextRequest, { params }: Params) {
  const m = await moderatedSociety(req, params);
  if (!m) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const q = req.nextUrl.searchParams.get('q');
  if (q != null) return NextResponse.json({ suggestions: await suggestSocieties(m.id, m.session.sub, q) });
  return NextResponse.json(await linkState(m.id));
}

async function handlePOST(req: NextRequest, { params }: Params) {
  const m = await moderatedSociety(req, params);
  if (!m) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const r = await requestLink(m.id, m.session.sub, body.society);
  if ('error' in r) return NextResponse.json(r, { status: 400 });
  return NextResponse.json({ ...r, ...await linkState(m.id) });
}

async function handlePATCH(req: NextRequest, { params }: Params) {
  const m = await moderatedSociety(req, params);
  if (!m) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const r = await decideLink(m.id, m.session.sub, body.linkId, body.accept === true);
  if ('error' in r) return NextResponse.json(r, { status: 400 });
  return NextResponse.json(await linkState(m.id));
}

async function handleDELETE(req: NextRequest, { params }: Params) {
  const m = await moderatedSociety(req, params);
  if (!m) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const r = await endLink(m.id, req.nextUrl.searchParams.get('link'));
  if ('error' in r) return NextResponse.json(r, { status: 400 });
  return NextResponse.json({ ...r, ...await linkState(m.id) });
}

export const POST = lockSafe(handlePOST);
export const PATCH = lockSafe(handlePATCH);
export const DELETE = lockSafe(handleDELETE);
