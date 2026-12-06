import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';

// GET ?q=&deleted=1 — Sys Admins: every user's public username, when they signed up, their role,
// and each Society they belong to (when and how they joined). Newest first. No names or emails.
const LIMIT = 500;

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session?.isSysAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().replace(/^@/, '').slice(0, 60);
  const withDeleted = req.nextUrl.searchParams.get('deleted') === '1';
  const where = [
    withDeleted ? 'TRUE' : `u.user_status IS DISTINCT FROM 'closed'`,
    q ? `u.user_handle ILIKE '%' || $1 || '%'` : 'TRUE',
  ].join(' AND ');
  const params = q ? [q] : [];
  const [{ rows: users }, { rows: [count] }] = await Promise.all([
    pool.query(
      `SELECT u.id, u.user_handle AS handle, u.created_at, u.user_tier AS tier, u.is_sys_admin,
              u.user_status = 'closed' AS deleted, u.age_band = '16-17' AS under18,
              COALESCE((
                SELECT json_agg(json_build_object(
                         'id', c.id, 'name', c.name, 'joined_at', m.joined_at, 'joined_via', m.joined_via,
                         'invite_label', (SELECT i.label FROM society_invites i WHERE i.id = m.invite_id),
                         'admin', EXISTS (SELECT 1 FROM customer_roles r WHERE r.tenant_id = c.id AND r.user_id = m.user_id AND r.role = 'customer_admin'),
                         'owner', c.owner_id::text = m.user_id, 'closed', c.status = 'closed')
                       ORDER BY m.joined_at)
                FROM customer_members m JOIN customers c ON c.id = m.customer_id
                WHERE m.user_id = u.id::text), '[]') AS societies
       FROM users u WHERE ${where}
       ORDER BY u.created_at DESC LIMIT ${LIMIT}`, params),
    pool.query(`SELECT COUNT(*)::int AS n FROM users u WHERE ${where}`, params),
  ]);
  return NextResponse.json({ users, total: count.n, limit: LIMIT });
}
