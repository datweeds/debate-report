import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { sealText } from '@/lib/societyCrypto';
import { lockSafe } from '@/lib/lockSafe';
import { readColor, readName } from '@/lib/tasks';
import { discussionAccess, UUID_RE } from '@/lib/discussions';
import { discussionCategories } from '@/lib/discussionCategories';

type Params = { params: Promise<{ id: string; categoryId: string }> };

async function managed(req: NextRequest, params: Params['params']) {
  const { id, categoryId } = await params;
  const a = await discussionAccess(req, id);
  if (!a) return { error: 'Not found', status: 404 };
  if (!a.canModerate) return { error: 'Only Society Admins can change the discussion categories', status: 403 };
  if (!UUID_RE.test(categoryId)) return { error: 'Not found', status: 404 };
  const { rows } = await pool.query('SELECT 1 FROM society_discussion_categories WHERE id = $1 AND customer_id = $2', [categoryId, a.societyId]);
  return rows.length ? { a, categoryId } : { error: 'Not found', status: 404 };
}

// PATCH { name?, color?, sortOrder? } — Society Admins.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const r = await managed(req, params);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const b = await req.json().catch(() => ({}));
  const sets: string[] = []; const vals: unknown[] = [];
  const set = (c: string, v: unknown) => { vals.push(v); sets.push(`${c} = $${vals.length}`); };
  if (b.name !== undefined) {
    const name = readName(b.name, 40);
    if (!name) return NextResponse.json({ error: 'Give the category a name' }, { status: 400 });
    const others = (await discussionCategories(r.a.societyId)).filter(c => c.id !== r.categoryId);
    if (others.some(c => c.name.toLowerCase() === name.toLowerCase())) return NextResponse.json({ error: 'There’s already a category with that name' }, { status: 400 });
    set('name', await sealText(r.a.societyId, name));
  }
  if (b.color !== undefined) set('color', readColor(b.color, '#3b82f6'));
  if (Number.isInteger(b.sortOrder)) set('sort_order', b.sortOrder);
  if (sets.length) {
    vals.push(r.categoryId);
    await pool.query(`UPDATE society_discussion_categories SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals);
  }
  return NextResponse.json({ ok: true });
}

// DELETE — Society Admins. The last category stays. Its discussions move to the first remaining one
// (their category_id becomes NULL, which reads as the first category).
async function handleDELETE(req: NextRequest, { params }: Params) {
  const r = await managed(req, params);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM society_discussion_categories WHERE customer_id = $1', [r.a.societyId]);
  if (rows[0].n <= 1) return NextResponse.json({ error: 'Keep at least one discussion category' }, { status: 400 });
  await pool.query('DELETE FROM society_discussion_categories WHERE id = $1', [r.categoryId]);
  return NextResponse.json({ ok: true });
}

export const PATCH = lockSafe(handlePATCH);
export const DELETE = lockSafe(handleDELETE);
