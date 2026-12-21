import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { fail, guard } from '@/lib/library/http';
import { checkout, loanLists } from '@/lib/library/server';

type Params = { params: Promise<{ id: string }> };

// GET — librarians: books out now (with who has them and how to reach them), and recent returns.
export async function GET(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  return NextResponse.json(await loanLists(g.a.societyId), { headers: { 'Cache-Control': 'no-store' } });
}

// POST { copyId, borrowerId, dueOn?, override? } — librarians lend a copy to a member.
async function handlePOST(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  const r = await checkout(g.a, await req.json().catch(() => ({})));
  return r.ok ? NextResponse.json(r, { status: 201 }) : fail(r);
}

export const POST = lockSafe(handlePOST);
