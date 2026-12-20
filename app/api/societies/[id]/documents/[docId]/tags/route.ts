import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { societyContentAccess } from '@/lib/societies';
import { lockSafe } from '@/lib/lockSafe';
import { UUID_RE } from '@/lib/tasks';
import { sealRootOf } from '@/lib/sealed/folders';
import { readDocTagIds } from '@/lib/docTags';

type Params = { params: Promise<{ id: string; docId: string }> };

// PUT { tagIds } — a member sets a document's, note's or link's tags (from the Society's
// list). Not sealed documents: their tags would be visible to the server.
async function handlePUT(req: NextRequest, { params }: Params) {
  const { id, docId } = await params;
  const a = await societyContentAccess(req, id);
  if (!a || a.publicOnly || !UUID_RE.test(docId)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.isMember) return NextResponse.json({ error: 'Join this Society to tag documents' }, { status: 403 });
  const { rows: [d] } = await pool.query(
    'SELECT folder_id, protection FROM documents WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL', [docId, a.societyId]);
  if (!d) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (d.protection === 'sealed' || await sealRootOf(a.societyId, d.folder_id)) {
    return NextResponse.json({ error: 'Documents in sealed folders can’t have tags' }, { status: 409 });
  }
  const b = await req.json().catch(() => ({}));
  const ids = await readDocTagIds(a.societyId, b.tagIds);
  if (typeof ids === 'string') return NextResponse.json({ error: ids }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM document_tag_links WHERE document_id = $1 AND NOT (tag_id = ANY($2::uuid[]))', [docId, ids]);
    await client.query(
      `INSERT INTO document_tag_links (document_id, tag_id, tagged_by)
       SELECT $1, t, $3 FROM unnest($2::uuid[]) t ON CONFLICT DO NOTHING`, [docId, ids, a.session!.sub]);
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  return NextResponse.json({ ok: true, tagIds: ids });
}

export const PUT = lockSafe(handlePUT);
