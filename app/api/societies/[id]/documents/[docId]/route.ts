import { NextRequest, NextResponse } from 'next/server';
import { sealedFor } from '@/lib/sealed/server';
import { sealRootOf } from '@/lib/sealed/folders';
import pool from '@/lib/db';
import { openRows, sealText } from '@/lib/societyCrypto';
import { societyContentAccess } from '@/lib/societies';
import { NOTE_MAX_CHARS, NOTE_SEALED_MAX, removeFile } from '@/lib/documents';
import { lockSafe } from '@/lib/lockSafe';
import { revokeShares } from '@/lib/documentShares';
import { archiveCurrent, inTx, lockDoc, notVersionable, removeVersions } from '@/lib/documentVersions';

type Params = { params: Promise<{ id: string; docId: string }> };
const UUID = /^[0-9a-f-]{36}$/i;

async function load(societyId: number, docId: string) {
  if (!UUID.test(docId)) return null;
  const { rows: [d] } = await pool.query(
    'SELECT id, kind, uploaded_by, stored_name, folder_id, protection, checked_out_by FROM documents WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL',
    [docId, societyId],
  );
  return d ?? null;
}

// GET — a note, to read (counted as an open) or, with ?edit=1, to edit (not counted).
// A sealed note comes back as stored, with the sealed folder whose key opens it.
export async function GET(req: NextRequest, { params }: Params) {
  const { id, docId } = await params;
  const a = await societyContentAccess(req, id);
  if (!a || !UUID.test(docId)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const count = req.nextUrl.searchParams.get('edit') === '1' ? 0 : 1;
  const { rows: [d] } = await pool.query(
    `UPDATE documents SET open_count = open_count + $3
     WHERE id = $1 AND customer_id = $2 AND kind = 'note' AND deleted_at IS NULL${a.publicOnly ? " AND is_public AND protection IS DISTINCT FROM 'sealed'" : ''}
     RETURNING id, kind, title, body, folder_id, protection, uploaded_by, created_at, updated_at`,
    [docId, a.societyId, count]);
  if (!d) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (d.protection !== 'sealed') await openRows(a.societyId, [d], ['title', 'body']);
  const root = d.protection === 'sealed' ? await sealRootOf(a.societyId, d.folder_id) : null;
  const res = NextResponse.json({ note: { ...d, seal_root: root?.id ?? null } });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

// PATCH { title?, description?, body? (notes), folderId?, isPublic? } — the uploader or a moderator.
// isPublic (Society Admins, public Societies, not sealed): anyone may see it, signed in or not.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const { id, docId } = await params;
  const a = await societyContentAccess(req, id);
  const doc = a ? await load(a.societyId, docId) : null;
  if (!a || !doc) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const me = a.session?.sub ?? null;
  const holder = !!me && doc.checked_out_by === me;
  // Checked out by someone else: nobody else edits it until it's checked in (Society Admins can release it)
  if (doc.checked_out_by && !holder) {
    const { rows: [u] } = await pool.query('SELECT user_handle FROM users WHERE id = $1', [doc.checked_out_by]);
    return NextResponse.json({ error: `Checked out by @${u?.user_handle ?? 'someone'}: it can be edited once it’s checked in` }, { status: 409 });
  }
  // The uploader and Society Admins edit; so does whoever has it checked out
  if (doc.uploaded_by !== me && !a.canModerate && !holder) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  // Whoever has it checked out may change its title and text only
  if (holder && doc.uploaded_by !== me && !a.canModerate && ('folderId' in body || 'isPublic' in body || 'description' in body)) {
    return NextResponse.json({ error: 'Only the uploader or a Society Admin can move it or change its description' }, { status: 403 });
  }
  const sets: string[] = []; const vals: unknown[] = [];
  const set = (c: string, v: unknown) => { vals.push(v); sets.push(`${c} = $${vals.length}`); };
  if (typeof body.isPublic === 'boolean') {
    if (!a.canModerate) return NextResponse.json({ error: 'Only a Society Admin can make a document Public' }, { status: 403 });
    if (body.isPublic && !a.societyPublic) return NextResponse.json({ error: 'Only a public Society’s documents can be made Public' }, { status: 400 });
    if (body.isPublic && doc.protection === 'sealed') return NextResponse.json({ error: 'A sealed document can’t be made Public' }, { status: 400 });
    set('is_public', body.isPublic);
  }
  // A sealed document's details arrive sealed; others must be plain
  const root = doc.protection === 'sealed' ? await sealRootOf(a.societyId, doc.folder_id) : null;
  const ok = (v: unknown) => root ? sealedFor(root, v, 30000) : !(typeof v === 'string' && v.startsWith('sn1:'));
  if ([body.title, body.description].some(v => typeof v === 'string' && v.trim() && !ok(v))) {
    return NextResponse.json({ error: root ? 'This sealed folder’s keys have changed: reload the page and try again' : 'This document isn’t sealed' }, { status: 400 });
  }
  if (typeof body.title === 'string' && body.title.trim()) set('title', root ? body.title : await sealText(a.societyId, body.title.trim().slice(0, 200)));
  if (typeof body.description === 'string') set('description', root ? body.description || null : await sealText(a.societyId, body.description.trim().slice(0, 2000) || null));
  if (typeof body.body === 'string' && doc.kind === 'note') {
    if (root ? !(body.body === '' || sealedFor(root, body.body, NOTE_SEALED_MAX)) : body.body.startsWith('sn1:')) {
      return NextResponse.json({ error: root ? 'This sealed folder’s keys have changed: reload the page and try again' : 'This document isn’t sealed' }, { status: 400 });
    }
    if (!root && body.body.length > NOTE_MAX_CHARS) return NextResponse.json({ error: 'This note is too long. Split it into two notes, or upload it as a file.' }, { status: 413 });
    set('body', root ? body.body || null : await sealText(a.societyId, body.body || null));
  }
  if ('folderId' in body) {
    const target = body.folderId === null || body.folderId === 'root' ? null : typeof body.folderId === 'string' && UUID.test(body.folderId) ? body.folderId : undefined;
    if (target) {
      const { rows } = await pool.query('SELECT 1 FROM document_folders WHERE id = $1 AND customer_id = $2', [target, a.societyId]);
      if (!rows.length) return NextResponse.json({ error: 'Folder not found' }, { status: 404 });
    }
    // Moving into, out of, or between sealed folders would need re-encrypting in a browser
    if (target !== undefined) {
      const [from, to] = await Promise.all([sealRootOf(a.societyId, doc.folder_id), sealRootOf(a.societyId, target)]);
      if ((from?.id ?? null) !== (to?.id ?? null) || (to && doc.protection !== 'sealed')) {
        return NextResponse.json({ error: 'Documents can’t be moved into, out of or between sealed folders. Download it and upload it where you want it.' }, { status: 409 });
      }
      set('folder_id', target);
    }
  }
  if (sets.length) {
    const newText = typeof body.body === 'string' && doc.kind === 'note';
    vals.push(me);
    const by = `updated_by = $${vals.length}`;
    vals.push(docId);
    await inTx(async c => {
      // A note's earlier text goes to the archive when its text changes (not in sealed folders)
      if (newText && me && !(await notVersionable(a.societyId, doc))) {
        const cur = await lockDoc(c, a.societyId, docId);
        if (cur) { await archiveCurrent(c, cur, me); sets.push('version = version + 1', 'version_note = NULL'); }
      }
      await c.query(`UPDATE documents SET ${sets.join(', ')}, ${by}, updated_at = now() WHERE id = $${vals.length}`, vals);
    });
  }
  return NextResponse.json({ ok: true });
}

// DELETE — the uploader, a moderator, or SysAdmin (takedown). The file is removed from disk.
export async function DELETE(req: NextRequest, { params }: Params) {
  const { id, docId } = await params;
  const a = await societyContentAccess(req, id);
  const doc = a ? await load(a.societyId, docId) : null;
  if (!a || !doc) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (doc.uploaded_by !== a.session?.sub && !a.canTakeDown) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (doc.checked_out_by && doc.checked_out_by !== a.session?.sub && !a.canTakeDown) {
    return NextResponse.json({ error: 'Someone has this checked out: it can be deleted once it’s checked in' }, { status: 409 });
  }
  await pool.query('UPDATE documents SET deleted_at = now(), stored_name = NULL, checked_out_by = NULL, checked_out_at = NULL WHERE id = $1', [docId]);
  await removeFile(a.societyId, doc.stored_name);
  await removeVersions(a.societyId, docId);   // its archive goes with it
  await revokeShares(a.societyId, { documentId: docId });
  return NextResponse.json({ ok: true });
}

export const PATCH = lockSafe(handlePATCH);
