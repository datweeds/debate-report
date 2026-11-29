import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';

// GET — the newsletter list (name, email, when they subscribed or left), for a
// Sys Admin to check it. Fetched only when they ask, never with the rest of the page.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session?.isSysAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { rows } = await pool.query(
    `SELECT name, email, created_at, active, unsubscribed_at FROM blog_subscribers
      ORDER BY active DESC, created_at DESC`);
  return NextResponse.json({ subscribers: rows }, { headers: { 'Cache-Control': 'no-store' } });
}
