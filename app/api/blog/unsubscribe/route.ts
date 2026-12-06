import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';

// The newsletter's "Unsubscribe or delete my details" page, reached from the link in every issue.
// The token in the link identifies the subscriber; nothing else is needed for the newsletter.
// Deleting a new.vote ACCOUNT (and any Societies its owner runs) always needs the person to sign
// in, so a forwarded email can't be used to delete someone's account.

type Sub = { id: string; email: string; active: boolean };

async function subscriber(token: unknown): Promise<Sub | null> {
  if (typeof token !== 'string' || !token || token.length > 200) return null;
  const { rows: [s] } = await pool.query('SELECT id, email, active FROM blog_subscribers WHERE unsubscribe_token = $1', [token]);
  return s ?? null;
}

const hasAccount = async (email: string) =>
  (await pool.query(`SELECT 1 FROM users WHERE lower(email) = lower($1) AND user_status IS DISTINCT FROM 'closed' LIMIT 1`, [email])).rows.length > 0;

// d•••@example.com: enough to recognise, not to read off a shared screen
const mask = (email: string) => {
  const [user, domain] = email.split('@');
  return `${user.slice(0, 1)}•••@${domain ?? ''}`;
};

// GET ?token= — who this link is for, whether they're subscribed, and whether the address has an account
export async function GET(req: NextRequest) {
  const s = await subscriber(req.nextUrl.searchParams.get('token'));
  if (!s) return NextResponse.json({ error: 'This link isn’t valid, or your details have already been deleted' }, { status: 404 });
  return NextResponse.json({ email: mask(s.email), active: s.active, account: await hasAccount(s.email) });
}

// POST { token, action } — 'unsubscribe' (the default), 'resubscribe', or 'forget' (delete my details)
export async function POST(req: NextRequest) {
  const { token, action = 'unsubscribe' } = await req.json().catch(() => ({}));
  const s = await subscriber(token);
  if (!s) return NextResponse.json({ error: 'This link isn’t valid, or your details have already been deleted' }, { status: 404 });
  try {
    if (action === 'unsubscribe' || action === 'resubscribe') {
      const on = action === 'resubscribe';
      await pool.query(
        `UPDATE blog_subscribers SET active = $2, unsubscribed_at = CASE WHEN $2 THEN NULL ELSE COALESCE(unsubscribed_at, now()) END WHERE id = $1`,
        [s.id, on]);
      return NextResponse.json({ ok: true, active: on });
    }
    if (action === 'forget') {
      // An account's details are deleted from the account itself, after signing in (My data)
      if (await hasAccount(s.email)) {
        await pool.query(`UPDATE blog_subscribers SET active = false, unsubscribed_at = COALESCE(unsubscribed_at, now()) WHERE id = $1`, [s.id]);
        return NextResponse.json({ ok: true, account: true });
      }
      // No account: the newsletter subscription and any unanswered debate invitations are all we hold
      await pool.query('DELETE FROM debate_invitations WHERE lower(invitee_email) = lower($1)', [s.email]);
      await pool.query('DELETE FROM blog_subscribers WHERE id = $1', [s.id]);
      return NextResponse.json({ ok: true, deleted: true });
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    console.error('[blog/unsubscribe]', err);
    return NextResponse.json({ error: 'Something went wrong. Please try again, or contact us.' }, { status: 500 });
  }
}
