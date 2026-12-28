import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { freeSlug, topicFields } from '@/lib/newsletter';

// POST — write a post (a draft: on the blog once published, in the newsletter once put in an issue)
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session?.isSysAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const f = topicFields(await req.json().catch(() => ({})));
  if (typeof f === 'string') return NextResponse.json({ error: f }, { status: 400 });
  const slug = await freeSlug(f.slug ?? f.title, null);
  const { rows: [t] } = await pool.query(
    `INSERT INTO newsletter_topics (title, topic_date, body_html, image_path, image_credit, created_by, slug, excerpt) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, slug`,
    [f.title, f.topic_date, f.body_html, f.image_path, f.image_credit ? JSON.stringify(f.image_credit) : null, session.sub, slug, f.excerpt]);
  return NextResponse.json({ id: t.id, slug: t.slug }, { status: 201 });
}
