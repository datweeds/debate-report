import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { sealText } from '@/lib/societyCrypto';
import { lockSafe } from '@/lib/lockSafe';
import { readColor, readName } from '@/lib/tasks';
import { discussionAccess } from '@/lib/discussions';
import { discussionCategories, MAX_CATEGORIES } from '@/lib/discussionCategories';

type Params = { params: Promise<{ id: string }> };

// GET — the Society's discussion categories; for Society Admins, how many discussions
// (and how many not archived) are in each.
export async function GET(req: NextRequest, { params }: Params) {
  const a = await discussionAccess(req, (await params).id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const categories = await discussionCategories(a.societyId);
  let counts: Record<string, { n: number; open: number }> | undefined;
  if (a.canModerate) {
    const ids = categories.map(c => c.id);
    const { rows } = await pool.query(
      `SELECT CASE WHEN t.category_id = ANY($2::uuid[]) THEN t.category_id ELSE $3::uuid END AS cid,
              COUNT(*)::int AS n, COUNT(*) FILTER (WHERE t.archived_at IS NULL)::int AS open
       FROM discussion_threads t WHERE t.customer_id = $1 AND t.deleted_at IS NULL GROUP BY 1`,
      [a.societyId, ids, ids[0]]);
    counts = Object.fromEntries(rows.map(r => [r.cid, { n: r.n, open: r.open }]));
  }
  return NextResponse.json({ categories, counts, canManage: a.canModerate });
}

// POST { name, color } — Society Admins.
async function handlePOST(req: NextRequest, { params }: Params) {
  const a = await discussionAccess(req, (await params).id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.canModerate) return NextResponse.json({ error: 'Only Society Admins can change the discussion categories' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const name = readName(b.name, 40);
  if (!name) return NextResponse.json({ error: 'Give the category a name' }, { status: 400 });
  const cats = await discussionCategories(a.societyId);   // "General" first, so a new one goes after it
  if (cats.length >= MAX_CATEGORIES) return NextResponse.json({ error: 'That’s the most discussion categories a Society can have' }, { status: 400 });
  if (cats.some(c => c.name.toLowerCase() === name.toLowerCase())) return NextResponse.json({ error: 'There’s already a category with that name' }, { status: 400 });
  const { rows: [c] } = await pool.query(
    `INSERT INTO society_discussion_categories (customer_id, name, color, sort_order)
     VALUES ($1, $2, $3, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM society_discussion_categories WHERE customer_id = $1))
     RETURNING id, color, sort_order`,
    [a.societyId, await sealText(a.societyId, name), readColor(b.color, '#3b82f6')]);
  return NextResponse.json({ category: { ...c, name } }, { status: 201 });
}

export const POST = lockSafe(handlePOST);
