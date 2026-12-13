import { NextRequest, NextResponse } from 'next/server';
import { screenImageUpload } from '@/lib/imageScan';
import { storageAllows } from '@/lib/holds';
import { entitlementsFor, planRefusal, storageUsed } from '@/lib/plans';
import { sealText } from '@/lib/societyCrypto';
import { societyContentAccess } from '@/lib/societies';
import { MEMBER_LIMIT_BYTES, MODERATOR_LIMIT_BYTES, NOTE_MAX_CHARS, formatBytes, removeFile, saveFile } from '@/lib/documents';
import { lockSafe } from '@/lib/lockSafe';
import { UUID, archiveCurrent, inTx, lockDoc, notVersionable } from '@/lib/documentVersions';

type Params = { params: Promise<{ id: string; docId: string }> };

// POST — check in a new version of a document you have checked out.
//   files: multipart { file, note? }          notes: JSON { body, title?, note? }, or { release: true, note? }
// The copy it replaces moves to the archive; the document's status becomes
// "Checked in by you", and it's free for others to check out.
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, docId } = await params;
  const a = await societyContentAccess(req, id);
  if (!a?.session || a.publicOnly || !UUID.test(docId)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const me = a.session.sub;
  const multipart = (req.headers.get('content-type') ?? '').includes('multipart/form-data');

  // Read and check the new content before touching the database
  let file: File | null = null, body: string | null = null, title: string | null = null, note = '', release = false;
  if (multipart) {
    const form = await req.formData();
    const f = form.get('file');
    if (!(f instanceof File) || f.size === 0) return NextResponse.json({ error: 'Choose the new version’s file' }, { status: 400 });
    file = f; note = String(form.get('note') ?? '').trim();
  } else {
    const j = await req.json().catch(() => ({}));
    note = typeof j.note === 'string' ? j.note.trim() : '';
    // A note: { release: true } just checks it in (each save while it was out was archived as it happened)
    release = j.release === true && j.body === undefined;
    if (!release) {
      if (typeof j.body !== 'string') return NextResponse.json({ error: 'The note’s text is missing' }, { status: 400 });
      if (j.body.startsWith('sn1:') || (typeof j.title === 'string' && j.title.startsWith('sn1:'))) return NextResponse.json({ error: 'This document isn’t sealed' }, { status: 400 });
      if (j.body.length > NOTE_MAX_CHARS) return NextResponse.json({ error: 'This note is too long. Split it into two notes, or upload it as a file.' }, { status: 413 });
      body = j.body; title = typeof j.title === 'string' && j.title.trim() ? j.title.trim().slice(0, 200) : null;
    }
  }
  note = note.slice(0, 500);

  const ent = await entitlementsFor(a.societyId);
  if (file) {
    const limit = ent.enforced ? ent.limits.maxFileBytes : (a.canModerate ? MODERATOR_LIMIT_BYTES : MEMBER_LIMIT_BYTES);
    if (file.size > limit) return NextResponse.json({ error: `Files can be up to ${formatBytes(limit)}.` }, { status: 413 });
    if (ent.enforced) {
      const ok = await storageAllows(ent.pool, ent.limits.storageBytes, await storageUsed(a.societyId) + file.size);
      if (!ok.ok) return planRefusal(ok.error);
    }
    const screen = await screenImageUpload({ bytes: Buffer.from(await file.arrayBuffer()), mime: file.type, fileName: file.name,
      userId: me, societyId: a.societyId, where: 'Society document (new version)' });
    if (!screen.ok) return NextResponse.json({ error: screen.error }, { status: 422 });
  }

  // The new file is written first; if the check-in is then refused, it's removed again
  const saved = file ? await saveFile(a.societyId, file) : null;
  try {
    const out = await inTx(async c => {
      const d = await lockDoc(c, a.societyId, docId);
      if (!d) return { status: 404, error: 'Not found' };
      const why = await notVersionable(a.societyId, d);
      if (why) return { status: 400, error: why };
      if (d.checked_out_by !== me) return { status: 409, error: 'Check the document out before checking in a new version' };
      if (release) {
        if (d.kind !== 'note') return { status: 400, error: 'Upload the new version’s file' };
        await c.query(
          `UPDATE documents SET checked_in_by = $1, checked_in_at = now(), checked_out_by = NULL, checked_out_at = NULL${note ? ', version_note = $3' : ''} WHERE id = $2`,
          [me, docId, ...(note ? [await sealText(a.societyId, note)] : [])]);
        return { status: 200, version: d.version };
      }
      if ((d.kind === 'file') !== !!file) return { status: 400, error: d.kind === 'file' ? 'Upload the new version’s file' : 'A note’s new version is its text' };
      await archiveCurrent(c, d, me);
      const common = `version = version + 1, version_note = $1, updated_at = now(), updated_by = $2,
                      checked_in_by = $2, checked_in_at = now(), checked_out_by = NULL, checked_out_at = NULL`;
      const noteVal = await sealText(a.societyId, note || null);
      if (file && saved) {
        await c.query(`UPDATE documents SET ${common}, stored_name = $3, file_name = $4, mime_type = $5, size_bytes = $6 WHERE id = $7`,
          [noteVal, me, saved.storedName, await sealText(a.societyId, file.name.slice(0, 255)), file.type || 'application/octet-stream', file.size, docId]);
      } else {
        await c.query(`UPDATE documents SET ${common}, body = $3${title ? ', title = $5' : ''} WHERE id = $4`,
          [noteVal, me, await sealText(a.societyId, body || null), docId, ...(title ? [await sealText(a.societyId, title)] : [])]);
      }
      return { status: 200, version: d.version + 1 };
    });
    if (out.error) { if (saved) await removeFile(a.societyId, saved.storedName); return NextResponse.json({ error: out.error }, { status: out.status }); }
    return NextResponse.json({ ok: true, version: out.version });
  } catch (e) {
    if (saved) await removeFile(a.societyId, saved.storedName);
    throw e;
  }
}

export const POST = lockSafe(handlePOST);
