import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { moderatedSociety } from '@/lib/societies';
import { sendContactVerification } from '@/lib/adminObligations';

type Params = { params: Promise<{ id: string }> };

// POST — send (again) the link to confirm the Society's contact email (at most every 10 minutes).
export async function POST(req: NextRequest, { params }: Params) {
  const ctx = await moderatedSociety(req, params);
  if (!ctx) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows: [c] } = await pool.query(
    `SELECT contact_email, contact_email_verified_at, contact_verify_sent_at > now() - interval '10 minutes' AS recent FROM customers WHERE id = $1`, [ctx.id]);
  if (!c?.contact_email) return NextResponse.json({ error: 'Add a contact email first' }, { status: 400 });
  if (c.contact_email_verified_at) return NextResponse.json({ error: 'It’s already confirmed' }, { status: 409 });
  if (c.recent) return NextResponse.json({ error: 'A link was sent a few minutes ago: check that inbox (and its spam folder)' }, { status: 429 });
  await sendContactVerification(ctx.id);
  return NextResponse.json({ ok: true });
}
