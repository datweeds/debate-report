import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { cleanTip, TIP_COLUMNS } from '@/lib/tips';

type Params = { params: Promise<{ id: string }> };

async function tipId(req: NextRequest, params: Params['params']) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return null;
  const id = Number((await params).id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// PATCH — change a tip (the whole tip, as the editor sends it). DELETE — remove it.
export async function PATCH(req: NextRequest, { params }: Params) {
  const id = await tipId(req, params);
  if (!id) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { tip: t, error } = cleanTip(await req.json().catch(() => ({})));
  if (!t) return NextResponse.json({ error }, { status: 400 });
  const { rows: [row] } = await pool.query(
    `UPDATE tips SET kind = $2, target = $3, audience = $4, title = $5, body = $6, guide_href = $7, guide_label = $8,
       sort_order = $9, active = $10, updated_at = now() WHERE id = $1 RETURNING ${TIP_COLUMNS}`,
    [id, t.kind, t.target, t.audience, t.title, t.body, t.guide_href, t.guide_label, t.sort_order, t.active]);
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ tip: row });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const id = await tipId(req, params);
  if (!id) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await pool.query('DELETE FROM tips WHERE id = $1', [id]);
  await pool.query('UPDATE user_tip_state SET seen = array_remove(seen, $1) WHERE $1 = ANY(seen)', [id]);
  return NextResponse.json({ ok: true });
}
