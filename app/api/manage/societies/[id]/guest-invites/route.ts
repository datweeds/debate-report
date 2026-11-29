import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { moderatedSociety } from '@/lib/societies';
import { composeInvitation, createGuestInvite, GUEST_DAYS } from '@/lib/guestInvites';
import { PRODUCT_URL } from '@/lib/postmark';

type Params = { params: Promise<{ id: string }> };

// GET — this Society's personal invitations: who for, opened or not, views, joined.
export async function GET(req: NextRequest, { params }: Params) {
  const ctx = await moderatedSociety(req, params);
  if (!ctx) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows } = await pool.query(
    `SELECT g.id, g.recipient, g.created_at, g.expires_at, g.revoked_at, g.claimed_at, g.views, g.last_seen_at, g.joined_at,
            u.user_handle AS joined_handle, cu.user_handle AS created_by_handle
     FROM society_guest_invites g LEFT JOIN users u ON u.id = g.joined_user_id LEFT JOIN users cu ON cu.id = g.created_by
     WHERE g.customer_id = $1 ORDER BY g.created_at DESC LIMIT 200`, [ctx.id]);
  return NextResponse.json({ invites: rows }, { headers: { 'Cache-Control': 'no-store' } });
}

// POST { recipient, days? } — a personal invitation for one named person. The
// link is shown once, with the invitation text (the site's template and the
// Society's own message) ready to copy or email.
export async function POST(req: NextRequest, { params }: Params) {
  const ctx = await moderatedSociety(req, params);
  if (!ctx) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { recipient, days } = await req.json().catch(() => ({}));
  const name = typeof recipient === 'string' ? recipient.trim().slice(0, 120) : '';
  if (name.length < 2) return NextResponse.json({ error: 'Who is it for? Their name is enough.' }, { status: 400 });
  const d = Number.isInteger(days) && days >= 1 && days <= 30 ? days : GUEST_DAYS;
  const inv = await createGuestInvite(ctx.id, name, ctx.session.sub, d);
  const { rows: [c] } = await pool.query('SELECT name, invite_message FROM customers WHERE id = $1', [ctx.id]);
  const { rows: [me] } = await pool.query('SELECT user_full_name, user_handle FROM users WHERE id = $1', [ctx.session.sub]);
  const link = `${PRODUCT_URL}${inv.path}`;
  const msg = await composeInvitation('personal', { recipient: name, society: c.name, inviter: me?.user_full_name || `@${me?.user_handle}`,
    message: c.invite_message, link, expires: inv.expiresAt });
  return NextResponse.json({ link, ...msg }, { status: 201 });
}

// PATCH { inviteId } — withdraw a personal invitation (the guest loses access at once).
export async function PATCH(req: NextRequest, { params }: Params) {
  const ctx = await moderatedSociety(req, params);
  if (!ctx) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { inviteId } = await req.json().catch(() => ({}));
  if (typeof inviteId !== 'string' || !/^[0-9a-f-]{36}$/i.test(inviteId)) return NextResponse.json({ error: 'inviteId is required' }, { status: 400 });
  await pool.query(`UPDATE society_guest_invites SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1 AND customer_id = $2`, [inviteId, ctx.id]);
  return NextResponse.json({ ok: true });
}
