import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { sendAccountVerification } from '@/lib/adminObligations';

// POST — send (again) the link to confirm your account email (at most every 10 minutes).
export async function POST(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const { rows: [u] } = await pool.query(
    `SELECT email, email_verified_at, email_verify_sent_at > now() - interval '10 minutes' AS recent FROM users WHERE id = $1`, [s.sub]);
  if (!u?.email) return NextResponse.json({ error: 'Add an email address first' }, { status: 400 });
  if (u.email_verified_at) return NextResponse.json({ error: 'It’s already confirmed' }, { status: 409 });
  if (u.recent) return NextResponse.json({ error: 'A link was sent a few minutes ago: check your inbox (and spam folder)' }, { status: 429 });
  await sendAccountVerification(s.sub);
  return NextResponse.json({ ok: true });
}
