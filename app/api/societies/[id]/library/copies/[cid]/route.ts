import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { sealText } from '@/lib/societyCrypto';
import { guard } from '@/lib/library/http';
import { copyOf } from '@/lib/library/server';

type Params = { params: Promise<{ id: string; cid: string }> };

// PATCH { owner?, loanable?, shelf?, note?, location?, status? } — librarians.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const { id, cid } = await params;
  const g = await guard(req, id, 'librarian');
  if ('res' in g) return g.res;
  const sid = g.a.societyId;
  const c = await copyOf(sid, cid);
  if (!c) return NextResponse.json({ error: 'That copy wasn’t found' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const sets: string[] = []; const vals: unknown[] = [];
  const set = (col: string, v: unknown) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
  const s = (v: unknown, max: number) => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
  if (b.owner !== undefined) set('owner', await sealText(sid, s(b.owner, 120)));
  if (b.shelf !== undefined) set('shelf', await sealText(sid, s(b.shelf, 80)));
  if (b.note !== undefined) set('note', await sealText(sid, s(b.note, 500)));
  if (b.location !== undefined) set('location', await sealText(sid, s(b.location, 120)?.replace(/\s+/g, ' ') ?? null));
  if (b.loanable !== undefined) set('loanable', b.loanable === true);
  if (b.status !== undefined) {
    if (!['available', 'missing', 'withdrawn'].includes(b.status)) return NextResponse.json({ error: 'That status isn’t known' }, { status: 400 });
    if (b.status !== 'available' && c.loan_id) return NextResponse.json({ error: 'This copy is on loan: take it back first' }, { status: 409 });
    set('status', b.status);
  }
  if (sets.length) { vals.push(c.id); await pool.query(`UPDATE library_copies SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals); }
  return NextResponse.json({ ok: true });
}

// DELETE — librarians. Not while it's on loan; its past loans are kept (for statistics).
async function handleDELETE(req: NextRequest, { params }: Params) {
  const { id, cid } = await params;
  const g = await guard(req, id, 'librarian');
  if ('res' in g) return g.res;
  const c = await copyOf(g.a.societyId, cid);
  if (!c) return NextResponse.json({ error: 'That copy wasn’t found' }, { status: 404 });
  if (c.loan_id) return NextResponse.json({ error: 'This copy is on loan: take it back first' }, { status: 409 });
  await pool.query('DELETE FROM library_copies WHERE id = $1', [c.id]);
  return NextResponse.json({ ok: true });
}

export const PATCH = lockSafe(handlePATCH);
export const DELETE = lockSafe(handleDELETE);
