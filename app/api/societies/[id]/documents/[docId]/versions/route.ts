import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { openRows } from '@/lib/societyCrypto';
import { societyContentAccess } from '@/lib/societies';
import { lockSafe } from '@/lib/lockSafe';
import { UUID, archivedName, notVersionable } from '@/lib/documentVersions';

type Params = { params: Promise<{ id: string; docId: string }> };

// GET — the document's details (name, uploaded, updated, by whom, status) and its archived versions, newest first.
async function handleGET(req: NextRequest, { params }: Params) {
  const { id, docId } = await params;
  const a = await societyContentAccess(req, id);
  if (!a || a.publicOnly || !UUID.test(docId)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows: [d] } = await pool.query(
    `SELECT d.id, d.kind, d.title, d.file_name, d.mime_type, d.size_bytes, d.protection, d.folder_id, d.version, d.version_note,
            d.created_at, d.updated_at, d.checked_out_at, d.checked_in_at, d.checked_out_by,
            up.user_handle AS uploaded_by, ub.user_handle AS updated_by, co.user_handle AS checked_out_handle, ci.user_handle AS checked_in_by
     FROM documents d
     LEFT JOIN users up ON up.id = d.uploaded_by LEFT JOIN users ub ON ub.id = d.updated_by
     LEFT JOIN users co ON co.id = d.checked_out_by LEFT JOIN users ci ON ci.id = d.checked_in_by
     WHERE d.id = $1 AND d.customer_id = $2 AND d.deleted_at IS NULL`, [docId, a.societyId]);
  if (!d) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows: versions } = await pool.query(
    `SELECT v.id, v.version, v.kind, v.title, v.file_name, v.mime_type, v.size_bytes, v.note, v.created_at, v.archived_at,
            cb.user_handle AS created_by, ab.user_handle AS archived_by
     FROM document_versions v LEFT JOIN users cb ON cb.id = v.created_by LEFT JOIN users ab ON ab.id = v.archived_by
     WHERE v.document_id = $1 AND v.customer_id = $2 ORDER BY v.version DESC`, [docId, a.societyId]);
  await openRows(a.societyId, [d], ['title', 'file_name', 'version_note']);
  await openRows(a.societyId, versions, ['title', 'file_name', 'note']);
  for (const v of versions) v.archived_name = archivedName(String(v.file_name || v.title || 'document'), v.archived_at);
  const me = a.session?.sub ?? null;
  const unavailable = await notVersionable(a.societyId, d);
  const { checked_out_by, ...doc } = d;
  return NextResponse.json({
    document: { ...doc, mine: !!me && checked_out_by === me },
    versions,
    unavailable,
    canCheckOut: a.isMember && !unavailable,
    canRestore: a.isMember && !unavailable && (!checked_out_by || checked_out_by === me),
    canDelete: a.canTakeDown,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export const GET = lockSafe(handleGET);
