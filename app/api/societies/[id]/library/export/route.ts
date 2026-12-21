import { NextRequest, NextResponse } from 'next/server';
import { guard } from '@/lib/library/http';
import { exportCsv } from '@/lib/library/transfer';

type Params = { params: Promise<{ id: string }> };

// GET — librarians: the whole catalogue as CSV (opens in Excel; can be imported again). No loans or borrowers.
export async function GET(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  const csv = await exportCsv(g.a.societyId);
  return new NextResponse(csv, { headers: {
    'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Disposition': `attachment; filename="library-${new Date().toISOString().slice(0, 10)}.csv"`,
  } });
}
