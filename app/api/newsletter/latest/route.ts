import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { textOf } from '@/lib/newsletter';
import { publishedPosts } from '@/lib/blogPosts';
import { summaryOf } from '@/lib/blogText';

export const dynamic = 'force-dynamic';

// The home page's "From the Newsletter" card: the most recently sent issue,
// else the newest blog post, else nothing (the page keeps its welcome article)
export async function GET() {
  let latest: { title: string; href: string; summary: string; date: string | null } | null = null;
  try {
    const { rows: [i] } = await pool.query(
      `SELECT i.id, i.title, i.intro_html, i.sent_at,
              COALESCE(array_agg(t.title ORDER BY t.position) FILTER (WHERE t.id IS NOT NULL), '{}') AS topics
       FROM newsletter_issues i LEFT JOIN newsletter_topics t ON t.issue_id = i.id
       WHERE i.status = 'sent' GROUP BY i.id ORDER BY i.sent_at DESC LIMIT 1`);
    if (i) {
      const intro = textOf(i.intro_html ?? '').replace(/\s+/g, ' ').trim();
      const summary = intro || (i.topics as string[]).join(' · ');
      latest = {
        title: i.title, href: `/newsletter/${i.id}`, date: i.sent_at,
        summary: summary.length > 220 ? `${summary.slice(0, 217).trimEnd()}…` : summary,
      };
    }
  } catch { /* fall through to the blog */ }
  if (!latest) {
    const [p] = await publishedPosts(1);
    if (p) latest = { title: p.title, href: `/blog/${p.slug}`, summary: summaryOf(p, 220), date: p.published_at };
  }
  return NextResponse.json({ latest }, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300' } });
}
