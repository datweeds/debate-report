import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { sealText } from '@/lib/societyCrypto';
import { lockSafe } from '@/lib/lockSafe';
import { readColor, readName } from '@/lib/tasks';
import { guard } from '@/lib/library/http';
import { libraryTags, MAX_LIBRARY_TAGS } from '@/lib/library/server';

type Params = { params: Promise<{ id: string }> };

// GET — the library's tags; for librarians, how many books have each.
export async function GET(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'read');
  if ('res' in g) return g.res;
  const tags = await libraryTags(g.a.societyId);
  let counts: Record<string, { n: number; open: number }> | undefined;
  if (g.a.isLibrarian) {
    const { rows } = await pool.query(
      `SELECT tt.tag_id, count(*)::int AS n FROM library_title_tags tt JOIN library_titles t ON t.id = tt.title_id
       WHERE t.customer_id = $1 AND t.deleted_at IS NULL GROUP BY tt.tag_id`, [g.a.societyId]);
    counts = Object.fromEntries(rows.map(r => [r.tag_id, { n: r.n, open: r.n }]));
  }
  return NextResponse.json({ tags, counts, canManage: g.a.isLibrarian });
}

// POST { name, color } — librarians.
async function handlePOST(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  const sid = g.a.societyId;
  const b = await req.json().catch(() => ({}));
  const name = readName(b.name, 40);
  if (!name) return NextResponse.json({ error: 'Give the tag a name' }, { status: 400 });
  const tags = await libraryTags(sid);
  if (tags.length >= MAX_LIBRARY_TAGS) return NextResponse.json({ error: 'That’s the most tags a library can have' }, { status: 400 });
  if (tags.some(t => t.name.toLowerCase() === name.toLowerCase())) return NextResponse.json({ error: 'There’s already a tag with that name' }, { status: 400 });
  const { rows: [t] } = await pool.query(
    `INSERT INTO library_tags (customer_id, name, color, sort_order)
     VALUES ($1, $2, $3, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM library_tags WHERE customer_id = $1)) RETURNING id, color, sort_order`,
    [sid, await sealText(sid, name), readColor(b.color, '#3b82f6')]);
  return NextResponse.json({ tag: { ...t, name } }, { status: 201 });
}

export const POST = lockSafe(handlePOST);
