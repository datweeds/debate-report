import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { guard } from '@/lib/library/http';
import { currentLink, newLink, revokeLink } from '@/lib/library/server';
import { PRODUCT_URL } from '@/lib/postmark';

type Params = { params: Promise<{ id: string }> };

// GET — librarians: whether a library link is live (the link itself is shown only when made).
export async function GET(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  return NextResponse.json({ link: await currentLink(g.a.societyId) });
}

// POST { days: 7 | 30 | 365 | null } — librarians make a new link (the old one stops working).
async function handlePOST(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  const b = await req.json().catch(() => ({}));
  const days = b.days === null ? null : [7, 30, 90, 365].includes(b.days) ? b.days : 30;
  const l = await newLink(g.a.societyId, g.a.userId, days);
  return NextResponse.json({ url: `${PRODUCT_URL}/l/${l.token}`, expires_at: l.expires_at }, { status: 201 });
}

// DELETE — librarians switch the link off.
async function handleDELETE(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  await revokeLink(g.a.societyId);
  return NextResponse.json({ ok: true });
}

export const POST = lockSafe(handlePOST);
export const DELETE = lockSafe(handleDELETE);
