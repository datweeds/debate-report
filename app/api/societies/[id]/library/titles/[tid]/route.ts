import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { UUID_RE } from '@/lib/tasks';
import { guard } from '@/lib/library/http';
import { loadTitles, publicView, readTagIds, readTitle, setTitleTags, titleInput, titleWithIsbn, updateTitle } from '@/lib/library/server';

type Params = { params: Promise<{ id: string; tid: string }> };

// GET — one book: members see availability and their own loan or reservation; librarians also see every copy and who has it.
export async function GET(req: NextRequest, { params }: Params) {
  const { id, tid } = await params;
  const g = await guard(req, id, 'read');
  if ('res' in g) return g.res;
  if (!UUID_RE.test(tid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const [t] = await loadTitles(g.a.societyId, { ids: [tid], viewer: g.a.userId, librarian: g.a.isLibrarian, members: !g.a.readOnly });
  if (!t) return NextResponse.json({ error: 'That book isn’t in the catalogue' }, { status: 404 });
  return NextResponse.json({ title: g.a.isLibrarian ? t : { ...publicView(t), mine: t.mine } }, { headers: { 'Cache-Control': 'no-store' } });
}

// PATCH { any title fields, isbn?, tagIds? } — librarians.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const { id, tid } = await params;
  const g = await guard(req, id, 'librarian');
  if ('res' in g) return g.res;
  const { a } = g;
  const cur = UUID_RE.test(tid) ? await titleInput(a.societyId, tid) : null;
  if (!cur) return NextResponse.json({ error: 'That book isn’t in the catalogue' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const t = readTitle(b, cur);
  if (typeof t === 'string') return NextResponse.json({ error: t }, { status: 400 });
  if (t.isbn13 && t.isbn13 !== cur.isbn13 && await titleWithIsbn(a.societyId, t.isbn13, tid)) {
    return NextResponse.json({ error: 'Another book in the catalogue has this ISBN' }, { status: 409 });
  }
  await updateTitle(a.societyId, tid, t);
  if (b.tagIds !== undefined) {
    const ids = await readTagIds(a.societyId, b.tagIds);
    if (typeof ids === 'string') return NextResponse.json({ error: ids }, { status: 400 });
    await setTitleTags(a.societyId, tid, ids);
  }
  return NextResponse.json({ ok: true });
}

// DELETE — librarians. Not while a copy is on loan. Reservations for it are cancelled.
async function handleDELETE(req: NextRequest, { params }: Params) {
  const { id, tid } = await params;
  const g = await guard(req, id, 'librarian');
  if ('res' in g) return g.res;
  if (!UUID_RE.test(tid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows: [l] } = await pool.query('SELECT count(*)::int AS n FROM library_loans WHERE title_id = $1 AND returned_at IS NULL', [tid]);
  if (l.n) return NextResponse.json({ error: 'A copy of this book is on loan. Take it back before removing the book.' }, { status: 409 });
  const { rowCount } = await pool.query('UPDATE library_titles SET deleted_at = now() WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL', [tid, g.a.societyId]);
  if (!rowCount) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await pool.query(`UPDATE library_holds SET status = 'cancelled', closed_at = now() WHERE title_id = $1 AND status IN ('waiting', 'ready')`, [tid]);
  return NextResponse.json({ ok: true });
}

export const PATCH = lockSafe(handlePATCH);
export const DELETE = lockSafe(handleDELETE);
