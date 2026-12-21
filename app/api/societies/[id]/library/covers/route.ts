import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { guard } from '@/lib/library/http';
import { loadTitles } from '@/lib/library/server';
import { matchCoverNames } from '@/lib/library/covers';

type Params = { params: Promise<{ id: string }> };

// POST { names: string[] } — librarians: which book each image file is for (nothing is uploaded here;
// each matched file is then sent to the book's own cover address). Also every book, to match by hand.
export async function POST(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  const b = await req.json().catch(() => ({}));
  const names = Array.isArray(b.names) ? b.names.filter((n: unknown): n is string => typeof n === 'string').slice(0, 2000).map((n: string) => n.slice(0, 300)) : [];
  if (!names.length) return NextResponse.json({ error: 'Choose some image files' }, { status: 400 });
  const [titles, { rows: lt }] = await Promise.all([
    loadTitles(g.a.societyId),
    pool.query(`SELECT id, ext_ids->>'lt_book' AS lt FROM library_titles WHERE customer_id = $1 AND deleted_at IS NULL AND ext_ids ? 'lt_book'`, [g.a.societyId]),
  ]);
  const ltOf = new Map(lt.map(r => [r.id, r.lt]));
  const list = titles.map(t => ({ id: t.id, title: t.title, isbn13: t.isbn13, isbn10: t.isbn10, lt_book: ltOf.get(t.id) }));
  return NextResponse.json({
    matches: matchCoverNames(names, list),
    titles: titles.map(t => ({ id: t.id, title: t.subtitle ? `${t.title}: ${t.subtitle}` : t.title, authors: t.authors, cover: t.cover, lt_book: ltOf.get(t.id) ?? null }))
      .sort((a, c) => a.title.localeCompare(c.title)),
  });
}
