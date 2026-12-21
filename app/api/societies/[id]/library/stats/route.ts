import { NextRequest, NextResponse } from 'next/server';
import { guard } from '@/lib/library/http';
import { libraryStats } from '@/lib/library/server';
import { enrichProgress } from '@/lib/library/transfer';

type Params = { params: Promise<{ id: string }> };

// GET — librarians: the library's figures, for the Analytics page.
export async function GET(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  return NextResponse.json({ ...(await libraryStats(g.a.societyId)), enriching: enrichProgress(g.a.societyId) }, { headers: { 'Cache-Control': 'no-store' } });
}
