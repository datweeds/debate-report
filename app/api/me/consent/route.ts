import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';

// GET — has this member given the consent to processing political opinions? (lib/consent.ts)
// POST — give it now (members who joined before it was asked at sign-up).
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ needed: false });
  const { rows: [u] } = await pool.query('SELECT sensitive_consent_at FROM users WHERE id = $1', [session.sub]);
  return NextResponse.json({ needed: !!u && !u.sensitive_consent_at }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const { agreed } = await req.json().catch(() => ({}));
  if (agreed !== true) return NextResponse.json({ error: 'Tick the box to agree' }, { status: 400 });
  await pool.query('UPDATE users SET sensitive_consent_at = COALESCE(sensitive_consent_at, now()) WHERE id = $1', [session.sub]);
  return NextResponse.json({ ok: true });
}
