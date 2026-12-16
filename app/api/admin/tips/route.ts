import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { cleanTip, TIP_COLUMNS } from '@/lib/tips';

// GET — every tip, in order (Sys Admin). POST — a new tip.
export async function GET(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows } = await pool.query(`SELECT ${TIP_COLUMNS} FROM tips ORDER BY sort_order, id`);
  return NextResponse.json({ tips: rows });
}

export async function POST(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { tip: t, error } = cleanTip(await req.json().catch(() => ({})));
  if (!t) return NextResponse.json({ error }, { status: 400 });
  const { rows: [row] } = await pool.query(
    `INSERT INTO tips (kind, target, audience, title, body, guide_href, guide_label, sort_order, active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${TIP_COLUMNS}`,
    [t.kind, t.target, t.audience, t.title, t.body, t.guide_href, t.guide_label, t.sort_order, t.active]);
  return NextResponse.json({ tip: row });
}
