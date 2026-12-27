import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { sealText } from '@/lib/societyCrypto';
import { guard } from '@/lib/library/http';

type Params = { params: Promise<{ id: string }> };

// POST { location, onlyEmpty? } — librarians: where every copy is kept (or only those with no location yet).
async function handlePOST(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  const sid = g.a.societyId;
  const b = await req.json().catch(() => ({}));
  const location = typeof b.location === 'string' ? b.location.trim().replace(/\s+/g, ' ').slice(0, 120) : '';
  if (!location) return NextResponse.json({ error: 'Write where the books are kept' }, { status: 400 });
  const sealed = await sealText(sid, location);
  const { rowCount } = await pool.query(
    `UPDATE library_copies SET location = $2 WHERE customer_id = $1 ${b.onlyEmpty === true ? 'AND location IS NULL' : ''}`, [sid, sealed]);
  return NextResponse.json({ ok: true, copies: rowCount ?? 0 });
}

export const POST = lockSafe(handlePOST);
