import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';

// GET — Societies this person is a Society Admin of that are suspended: when, and why.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ societies: [] });
  const { rows } = await pool.query(
    `SELECT c.id, c.name, c.subdomain AS slug, c.suspended_at, c.suspended_reason AS reason, c.suspended_hidden AS hidden
     FROM customers c JOIN customer_roles r ON r.tenant_id = c.id AND r.user_id = $1 AND r.role = 'customer_admin'
     WHERE c.suspended_at IS NOT NULL ORDER BY c.suspended_at DESC`, [session.sub]);
  return NextResponse.json({ societies: rows }, { headers: { 'Cache-Control': 'no-store' } });
}
