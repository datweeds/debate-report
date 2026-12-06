import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { openRows, openText, sealText } from '@/lib/societyCrypto';
import { discussionAccess, membersOnly, UUID_RE } from '@/lib/discussions';
import { lockSafe } from '@/lib/lockSafe';
import { threadText } from '@/lib/sealed/server';
import { categoryOf, discussionCategories, readCategoryId } from '@/lib/discussionCategories';

type Params = { params: Promise<{ id: string; threadId: string }> };

async function loadThread(societyId: number, threadId: string) {
  if (!UUID_RE.test(threadId)) return null;
  const { rows: [t] } = await pool.query(
    `SELECT t.id, t.title, t.created_at, t.pinned, t.locked, t.created_by, t.protection, t.sealed_epoch, t.is_public, t.category_id, u.user_handle AS author,
            t.archived_at, (SELECT au.user_handle FROM users au WHERE au.id = t.archived_by) AS archived_by
     FROM discussion_threads t LEFT JOIN users u ON u.id = t.created_by
     WHERE t.id = $1 AND t.customer_id = $2 AND t.deleted_at IS NULL`,
    [threadId, societyId],
  );
  if (t) t.title = await openText(societyId, t.title);
  return t ?? null;
}

// GET — the thread and its posts (oldest first), with reaction counts.
export async function GET(req: NextRequest, { params }: Params) {
  const { id, threadId } = await params;
  const a = await discussionAccess(req, id);
  const thread = a ? await loadThread(a.societyId, threadId) : null;
  // Non-members may read only the discussions a Society Admin has marked Public
  if (a && a.publicOnly && !thread?.is_public) return membersOnly(a.societyId, a.session);
  if (!a || !thread) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const me = a.session?.sub ?? null;
  const { rows: posts } = await pool.query(
    `SELECT p.id, p.reply_to, p.created_at, p.edited_at, p.created_by,
            CASE WHEN p.deleted_at IS NULL THEN p.body END AS body,
            p.deleted_at IS NOT NULL AS deleted,
            u.user_handle AS author, u.user_full_name AS author_name,
            COALESCE((SELECT json_agg(json_build_object('emoji', r.emoji, 'count', r.n, 'mine', r.mine))
                      FROM (SELECT emoji, COUNT(*)::int AS n, bool_or(user_id::text = $2) AS mine
                            FROM discussion_reactions WHERE post_id = p.id GROUP BY emoji) r), '[]') AS reactions
     FROM discussion_posts p LEFT JOIN users u ON u.id = p.created_by
     WHERE p.thread_id = $1
     ORDER BY p.created_at`,
    [threadId, me],
  );
  await openRows(a.societyId, posts, ['body']);
  const categories = await discussionCategories(a.societyId);
  thread.category_id = categoryOf(categories, thread.category_id);
  // Notified of replies? Their own choice, else yes if they started it or have written in it
  const canSubscribe = !!me && !a.publicOnly && (a.isMember || a.canModerate);
  const subscribed = canSubscribe ? (await pool.query(
    `SELECT COALESCE((SELECT subscribed FROM discussion_thread_subscriptions WHERE thread_id = $1 AND user_id = $2),
       EXISTS (SELECT 1 FROM discussion_threads WHERE id = $1 AND created_by = $2)
       OR EXISTS (SELECT 1 FROM discussion_posts WHERE thread_id = $1 AND created_by = $2 AND deleted_at IS NULL)) AS on`,
    [threadId, me])).rows[0].on as boolean : false;
  // Opening a thread marks its messages as seen (clears its "new" badge in the list)
  if (me) await pool.query(
    `INSERT INTO discussion_thread_seen (user_id, thread_id) VALUES ($1, $2)
     ON CONFLICT (user_id, thread_id) DO UPDATE SET seen_at = now()`, [me, threadId]).catch(() => {});
  return NextResponse.json({
    thread, posts, me, categories, canSubscribe, subscribed,
    // Society Admins, or the person who started it (while still a member), while it isn't archived
    canCategorise: !a.publicOnly && !thread.archived_at && (a.canModerate || (!!me && me === thread.created_by && a.isMember)),
    canPost: a.canPost && !a.publicOnly && !thread.locked && !thread.archived_at, canModerate: a.canModerate, canTakeDown: a.canTakeDown,
    // Society Admins, or the person who started it (while still a member)
    canArchive: !a.publicOnly && (a.canModerate || (!!me && me === thread.created_by && a.isMember)),
    canMarkPublic: a.canModerate && a.societyPublic && thread.protection !== 'sealed', publicOnly: a.publicOnly,
  });
}

