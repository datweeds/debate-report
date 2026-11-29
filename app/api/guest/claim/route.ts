import { NextRequest, NextResponse } from 'next/server';
import { claimGuestInvite, GUEST_COOKIE, lookupGuestInvite } from '@/lib/guestInvites';

// POST { token } — open a personal invitation in this browser (no account): the
// first browser to open it keeps it. Sets the guest cookie; returns where to go.
export async function POST(req: NextRequest) {
  const { token } = await req.json().catch(() => ({}));
  const inv = typeof token === 'string' ? await lookupGuestInvite(token) : null;
  if (!inv || inv.revoked_at || inv.joined_at || new Date(inv.expires_at) < new Date() || inv.status === 'closed') {
    return NextResponse.json({ error: 'This invitation is no longer valid' }, { status: 404 });
  }
  const r = await claimGuestInvite(inv.id, req.cookies.get(GUEST_COOKIE)?.value ?? null);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: 409 });
  const res = NextResponse.json({ href: `/society/${inv.slug || inv.customer_id}/about` });
  res.cookies.set({ name: GUEST_COOKIE, value: r.cookie, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: 31 * 24 * 3600, ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}) });
  return res;
}
