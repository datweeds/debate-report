import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { guard } from '@/lib/library/http';
import { enrichMissing } from '@/lib/library/transfer';

type Params = { params: Promise<{ id: string }> };

// POST — librarians: fill in descriptions and covers from Open Library for books with an ISBN that lack them.
async function handlePOST(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  return NextResponse.json({ started: await enrichMissing(g.a.societyId, g.a.userId) });
}

export const POST = lockSafe(handlePOST);
