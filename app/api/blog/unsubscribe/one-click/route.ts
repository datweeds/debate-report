import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';

// One-click unsubscribe (RFC 8058), for the "Unsubscribe" button mail apps show next to the sender.
// The mail provider POSTs here with "List-Unsubscribe=One-Click"; the token in the link says who.
// It only unsubscribes from the newsletter: deleting details is on the full page.

const tokenOf = (req: NextRequest) => {
  const t = req.nextUrl.searchParams.get('token');
  return t && t.length <= 200 ? t : null;
};

export async function POST(req: NextRequest) {
  const token = tokenOf(req);
  if (!token) return new NextResponse(null, { status: 400 });
  await pool.query(
    `UPDATE blog_subscribers SET active = false, unsubscribed_at = COALESCE(unsubscribed_at, now()) WHERE unsubscribe_token = $1`,
    [token]).catch(err => console.error('[newsletter] one-click', err));
  return new NextResponse(null, { status: 200 });
}

// Opened in a browser instead: show the full page, where nothing happens until they choose
export async function GET(req: NextRequest) {
  const token = tokenOf(req);
  return NextResponse.redirect(new URL(`/blog/unsubscribe${token ? `?token=${encodeURIComponent(token)}` : ''}`, req.nextUrl.origin));
}
