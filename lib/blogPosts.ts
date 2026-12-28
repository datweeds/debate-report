// Blog posts: newsletter topics that have been published. Server-only.

import pool from './db';
import type { Topic } from './newsletter';

export type BlogPost = Topic & { issue_title: string | null; issue_status: string | null; issue_sent_at: string | null };

const SELECT = `SELECT t.id, t.title, t.image_path, t.image_credit, to_char(t.topic_date, 'YYYY-MM-DD') AS topic_date, t.body_html, t.issue_id, t.position,
  t.slug, t.published_at, t.excerpt, t.email_mode, i.title AS issue_title, i.status AS issue_status, i.sent_at AS issue_sent_at
  FROM newsletter_topics t LEFT JOIN newsletter_issues i ON i.id = t.issue_id`;

/** Published posts, newest first. */
export async function publishedPosts(limit = 200): Promise<BlogPost[]> {
  try {
    const { rows } = await pool.query(`${SELECT} WHERE t.published_at IS NOT NULL AND t.published_at <= now() ORDER BY t.published_at DESC, t.topic_date DESC LIMIT $1`, [limit]);
    return rows;
  } catch { return []; }
}

/** A post by its web address, published or not (callers decide who may see a draft). */
export async function postBySlug(slug: string): Promise<BlogPost | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const { rows: [p] } = await pool.query(`${SELECT} WHERE t.slug = $1`, [slug]);
  return p ?? null;
}

export const isPublished = (p: Pick<Topic, 'published_at'>) => !!p.published_at && new Date(p.published_at) <= new Date();
