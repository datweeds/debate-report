import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { sealText } from '@/lib/societyCrypto';
import { discussionAccess, UUID_RE } from '@/lib/discussions';
import { lockSafe } from '@/lib/lockSafe';
import { threadText } from '@/lib/sealed/server';

type Params = { params: Promise<{ id: string; postId: string }> };

async function loadPost(societyId: number, postId: string) {
  if (!UUID_RE.test(postId)) return null;
  const { rows: [p] } = await pool.query(
    `SELECT p.id, p.thread_id, p.created_by, p.deleted_at, t.archived_at FROM discussion_posts p
     JOIN discussion_threads t ON t.id = p.thread_id
     WHERE p.id = $1 AND t.customer_id = $2 AND t.deleted_at IS NULL`,
    [postId, societyId],
  );
  return p ?? null;
}

// PATCH { body } — the author edits their post.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const { id, postId } = await params;
  const a = await discussionAccess(req, id);
  const post = a ? await loadPost(a.societyId, postId) : null;
  if (!a || !post || post.deleted_at) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (post.created_by !== a.session?.sub) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (post.archived_at) return NextResponse.json({ error: 'This discussion is archived' }, { status: 403 });
  const { body } = await req.json().catch(() => ({}));
  const msg = await threadText(a.societyId, post.thread_id, body, 5000, 'Message');
  if ('error' in msg) return NextResponse.json({ error: msg.error }, { status: 400 });
  await pool.query('UPDATE discussion_posts SET body = $1, edited_at = now() WHERE id = $2',
    [msg.sealed ? msg.text : await sealText(a.societyId, msg.text, true), postId]);
  return NextResponse.json({ ok: true });
}

// DELETE — the author, a moderator, or SysAdmin (takedown). Shown as "deleted".
export async function DELETE(req: NextRequest, { params }: Params) {
  const { id, postId } = await params;
  const a = await discussionAccess(req, id);
  const post = a ? await loadPost(a.societyId, postId) : null;
  if (!a || !post) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (post.created_by !== a.session?.sub && !a.canTakeDown) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  await pool.query('UPDATE discussion_posts SET deleted_at = COALESCE(deleted_at, now()) WHERE id = $1', [postId]);
  return NextResponse.json({ ok: true });
}

export const PATCH = lockSafe(handlePATCH);
