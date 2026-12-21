import { NextRequest, NextResponse } from 'next/server';
import { guard } from '@/lib/library/http';
import { lookupIsbn, searchBooks, workDetails } from '@/lib/library/lookup';
import { readIsbn } from '@/lib/library/isbn';
import { titleWithIsbn } from '@/lib/library/server';

type Params = { params: Promise<{ id: string }> };

// GET ?isbn=… | ?title=…&author=… | ?work=/works/OL…W — librarians look a book up in Open Library and Google Books.
export async function GET(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  const sp = req.nextUrl.searchParams;
  if (sp.has('isbn')) {
    const i = readIsbn(sp.get('isbn'));
    if (!i) return NextResponse.json({ error: 'That isn’t a valid ISBN: check the 10 or 13 digits' }, { status: 400 });
    const [found, dup] = await Promise.all([lookupIsbn(i.isbn13), titleWithIsbn(g.a.societyId, i.isbn13)]);
    return NextResponse.json({ found, isbn: i, duplicateOf: dup });
  }
  if (sp.has('work')) return NextResponse.json(await workDetails(sp.get('work') ?? ''));
  const title = (sp.get('title') ?? '').slice(0, 200), author = (sp.get('author') ?? '').slice(0, 120);
  if (!title.trim() && !author.trim()) return NextResponse.json({ error: 'Type a title or an author' }, { status: 400 });
  return NextResponse.json({ hits: await searchBooks(title, author) });
}
