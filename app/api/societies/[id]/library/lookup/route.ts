import { NextRequest, NextResponse } from 'next/server';
import { guard } from '@/lib/library/http';
import { lookupIsbn, searchBooks, workDetails } from '@/lib/library/lookup';
import { readIsbn } from '@/lib/library/isbn';
import { GENRES, genresOf, titleWithIsbn } from '@/lib/library/server';
import { findDetails } from '@/lib/library/describe';

type Params = { params: Promise<{ id: string }> };

// GET ?isbn=… | ?title=…&author=… | ?work=/works/OL…W | ?details=1&title=&author=&isbn= — librarians look a book up
// in Open Library and Google Books (details: everything public sources offer for the book being added or edited).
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
  if (sp.get('details') === '1') {
    const i = readIsbn(sp.get('isbn') ?? '');
    const byIsbn = i ? await lookupIsbn(i.isbn13) : null;
    const o = {
      subtitle: byIsbn?.subtitle ?? null, authors: byIsbn?.authors ?? null, publisher: byIsbn?.publisher ?? null, year: byIsbn?.year ?? null,
      pages: byIsbn?.pages ?? null, language: byIsbn?.language ?? null, dewey: byIsbn?.dewey ?? null, lcc: byIsbn?.lcc ?? null,
      description: byIsbn?.description ?? null, subjects: byIsbn?.subjects ?? null, coverUrl: byIsbn?.coverUrl ?? null,
    };
    const sources: string[] = byIsbn ? [byIsbn.source] : [];
    const title = ((sp.get('title') ?? '').trim() || byIsbn?.title || '').slice(0, 200);
    const author = ((sp.get('author') ?? '').trim() || byIsbn?.authors || '').slice(0, 300);
    if (title.length >= 3 && (!o.description || !o.subjects || !o.coverUrl)) {
      const d = await findDetails({ title, authors: author || null, olWork: byIsbn?.ext.ol_work ?? null },
        { description: !o.description, subjects: !o.subjects, cover: !o.coverUrl });
      o.description ??= d.description; o.subjects ??= d.subjects; o.coverUrl ??= d.coverUrl;
      for (const s of d.sources) if (!sources.includes(s)) sources.push(s);
    }
    const genres = genresOf({ subjects: (o.subjects ?? '').split('\n').filter(Boolean), dewey: o.dewey, lcc: o.lcc }).map(k => GENRES[k]).filter(Boolean);
    return NextResponse.json({ offer: { ...o, genres, sources } }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const title = (sp.get('title') ?? '').slice(0, 200), author = (sp.get('author') ?? '').slice(0, 120);
  if (!title.trim() && !author.trim()) return NextResponse.json({ error: 'Type a title or an author' }, { status: 400 });
  return NextResponse.json({ hits: await searchBooks(title, author) });
}
