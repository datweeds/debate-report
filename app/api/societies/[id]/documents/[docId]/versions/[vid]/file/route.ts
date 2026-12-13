import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import pool from '@/lib/db';
import { fileIsSealed, openFile, openText } from '@/lib/societyCrypto';
import { societyContentAccess } from '@/lib/societies';
import { INLINE_TYPES, storedPath } from '@/lib/documents';
import { lockSafe } from '@/lib/lockSafe';
import { UUID, archivedName } from '@/lib/documentVersions';

type Params = { params: Promise<{ id: string; docId: string; vid: string }> };

// GET — an archived version's file, named with the date and time it was archived
// ("Budget 2026-12-13 1405.xlsx"). Opens in the browser for safe types; ?download=1 saves it.
async function handleGET(req: NextRequest, { params }: Params) {
  const { id, docId, vid } = await params;
  const a = await societyContentAccess(req, id);
  if (!a || a.publicOnly || !UUID.test(docId) || !UUID.test(vid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows: [v] } = await pool.query(
    `SELECT v.stored_name, v.file_name, v.title, v.mime_type, v.archived_at
     FROM document_versions v JOIN documents d ON d.id = v.document_id AND d.deleted_at IS NULL
     WHERE v.id = $1 AND v.document_id = $2 AND v.customer_id = $3 AND v.kind = 'file'`, [vid, docId, a.societyId]);
  if (!v?.stored_name) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const data = await readFile(storedPath(a.societyId, v.stored_name)).catch(() => null);
  if (!data) return NextResponse.json({ error: 'File missing' }, { status: 404 });
  const plain = fileIsSealed(data) ? await openFile(a.societyId, data) : data;
  const inline = INLINE_TYPES.has(v.mime_type) && req.nextUrl.searchParams.get('download') !== '1';
  const fileName = archivedName((await openText(a.societyId, v.file_name)) || (await openText(a.societyId, v.title)) || 'document', v.archived_at);
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return new NextResponse(new Uint8Array(plain), {
    headers: {
      'Content-Type': inline ? v.mime_type : 'application/octet-stream',
      'Content-Length': String(plain.length),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      ...(v.mime_type === 'application/pdf' ? {} : { 'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" }),
      'Cache-Control': 'private, no-store',
    },
  });
}

export const GET = lockSafe(handleGET);
