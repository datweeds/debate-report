import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { getSocietyAccess } from '@/lib/societies';
import { societyContact } from '@/lib/adminObligations';
import { sendContactNotification } from '@/lib/postmark';
import { clientIp } from '@/lib/clientIp';

type Params = { params: Promise<{ id: string }> };

// Light limits, kept in memory: 5 messages an hour from one address, 40 a day to one Society
const byIp = new Map<string, number[]>();
const bySociety = new Map<number, number[]>();
function allowed(map: Map<string | number, number[]>, key: string | number, max: number, windowMs: number) {
  const now = Date.now();
  const list = (map.get(key) ?? []).filter(t => now - t < windowMs);
  if (list.length >= max) { map.set(key, list); return false; }
  list.push(now); map.set(key, list);
  if (map.size > 5000) for (const [k, v] of map) if (!v.some(t => now - t < windowMs)) map.delete(k);
  return true;
}

// POST { name?, email?, message, newsletter?, website } — a question for the Society's
// Admins, from anyone who can see the Society (members, visitors, and people looking at a
// private Society's join page). Signed-in people with an account email don't retype it.
// It goes to the Society's contact email, or its owner's account email; Reply-To is the
// sender, and the Society's address is never shown. Optionally joins the newsletter.
export async function POST(req: NextRequest, { params }: Params) {
  const societyId = parseInt((await params).id, 10);
  if (isNaN(societyId)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const session = await getSessionFromRequest(req);
  const access = await getSocietyAccess(session, societyId);
  if (!access?.canSeeTeaser || access.closed) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const { name, email, message, website, newsletter } = body as Record<string, unknown>;
  if (website) return NextResponse.json({ ok: true }, { status: 201 });   // honeypot

  // Who it's from: the account, where it has an email; otherwise what they typed
  const { rows: [me] } = session
    ? await pool.query('SELECT email, user_full_name, user_handle FROM users WHERE id = $1', [session.sub])
    : { rows: [null] };
  const from = {
    name: (me ? (me.user_full_name?.trim() || `@${me.user_handle}`) : typeof name === 'string' ? name.trim() : '').slice(0, 100),
    email: (me?.email || (typeof email === 'string' ? email.trim() : '')).slice(0, 200),
  };
  const text = typeof message === 'string' ? message.trim() : '';
  if (!from.name) return NextResponse.json({ error: 'Your name is required' }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from.email)) return NextResponse.json({ error: 'A valid email is needed so they can reply' }, { status: 400 });
  if (!text || text.length > 5000) return NextResponse.json({ error: 'Write your question (up to 5,000 characters)' }, { status: 400 });

  if (!allowed(byIp as Map<string | number, number[]>, clientIp(req.headers), 5, 3600_000)
    || !allowed(bySociety as Map<string | number, number[]>, societyId, 40, 86400_000)) {
    return NextResponse.json({ error: 'Too many messages just now. Please try again later.' }, { status: 429 });
  }

  const contact = await societyContact(societyId);
  if (!contact.email) return NextResponse.json({ error: 'This Society hasn’t set up a contact address yet' }, { status: 409 });
  const { rows: [soc] } = await pool.query('SELECT name FROM customers WHERE id = $1', [societyId]);
  try {
    await sendContactNotification({
      name: from.name, email: from.email, message: text,
      subject: `Question for ${soc.name}`, to: contact.email,
      context: `${soc.name}'s page on new.vote${me ? ` (sent by @${me.user_handle}, signed in)` : ' (sent by a visitor who isn’t signed in)'}`,
    });
  } catch (err) {
    console.error('society contact email failed:', err);
    return NextResponse.json({ error: 'The message could not be sent. Please try again later.' }, { status: 502 });
  }

  // The newsletter, only when asked for (the box starts unticked)
  if (newsletter === true) {
    await pool.query(
      `INSERT INTO blog_subscribers (email, name) VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE SET active = true, unsubscribed_at = NULL`,
      [from.email.toLowerCase(), from.name.startsWith('@') ? null : from.name],
    ).catch(err => console.error('[society contact] newsletter', err));
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
