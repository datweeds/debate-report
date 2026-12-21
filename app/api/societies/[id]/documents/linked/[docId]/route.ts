import { NextRequest, NextResponse } from 'next/server';
import { open as openFd, readFile, stat } from 'fs/promises';
import { createReadStream } from 'fs';
import { Readable } from 'stream';
import { fileIsSealed, openFile, openRows, openText } from '@/lib/societyCrypto';
import { societyContentAccess } from '@/lib/societies';
import { INLINE_TYPES, storedPath } from '@/lib/documents';
import { linkedDocument } from '@/lib/societyLinks';
import { lockSafe } from '@/lib/lockSafe';

type Params = { params: Promise<{ id: string; docId: string }> };

// A document a linked Society has pushed to this one, read-only, for this Society's members.
// ?as=file (opens in the browser for safe types), download, open (a link) or note (JSON).
// It stays the sending Society's: read from its storage with its key, and not counted there.
async function handleGET(req: NextRequest, { params }: Params) {
  const { id, docId } = await params;
  const a = await societyContentAccess(req, id);
  if (!a || a.publicOnly || !(a.isMember || a.isGuest)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const found = await linkedDocument(a.societyId, docId);
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { owner, ownerName, doc: d } = found;
  const as = req.nextUrl.searchParams.get('as') ?? 'file';

  if (as === 'note') {
    if (d.kind !== 'note') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    await openRows(owner, [d], ['title', 'body']);
    const res = NextResponse.json({ note: { id: d.id, title: d.title, body: d.body, updated_at: d.updated_at, created_at: d.created_at }, from: ownerName });
    res.headers.set('Cache-Control', 'no-store');
    return res;
  }
  if (as === 'open') {
    if (d.kind !== 'link' || String(d.url).startsWith('sn1:')) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const url = await openText(owner, d.url as string);
    if (!/^https?:\/\//i.test(url)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return new NextResponse(null, { status: 302, headers: { Location: url, 'Referrer-Policy': 'no-referrer' } });
  }
  if (d.kind !== 'file' || !d.stored_name) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const file = storedPath(owner, d.stored_name);
  const info = await stat(file).catch(() => null);
  if (!info) return NextResponse.json({ error: 'File missing' }, { status: 404 });
  const inline = INLINE_TYPES.has(d.mime_type) && as !== 'download';
  const head = Buffer.alloc(8);
  const fd = await openFd(file, 'r');
  await fd.read(head, 0, 8, 0).finally(() => fd.close());
  const plain = fileIsSealed(head) ? await openFile(owner, await readFile(file)) : null;
  const fileName = await openText(owner, d.file_name as string);
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const body = plain ? new Uint8Array(plain) : (Readable.toWeb(createReadStream(file)) as ReadableStream);
  return new NextResponse(body, {
    headers: {
      'Content-Type': inline ? d.mime_type : 'application/octet-stream',
      'Content-Length': String(plain ? plain.length : info.size),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      ...(d.mime_type === 'application/pdf' ? {} : { 'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" }),
      'Cache-Control': 'private, no-store',
    },
  });
}

export const GET = lockSafe(handleGET);
