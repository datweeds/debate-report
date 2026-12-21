import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { clientIp } from '@/lib/clientIp';
import { getSessionFromRequest } from '@/lib/auth';
import { UUID_RE } from '@/lib/tasks';
import { lockSafe } from '@/lib/lockSafe';
import { linkSociety } from '@/lib/library/server';
import { readBody, startThread, tooMany } from '@/lib/messages';

type Params = { params: Promise<{ token: string }> };

// POST { name, email, body, titleId?, website } — anyone with the library link asks the librarians
// something. Replies come by email (and by notification, if they're signed in with notifications on).
async function handlePOST(req: NextRequest, { params }: Params) {
  const soc = await linkSociety((await params).token);
  if (!soc) return NextResponse.json({ error: 'This library link doesn’t work any more' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  if (typeof b.website === 'string' && b.website) return NextResponse.json({ ok: true }, { status: 201 });   // a bot filled the hidden field
  if (tooMany(`guest:${clientIp(req.headers)}`, 5)) return NextResponse.json({ error: 'Too many messages from here: try again in an hour' }, { status: 429 });
  const session = await getSessionFromRequest(req);
  const { rows: [me] } = session ? await pool.query('SELECT email, email_verified_at, user_full_name, user_handle FROM users WHERE id = $1', [session.sub]) : { rows: [] };
  const email = (me?.email_verified_at ? me.email : typeof b.email === 'string' ? b.email.trim() : '').slice(0, 200);
  const name = ((typeof b.name === 'string' && b.name.trim()) || me?.user_full_name || (me ? `@${me.user_handle}` : '')).slice(0, 100);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Give an email address, so the librarian can reply' }, { status: 400 });
  if (!name) return NextResponse.json({ error: 'Give your name' }, { status: 400 });
  const body = readBody(b.body);
  if (!body) return NextResponse.json({ error: 'Write a message' }, { status: 400 });
  let titleId: string | null = null;
  if (typeof b.titleId === 'string' && UUID_RE.test(b.titleId)) {
    const { rows: [t] } = await pool.query('SELECT id FROM library_titles WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL', [b.titleId, soc.id]);
    titleId = t?.id ?? null;
  }
  await startThread(soc.id, 'library', { guestName: name, guestEmail: email, memberId: session?.sub ?? null },
    titleId ? 'About a book' : 'A question about the library', body, { role: 'guest', authorId: session?.sub ?? null, titleId });
  return NextResponse.json({ ok: true }, { status: 201 });
}

export const POST = lockSafe(handlePOST);
