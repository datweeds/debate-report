import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { societyContentAccess } from '@/lib/societies';
import { lockSafe } from '@/lib/lockSafe';
import { UUID, inTx, lockDoc, notVersionable } from '@/lib/documentVersions';

type Params = { params: Promise<{ id: string; docId: string }> };

const handleOf = async (userId: string | null) => userId
  ? (await pool.query('SELECT user_handle FROM users WHERE id = $1', [userId])).rows[0]?.user_handle ?? 'someone'
  : 'someone';

// POST — check the document out: it's registered as yours, and nobody else can check it out
// (or edit it) until you check it in or cancel. Members only; files and notes, not sealed folders.
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, docId } = await params;
  const a = await societyContentAccess(req, id);
  if (!a?.session || a.publicOnly || !UUID.test(docId)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.isMember) return NextResponse.json({ error: 'Join this Society to work on its documents' }, { status: 403 });
  const me = a.session.sub;
  const out = await inTx(async c => {
    const d = await lockDoc(c, a.societyId, docId);
    if (!d) return { status: 404, error: 'Not found' };
    const why = await notVersionable(a.societyId, d);
    if (why) return { status: 400, error: why };
    if (d.checked_out_by === me) return { status: 200 };
    if (d.checked_out_by) return { status: 409, error: `Checked out by @${await handleOf(d.checked_out_by)}` };
    await c.query('UPDATE documents SET checked_out_by = $1, checked_out_at = now() WHERE id = $2', [me, docId]);
    return { status: 200 };
  });
  return out.error ? NextResponse.json({ error: out.error }, { status: out.status }) : NextResponse.json({ ok: true });
}

// DELETE — cancel your check-out with no changes; a Society Admin can release anyone's.
async function handleDELETE(req: NextRequest, { params }: Params) {
  const { id, docId } = await params;
  const a = await societyContentAccess(req, id);
  if (!a?.session || a.publicOnly || !UUID.test(docId)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows: [d] } = await pool.query(
    'SELECT checked_out_by FROM documents WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL', [docId, a.societyId]);
  if (!d) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!d.checked_out_by) return NextResponse.json({ ok: true });
  if (d.checked_out_by !== a.session.sub && !a.canModerate) {
    return NextResponse.json({ error: 'Only the person who checked it out, or a Society Admin, can release it' }, { status: 403 });
  }
  await pool.query('UPDATE documents SET checked_out_by = NULL, checked_out_at = NULL WHERE id = $1 AND checked_out_by = $2', [docId, d.checked_out_by]);
  return NextResponse.json({ ok: true });
}

export const POST = lockSafe(handlePOST);
export const DELETE = lockSafe(handleDELETE);
