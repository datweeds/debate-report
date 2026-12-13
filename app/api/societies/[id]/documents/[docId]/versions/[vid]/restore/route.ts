import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { removeFile } from '@/lib/documents';
import { sealText } from '@/lib/societyCrypto';
import { societyContentAccess } from '@/lib/societies';
import { lockSafe } from '@/lib/lockSafe';
import { UUID, archiveCurrent, copyStored, inTx, lockDoc, notVersionable } from '@/lib/documentVersions';

type Params = { params: Promise<{ id: string; docId: string; vid: string }> };

// POST — make an archived version the current one again. The current copy is archived
// first, so nothing is lost; the archived version stays in the archive too.
// Members, when nobody else has the document checked out (yours is released).
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, docId, vid } = await params;
  const a = await societyContentAccess(req, id);
  if (!a?.session || a.publicOnly || !UUID.test(docId) || !UUID.test(vid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.isMember) return NextResponse.json({ error: 'Join this Society to work on its documents' }, { status: 403 });
  const me = a.session.sub;
  const { rows: [v] } = await pool.query(
    'SELECT * FROM document_versions WHERE id = $1 AND document_id = $2 AND customer_id = $3', [vid, docId, a.societyId]);
  if (!v) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  // The restored copy gets its own file, so the archived one stays untouched
  const fresh = v.kind === 'file' && v.stored_name ? await copyStored(a.societyId, v.stored_name) : null;
  try {
    const out = await inTx(async c => {
      const d = await lockDoc(c, a.societyId, docId);
      if (!d) return { status: 404, error: 'Not found' };
      const why = await notVersionable(a.societyId, d);
      if (why) return { status: 400, error: why };
      if (d.checked_out_by && d.checked_out_by !== me) {
        const { rows: [u] } = await c.query('SELECT user_handle FROM users WHERE id = $1', [d.checked_out_by]);
        return { status: 409, error: `Checked out by @${u?.user_handle ?? 'someone'}: it can be restored once it’s checked in` };
      }
      await archiveCurrent(c, d, me);
      const note = await sealText(a.societyId, `Restored version ${v.version}`);
      await c.query(
        `UPDATE documents SET version = version + 1, version_note = $1, updated_at = now(), updated_by = $2,
                checked_in_by = $2, checked_in_at = now(), checked_out_by = NULL, checked_out_at = NULL,
                stored_name = $3, file_name = $4, mime_type = $5, size_bytes = $6, body = $7
         WHERE id = $8`,
        [note, me, fresh, v.file_name, v.mime_type, v.size_bytes, v.body, docId]);
      return { status: 200, version: d.version + 1 };
    });
    if (out.error) { if (fresh) await removeFile(a.societyId, fresh); return NextResponse.json({ error: out.error }, { status: out.status }); }
    return NextResponse.json({ ok: true, version: out.version });
  } catch (e) {
    if (fresh) await removeFile(a.societyId, fresh);
    throw e;
  }
}

export const POST = lockSafe(handlePOST);
