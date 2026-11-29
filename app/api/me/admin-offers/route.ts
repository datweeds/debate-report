import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { hasAgreed, OBLIGATIONS, recordAgreement } from '@/lib/adminObligations';

// GET — Societies whose Admins have asked you to be a Society Admin (?society=<id> for one).
export async function GET(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s) return NextResponse.json({ offers: [] });
  const only = Number(req.nextUrl.searchParams.get('society')) || null;
  const { rows } = await pool.query(
    `SELECT o.customer_id AS society_id, c.name AS society_name, o.created_at, u.user_handle AS offered_by
     FROM society_admin_offers o JOIN customers c ON c.id = o.customer_id LEFT JOIN users u ON u.id = o.offered_by
     WHERE o.user_id = $1 AND c.status IS DISTINCT FROM 'closed' AND ($2::int IS NULL OR o.customer_id = $2)
     ORDER BY o.created_at`, [s.sub, only]);
  return NextResponse.json({ offers: rows, agreed: await hasAgreed(s.sub), obligations: OBLIGATIONS });
}

// POST { societyId, accept: boolean, agree?: true } — accept (agreeing the obligations, if not
// already agreed) or decline. Accepting makes you a Society Admin.
export async function POST(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const { societyId, accept, agree } = await req.json().catch(() => ({}));
  const id = Number(societyId);
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [o] } = await client.query(
      `DELETE FROM society_admin_offers WHERE customer_id = $1 AND user_id = $2 RETURNING 1`, [id, s.sub]);
    if (!o) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'This offer has been withdrawn' }, { status: 404 }); }
    if (accept === true) {
      const { rows: [ok] } = await client.query(
        `SELECT 1 FROM customer_members m JOIN customers c ON c.id = m.customer_id
         WHERE m.customer_id = $1 AND m.user_id = $2 AND c.status IS DISTINCT FROM 'closed'`, [id, s.sub]);
      if (!ok) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'You’re no longer a member of this Society' }, { status: 400 }); }
      if (!await hasAgreed(s.sub)) {
        if (agree !== true) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Please agree to the Society Admin obligations first', needsAgreement: true }, { status: 400 }); }
        await recordAgreement(s.sub);
      }
      await client.query(
        `INSERT INTO customer_roles (tenant_id, user_id, role) VALUES ($1, $2, 'customer_admin')
         ON CONFLICT (user_id, tenant_id) DO UPDATE SET role = 'customer_admin'`, [id, s.sub]);
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
  return NextResponse.json({ ok: true, admin: accept === true });
}
