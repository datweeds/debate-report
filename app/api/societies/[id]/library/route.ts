import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { guard } from '@/lib/library/http';
import { createTitle, libraryTags, librarySettings, loadTitles, readSearch, readTagIds, readTitle, searchTitles, setTitleTags, titleWithIsbn, publicView } from '@/lib/library/server';
import { fetchCover } from '@/lib/library/covers';
import { allowedCoverUrl } from '@/lib/library/lookup';
import { enrichTitle } from '@/lib/library/transfer';

type Params = { params: Promise<{ id: string }> };

// GET ?q=&tags=&media=&available=1&first=1&privately=1&inhouse=1&sort=&page= — search the catalogue.
export async function GET(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'read');
  if ('res' in g) return g.res;
  const { a } = g;
  const [all, tags, settings] = await Promise.all([
    loadTitles(a.societyId, { viewer: a.userId, librarian: a.isLibrarian, members: !a.readOnly }), libraryTags(a.societyId), librarySettings(a.societyId)]);
  const found = searchTitles(all, readSearch(req.nextUrl.searchParams));
  return NextResponse.json({
    ...found, titles: a.isLibrarian ? found.titles : found.titles.map(t => ({ ...publicView(t), mine: t.mine })),
    tags, settings, catalogueSize: all.length,
    me: { userId: a.userId, isLibrarian: a.isLibrarian, isAdmin: a.isAdmin, readOnly: a.readOnly },
  }, { headers: { 'Cache-Control': 'no-store' } });
}

// POST { title fields, isbn, tagIds?, copies?, owner?, loanable?, shelf?, coverUrl?, source?, ext? } — librarians add a book.
async function handlePOST(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'librarian');
  if ('res' in g) return g.res;
  const { a } = g;
  const b = await req.json().catch(() => ({}));
  const t = readTitle(b);
  if (typeof t === 'string') return NextResponse.json({ error: t }, { status: 400 });
  if (b.allowDuplicate !== true) {
    const dup = await titleWithIsbn(a.societyId, t.isbn13);
    if (dup) return NextResponse.json({ error: 'A book with this ISBN is already in the catalogue. Add another copy to it instead?', duplicateOf: dup }, { status: 409 });
  }
  const tagIds = b.tagIds === undefined ? [] : await readTagIds(a.societyId, b.tagIds);
  if (typeof tagIds === 'string') return NextResponse.json({ error: tagIds }, { status: 400 });
  const ext = b.ext && typeof b.ext === 'object' ? Object.fromEntries(Object.entries(b.ext as Record<string, unknown>)
    .filter(([k, v]) => /^[a-z_]{2,20}$/.test(k) && typeof v === 'string' && v.length < 60)) as Record<string, string> : {};
  const source = ['openlibrary', 'googlebooks', 'manual'].includes(b.source) ? b.source : 'manual';
  const copies = Number.isInteger(b.copies) ? Math.max(0, Math.min(50, b.copies)) : 1;
  const id = await createTitle(a.societyId, t, a.userId, {
    source, ext, copies, loanable: b.loanable !== false,
    owner: typeof b.owner === 'string' && b.owner.trim() ? b.owner.trim().slice(0, 120) : null,
    shelf: typeof b.shelf === 'string' && b.shelf.trim() ? b.shelf.trim().slice(0, 80) : null,
    location: typeof b.location === 'string' && b.location.trim() ? b.location.trim().replace(/\s+/g, ' ').slice(0, 120) : null,
  });
  if (tagIds.length) await setTitleTags(a.societyId, id, tagIds);
  let coverError: string | null = null;
  if (allowedCoverUrl(b.coverUrl)) {
    const c = await fetchCover(a.societyId, id, b.coverUrl, a.userId);
    if (!c.ok) coverError = c.error;
  }
  // Whatever is still empty (description, subjects, cover) is looked for in public sources, in the background
  if (!t.description || !t.subjects || coverError || !allowedCoverUrl(b.coverUrl)) {
    void enrichTitle(a.societyId, id, a.userId).catch(e => console.error('[library] enrich new book', e));
  }
  return NextResponse.json({ id, coverError }, { status: 201 });
}

export const POST = lockSafe(handlePOST);
