import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { restoreSociety, suspendSociety } from '@/lib/suspension';

type Params = { params: Promise<{ id: string }> };

// GET — the Society's suspension history. POST { reason, hidden } — suspend it.
// DELETE { note? } — restore it. Sys Admin only; every action is logged, and the
// Society's contact and Society Admins are emailed.
export async function GET(req: NextRequest, { params }: Params) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const id = Number((await params).id);
  const { rows } = await pool.query(
    `SELECT a.action, a.reason, a.hidden, a.at, u.user_handle AS by FROM society_platform_actions a LEFT JOIN users u ON u.id = a.by_user
     WHERE a.customer_id = $1 ORDER BY a.at DESC LIMIT 50`, [id]);
  return NextResponse.json({ history: rows });
}
export async function POST(req: NextRequest, { params }: Params) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const id = Number((await params).id);
  const { reason, hidden } = await req.json().catch(() => ({}));
  const why = typeof reason === 'string' ? reason.trim().slice(0, 1000) : '';
  if (why.length < 5) return NextResponse.json({ error: 'Give the reason: the Society Admins will see it' }, { status: 400 });
  const { rows: [c] } = await pool.query('SELECT is_default, is_demo FROM customers WHERE id = $1', [id]);
  if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (c.is_default || c.is_demo) return NextResponse.json({ error: 'Choose another default or demo Society first' }, { status: 409 });
  await suspendSociety(id, s.sub, why, hidden === true);
  return NextResponse.json({ ok: true });
}
export async function DELETE(req: NextRequest, { params }: Params) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { note } = await req.json().catch(() => ({}));
  await restoreSociety(Number((await params).id), s.sub, typeof note === 'string' ? note.trim().slice(0, 1000) : '');
  return NextResponse.json({ ok: true });
}