// PATCH { archived } — Society Admins, or the person who started it: archive a finished
// discussion (read-only, moved to the Archive) or bring it back.
// PATCH { categoryId } — Society Admins, or the person who started it: move it to another category.
// PATCH { pinned?, locked?, title?, isPublic? } — moderators. Public: anyone may read it,
// signed in or not (public Societies only; never a sealed discussion).
async function handlePATCH(req: NextRequest, { params }: Params) {
  const { id, threadId } = await params;
  const a = await discussionAccess(req, id);
  const thread = a ? await loadThread(a.societyId, threadId) : null;
  if (!a || !thread) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const isAuthor = a.session?.sub === thread.created_by;
  if (typeof body.archived === 'boolean') {
    if (a.publicOnly || !(a.canModerate || (isAuthor && a.isMember))) return NextResponse.json({ error: 'Only Society Admins, or the person who started it, can archive a discussion' }, { status: 403 });
    await pool.query(
      body.archived
        ? 'UPDATE discussion_threads SET archived_at = now(), archived_by = $2, pinned = false WHERE id = $1 AND archived_at IS NULL'
        : 'UPDATE discussion_threads SET archived_at = NULL, archived_by = NULL WHERE id = $1',
      body.archived ? [threadId, a.session!.sub] : [threadId]);
    return NextResponse.json({ ok: true });
  }
  if (body.categoryId !== undefined) {
    if (a.publicOnly || !(a.canModerate || (isAuthor && a.isMember))) return NextResponse.json({ error: 'Only Society Admins, or the person who started it, can change its category' }, { status: 403 });
    if (thread.archived_at) return NextResponse.json({ error: 'This discussion is archived: restore it to change it' }, { status: 403 });
    const category = await readCategoryId(a.societyId, body.categoryId);
    if (typeof category !== 'string') return NextResponse.json({ error: category.error }, { status: 400 });
    await pool.query('UPDATE discussion_threads SET category_id = $2 WHERE id = $1', [threadId, category]);
    return NextResponse.json({ ok: true });
  }
  if (!a.canModerate && !(isAuthor && typeof body.title === 'string' && Object.keys(body).length === 1)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  if (thread.archived_at && typeof body.title === 'string') return NextResponse.json({ error: 'This discussion is archived: restore it to change it' }, { status: 403 });
  const sets: string[] = []; const vals: unknown[] = [];
  const set = (c: string, v: unknown) => { vals.push(v); sets.push(`${c} = $${vals.length}`); };
  if (typeof body.pinned === 'boolean') set('pinned', body.pinned);
  if (typeof body.locked === 'boolean') set('locked', body.locked);
  if (typeof body.isPublic === 'boolean') {
    if (body.isPublic) {
      const { rows: [c] } = await pool.query('SELECT visibility FROM customers WHERE id = $1', [a.societyId]);
      if (c?.visibility !== 'public') return NextResponse.json({ error: 'Only a public Society’s discussions can be made Public' }, { status: 400 });
      if (thread.protection === 'sealed') return NextResponse.json({ error: 'A sealed discussion can’t be made Public' }, { status: 400 });
    }
    set('is_public', body.isPublic);
  }
  if (typeof body.title === 'string' && body.title.trim()) {
    const t = await threadText(a.societyId, threadId, body.title, 200, 'The title');
    if ('error' in t) return NextResponse.json({ error: t.error }, { status: 400 });
    set('title', t.sealed ? t.text : await sealText(a.societyId, t.text, true));
  }
  if (sets.length) {
    vals.push(threadId);
    await pool.query(`UPDATE discussion_threads SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals);
  }
  return NextResponse.json({ ok: true });
}

// DELETE — moderators (or SysAdmin, as takedown) remove the whole thread.
export async function DELETE(req: NextRequest, { params }: Params) {
  const { id, threadId } = await params;
  const a = await discussionAccess(req, id);
  const thread = a ? await loadThread(a.societyId, threadId) : null;
  if (!a || !thread) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.canTakeDown) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  await pool.query('UPDATE discussion_threads SET deleted_at = now() WHERE id = $1', [threadId]);
  return NextResponse.json({ ok: true });
}

export const PATCH = lockSafe(handlePATCH);
