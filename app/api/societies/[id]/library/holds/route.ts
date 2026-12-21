import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { fail, guard } from '@/lib/library/http';
import { holdLists, myLibrary, placeHold } from '@/lib/library/server';

type Params = { params: Promise<{ id: string }> };

// GET — your own loans and reservations; librarians also get every reservation (?all=1).
export async function GET(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'read');
  if ('res' in g) return g.res;
  const { a } = g;
  const mine = a.userId && !a.readOnly ? await myLibrary(a.societyId, a.userId) : { loans: [], holds: [] };
  const all = a.isLibrarian && req.nextUrl.searchParams.get('all') === '1' ? await holdLists(a.societyId) : undefined;
  return NextResponse.json({ ...mine, all }, { headers: { 'Cache-Control': 'no-store' } });
}

// POST { titleId } — members reserve a book.
async function handlePOST(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'member');
  if ('res' in g) return g.res;
  const b = await req.json().catch(() => ({}));
  const r = await placeHold(g.a, b.titleId);
  return r.ok ? NextResponse.json(r, { status: 201 }) : fail(r);
}

export const POST = lockSafe(handlePOST);
