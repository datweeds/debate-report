import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { fail, guard } from '@/lib/library/http';
import { holdLists, myLibrary, placeHold } from '@/lib/library/server';
import { readBody, startThread } from '@/lib/messages';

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
  if (!r.ok) return fail(r);
  // A note with the reservation goes to the librarians as a message about it
  const note = readBody(b.note);
  if (note && g.a.userId) {
    await startThread(g.a.societyId, 'library', { memberId: g.a.userId }, 'A note with a reservation', note,
      { role: 'member', authorId: g.a.userId, titleId: b.titleId, holdId: r.id });
  }
  return NextResponse.json(r, { status: 201 });
}

export const POST = lockSafe(handlePOST);
