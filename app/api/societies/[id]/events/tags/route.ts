import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { societyContentAccess } from '@/lib/societies';
import { sealText } from '@/lib/societyCrypto';
import { lockSafe } from '@/lib/lockSafe';
import { readColor, readName } from '@/lib/tasks';
import { eventTags, MAX_TAGS } from '@/lib/eventTags';

type Params = { params: Promise<{ id: string }> };

// GET — the Society's event tags; for Society Admins, how many events (and upcoming ones) use each.
export async function GET(req: NextRequest, { params }: Params) {
  const a = await societyContentAccess(req, (await params).id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const tags = await eventTags(a.societyId);
  let counts: Record<string, { n: number; open: number }> | undefined;
  if (a.canModerate) {
    const { rows } = await pool.query(
      `SELECT l.tag_id, COUNT(*)::int AS n,
              COUNT(*) FILTER (WHERE COALESCE(e.ends_at, e.starts_at) >= now())::int AS open
       FROM society_event_tag_links l JOIN society_events e ON e.id = l.event_id
       WHERE e.customer_id = $1 AND e.deleted_at IS NULL GROUP BY l.tag_id`, [a.societyId]);
    counts = Object.fromEntries(rows.map(r => [r.tag_id, { n: r.n, open: r.open }]));
  }
  return NextResponse.json({ tags, counts, canManage: a.canModerate });
}

// POST { name, color } — Society Admins.
async function handlePOST(req: NextRequest, { params }: Params) {
  const a = await societyContentAccess(req, (await params).id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.canModerate) return NextResponse.json({ error: 'Only Society Admins can change the event tags' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const name = readName(b.name, 40);
  if (!name) return NextResponse.json({ error: 'Give the tag a name' }, { status: 400 });
  const tags = await eventTags(a.societyId);   // "General" first, so a new one goes after it
  if (tags.length >= MAX_TAGS) return NextResponse.json({ error: 'That’s the most event tags a Society can have' }, { status: 400 });
  if (tags.some(t => t.name.toLowerCase() === name.toLowerCase())) return NextResponse.json({ error: 'There’s already a tag with that name' }, { status: 400 });
  const { rows: [t] } = await pool.query(
    `INSERT INTO society_event_tags (customer_id, name, color, sort_order)
     VALUES ($1, $2, $3, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM society_event_tags WHERE customer_id = $1))
     RETURNING id, color, sort_order`,
    [a.societyId, await sealText(a.societyId, name), readColor(b.color, '#3b82f6')]);
  return NextResponse.json({ tag: { ...t, name } }, { status: 201 });
}

export const POST = lockSafe(handlePOST);
