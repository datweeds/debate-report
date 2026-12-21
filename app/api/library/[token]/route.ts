import { NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/clientIp';
import { UUID_RE } from '@/lib/tasks';
import { libraryTags, linkSociety, linkThrottled, loadTitles, publicView, readSearch, searchTitles } from '@/lib/library/server';

type Params = { params: Promise<{ token: string }> };

// GET ?q=&tags=…  (or ?book=<id>) — anyone with the library link: search the catalogue and see what's available.
// Never who has a book, librarians' notes or anything else in the Society.
export async function GET(req: NextRequest, { params }: Params) {
  const { token } = await params;
  if (linkThrottled(`lib:${clientIp(req.headers)}`)) return NextResponse.json({ error: 'Too many searches: wait a few minutes and try again' }, { status: 429 });
  const soc = await linkSociety(token);
  if (!soc) return NextResponse.json({ error: 'This library link doesn’t work any more. Ask the Society for a new one.' }, { status: 404 });
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  const book = req.nextUrl.searchParams.get('book');
  if (book) {
    const [t] = UUID_RE.test(book) ? await loadTitles(soc.id, { ids: [book] }) : [];
    return t ? NextResponse.json({ title: publicView(t) }, { headers }) : NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const [all, tags] = await Promise.all([loadTitles(soc.id), libraryTags(soc.id)]);
  const found = searchTitles(all, readSearch(req.nextUrl.searchParams));
  return NextResponse.json({ ...found, titles: found.titles.map(publicView), tags, catalogueSize: all.length,
    society: { id: soc.id, name: soc.name, visibility: soc.visibility } }, { headers });
}
