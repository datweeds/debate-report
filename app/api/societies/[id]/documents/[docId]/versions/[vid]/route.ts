import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { openRows } from '@/lib/societyCrypto';
import { removeFile } from '@/lib/documents';
import { societyContentAccess } from '@/lib/societies';
import { lockSafe } from '@/lib/lockSafe';
import { UUID } from '@/lib/documentVersions';

type Params = { params: Promise<{ id: string; docId: string; vid: string }> };

// GET — an archived note's title and text, to read.
async function handleGET(req: NextRequest, { params }: Params) {
  const { id, docId, vid } = await params;
  const a = await societyContentAccess(req, id);
  if (!a || a.publicOnly || !UUID.test(docId) || !UUID.test(vid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows: [v] } = await pool.query(
    `SELECT v.id, v.version, v.kind, v.title, v.body, v.note, v.created_at, v.archived_at, cb.user_handle AS created_by
     FROM document_versions v JOIN documents d ON d.id = v.document_id AND d.deleted_at IS NULL
     LEFT JOIN users cb ON cb.id = v.created_by
     WHERE v.id = $1 AND v.document_id = $2 AND v.customer_id = $3`, [vid, docId, a.societyId]);
  if (!v) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await openRows(a.societyId, [v], ['title', 'body', 'note']);
  return NextResponse.json({ version: v }, { headers: { 'Cache-Control': 'no-store' } });
}

// DELETE — a Society Admin (or Sys Admin) removes an archived version for good, e.g. one that
// shouldn't have been uploaded. Its file is deleted from the server.
async function handleDELETE(req: NextRequest, { params }: Params) {
  const { id, docId, vid } = await params;
  const a = await societyContentAccess(req, id);
  if (!a || !UUID.test(docId) || !UUID.test(vid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.canTakeDown) return NextResponse.json({ error: 'Only a Society Admin can delete an older version' }, { status: 403 });
  const { rows: [v] } = await pool.query(
    'DELETE FROM document_versions WHERE id = $1 AND document_id = $2 AND customer_id = $3 RETURNING stored_name', [vid, docId, a.societyId]);
  if (!v) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await removeFile(a.societyId, v.stored_name);
  return NextResponse.json({ ok: true });
}

export const GET = lockSafe(handleGET);
export const DELETE = lockSafe(handleDELETE);
