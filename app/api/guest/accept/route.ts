import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { addMember } from '@/lib/societies';
import { lookupGuestInvite } from '@/lib/guestInvites';
import { areaJoinProblem } from '@/lib/ageCheck';

// POST { token } — someone already signed in accepts a personal invitation: they join.
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Log in first' }, { status: 401 });
  const { token } = await req.json().catch(() => ({}));
  const inv = typeof token === 'string' ? await lookupGuestInvite(token) : null;
  if (!inv || inv.revoked_at || inv.joined_at || new Date(inv.expires_at) < new Date() || inv.status === 'closed') {
    return NextResponse.json({ error: 'This invitation is no longer valid' }, { status: 404 });
  }
  const problem = await areaJoinProblem(session.sub, inv.customer_id);
  if (problem) return NextResponse.json(problem === 'CHECK' ? { error: 'This is a local Society: please confirm your age first.', ageCheck: true } : { error: problem }, { status: 403 });
  await addMember(inv.customer_id, session.sub, 'guest_invite');
  await pool.query('UPDATE society_guest_invites SET joined_user_id = $2, joined_at = now(), claimed_at = COALESCE(claimed_at, now()) WHERE id = $1', [inv.id, session.sub]);
  return NextResponse.json({ href: `/society/${inv.slug || inv.customer_id}/about` });
}
