import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { UUID_RE } from '@/lib/tasks';
import { guard } from '@/lib/library/http';
import { addCopy } from '@/lib/library/server';

type Params = { params: Promise<{ id: string; tid: string }> };

// POST { owner?, loanable?, shelf?, note?, location? } — librarians add a copy of a book.
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, tid } = await params;
  const g = await guard(req, id, 'librarian');
  if ('res' in g) return g.res;
  if (!UUID_RE.test(tid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows } = await pool.query('SELECT 1 FROM library_titles WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL', [tid, g.a.societyId]);
  if (!rows.length) return NextResponse.json({ error: 'That book isn’t in the catalogue' }, { status: 404 });
  const { rows: [n] } = await pool.query('SELECT count(*)::int AS n FROM library_copies WHERE title_id = $1', [tid]);
  if (n.n >= 50) return NextResponse.json({ error: 'That’s the most copies one book can have' }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  const s = (v: unknown, max: number) => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
  const c = await addCopy(g.a.societyId, tid, { owner: s(b.owner, 120), loanable: b.loanable !== false, shelf: s(b.shelf, 80), note: s(b.note, 500), location: s(b.location, 120)?.replace(/\s+/g, ' ') ?? null });
  return NextResponse.json({ copy: c }, { status: 201 });
}

export const POST = lockSafe(handlePOST);
