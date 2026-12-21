import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { UUID_RE } from '@/lib/tasks';
import { guard } from '@/lib/library/http';
import { isSocietyMember } from '@/lib/library/server';

type Params = { params: Promise<{ id: string }> };

// GET — who the librarians are: the Society Admins (always), and the members they've chosen.
export async function GET(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'member');
  if ('res' in g) return g.res;
  const sid = g.a.societyId;
  const [{ rows: chosen }, { rows: admins }] = await Promise.all([
    pool.query(`SELECT u.id::text AS id, u.user_handle AS handle, u.user_full_name AS name FROM library_librarians l JOIN users u ON u.id = l.user_id
                WHERE l.customer_id = $1 ORDER BY u.user_handle`, [sid]),
    pool.query(`SELECT u.id::text AS id, u.user_handle AS handle, u.user_full_name AS name FROM customer_roles r JOIN users u ON u.id::text = r.user_id::text
                WHERE r.tenant_id = $1 AND r.role = 'customer_admin' ORDER BY u.user_handle`, [sid]),
  ]);
  return NextResponse.json({ librarians: chosen, admins });
}

// POST { userId } — Society Admins make a member a librarian.
async function handlePOST(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'admin');
  if ('res' in g) return g.res;
  const b = await req.json().catch(() => ({}));
  if (typeof b.userId !== 'string' || !UUID_RE.test(b.userId) || !(await isSocietyMember(g.a.societyId, b.userId))) {
    return NextResponse.json({ error: 'Choose a member of the Society' }, { status: 400 });
  }
  await pool.query('INSERT INTO library_librarians (customer_id, user_id, added_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [g.a.societyId, b.userId, g.a.userId]);
  return NextResponse.json({ ok: true }, { status: 201 });
}

// DELETE ?userId= — Society Admins.
async function handleDELETE(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'admin');
  if ('res' in g) return g.res;
  const uid = req.nextUrl.searchParams.get('userId') ?? '';
  if (!UUID_RE.test(uid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await pool.query('DELETE FROM library_librarians WHERE customer_id = $1 AND user_id = $2', [g.a.societyId, uid]);
  return NextResponse.json({ ok: true });
}

export const POST = lockSafe(handlePOST);
export const DELETE = lockSafe(handleDELETE);
