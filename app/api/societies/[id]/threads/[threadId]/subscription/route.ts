import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { discussionAccess, UUID_RE } from '@/lib/discussions';
import { lockSafe } from '@/lib/lockSafe';

type Params = { params: Promise<{ id: string; threadId: string }> };

// PUT { subscribed } — a member turns reply notifications for this one discussion on or off.
// It overrides the default (on for whoever started it or has written in it, off for everyone else).
async function handlePUT(req: NextRequest, { params }: Params) {
  const { id, threadId } = await params;
  const a = await discussionAccess(req, id);
  if (!a || !UUID_RE.test(threadId)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const me = a.session?.sub;
  if (!me || a.publicOnly || !(a.isMember || a.canModerate)) {
    return NextResponse.json({ error: 'Join this Society to get notifications about its discussions' }, { status: 403 });
  }
  const { subscribed } = await req.json().catch(() => ({}));
  if (typeof subscribed !== 'boolean') return NextResponse.json({ error: 'Say whether to notify you' }, { status: 400 });
  const { rows } = await pool.query(
    'SELECT 1 FROM discussion_threads WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL', [threadId, a.societyId]);
  if (!rows.length) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await pool.query(
    `INSERT INTO discussion_thread_subscriptions (thread_id, user_id, subscribed) VALUES ($1, $2, $3)
     ON CONFLICT (thread_id, user_id) DO UPDATE SET subscribed = EXCLUDED.subscribed, updated_at = now()`,
    [threadId, me, subscribed]);
  return NextResponse.json({ ok: true, subscribed });
}

export const PUT = lockSafe(handlePUT);
