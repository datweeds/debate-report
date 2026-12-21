import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { UUID_RE } from '@/lib/tasks';
import { guard } from '@/lib/library/http';
import { clearCover, fetchCover, MAX_COVER_BYTES, saveCover } from '@/lib/library/covers';
import { allowedCoverUrl } from '@/lib/library/lookup';

type Params = { params: Promise<{ id: string; tid: string }> };

// POST — librarians: a photo or image file (form field "file"), or JSON { url } from Open Library or Google Books.
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, tid } = await params;
  const g = await guard(req, id, 'librarian');
  if ('res' in g) return g.res;
  if (!UUID_RE.test(tid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { a } = g;
  if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a picture' }, { status: 400 });
    if (file.size > MAX_COVER_BYTES) return NextResponse.json({ error: 'A cover must be 5 MB or smaller' }, { status: 400 });
    const r = await saveCover(a.societyId, tid, Buffer.from(await file.arrayBuffer()), file.type, a.userId);
    return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: 422 });
  }
  const b = await req.json().catch(() => ({}));
  if (!allowedCoverUrl(b.url)) return NextResponse.json({ error: 'Covers can only be copied from Open Library or Google Books' }, { status: 400 });
  const r = await fetchCover(a.societyId, tid, b.url, a.userId);
  return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: 422 });
}

// DELETE — librarians: remove the cover.
async function handleDELETE(req: NextRequest, { params }: Params) {
  const { id, tid } = await params;
  const g = await guard(req, id, 'librarian');
  if ('res' in g) return g.res;
  if (!UUID_RE.test(tid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await clearCover(g.a.societyId, tid);
  return NextResponse.json({ ok: true });
}

export const POST = lockSafe(handlePOST);
export const DELETE = lockSafe(handleDELETE);
