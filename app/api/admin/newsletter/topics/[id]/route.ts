import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { freeSlug, topicFields } from '@/lib/newsletter';

type Params = { params: Promise<{ id: string }> };

async function find(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { rows: [t] } = await pool.query(
    `SELECT t.id, t.slug, t.published_at, t.image_path, i.status FROM newsletter_topics t LEFT JOIN newsletter_issues i ON i.id = t.issue_id WHERE t.id = $1`, [id]);
  return t ?? null;
}

// PATCH { title, topic_date, body_html, image_path, image_credit, slug?, excerpt? } — edit a post. A post already
// sent can still be corrected (the blog and the issue's web page show the change; the email doesn't). Its web
// address is fixed once it's published, so links to it keep working.
// PATCH { publish: true | false } — put it on the blog, or take it off (not one that has been sent: the email links to it)
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await getSessionFromRequest(req);
  if (!session?.isSysAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const t = await find((await params).id);
  if (!t) return NextResponse.json({ error: 'Post not found' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  if (typeof b.publish === 'boolean' && Object.keys(b).length === 1) {
    if (b.publish) {
      if (!t.image_path) return NextResponse.json({ error: 'Add an image first: every post has one' }, { status: 400 });
      await pool.query('UPDATE newsletter_topics SET published_at = COALESCE(published_at, now()), updated_at = now() WHERE id = $1', [t.id]);
    } else {
      if (t.status && t.status !== 'draft') return NextResponse.json({ error: 'This post has been sent in the newsletter, which links to it, so it stays on the blog' }, { status: 409 });
      await pool.query('UPDATE newsletter_topics SET published_at = NULL, updated_at = now() WHERE id = $1', [t.id]);
    }
    return NextResponse.json({ ok: true });
  }
  const f = topicFields(b);
  if (typeof f === 'string') return NextResponse.json({ error: f }, { status: 400 });
  if (t.published_at && !f.image_path) return NextResponse.json({ error: 'A published post needs an image' }, { status: 400 });
  const slug = t.published_at ? t.slug : await freeSlug(f.slug ?? f.title, t.id);
  await pool.query(
    `UPDATE newsletter_topics SET title = $2, topic_date = $3, body_html = $4, image_path = $5, image_credit = $6, slug = $7, excerpt = $8, updated_at = now() WHERE id = $1`,
    [t.id, f.title, f.topic_date, f.body_html, f.image_path, f.image_credit ? JSON.stringify(f.image_credit) : null, slug, f.excerpt]);
  return NextResponse.json({ ok: true, slug });
}

// DELETE — a post not yet sent (a sent one is kept as the record of what went out)
export async function DELETE(req: NextRequest, { params }: Params) {
  const session = await getSessionFromRequest(req);
  if (!session?.isSysAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const t = await find((await params).id);
  if (!t) return NextResponse.json({ error: 'Post not found' }, { status: 404 });
  if (t.status && t.status !== 'draft') return NextResponse.json({ error: 'This post has been sent, so it is kept as a record' }, { status: 409 });
  await pool.query('DELETE FROM newsletter_topics WHERE id = $1', [t.id]);
  return NextResponse.json({ ok: true });
}
