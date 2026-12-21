import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { moderatedSociety } from '@/lib/societies';
import { entitlementsFor, planRefusal } from '@/lib/plans';
import { EXTENSIONS, extensionByKey, PLAN_NAMES } from '@/lib/extensions';

type Params = { params: Promise<{ id: string }> };
const RANK = { free: 0, society: 1, society_plus: 2 } as const;

// GET — Society Admins: which extensions this Society has switched on, and what its plan includes.
export async function GET(req: NextRequest, { params }: Params) {
  const m = await moderatedSociety(req, params);
  if (!m) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const [{ rows: [c] }, ent] = await Promise.all([pool.query('SELECT enabled_extensions FROM customers WHERE id = $1', [m.id]), entitlementsFor(m.id)]);
  return NextResponse.json({
    enabled: c?.enabled_extensions ?? [],
    extensions: EXTENSIONS.map(e => ({ key: e.key, name: e.name, tagline: e.tagline, plan: e.plan, planName: PLAN_NAMES[e.plan], status: e.status,
      included: !ent.enforced || RANK[ent.plan as keyof typeof RANK] >= RANK[e.plan] })),
  });
}

// PATCH { key, on } — Society Admins switch an extension on or off. Off hides it and keeps its data.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const m = await moderatedSociety(req, params);
  if (!m) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const ext = typeof b.key === 'string' ? extensionByKey(b.key) : undefined;
  if (!ext) return NextResponse.json({ error: 'That extension isn’t known' }, { status: 400 });
  if (b.on === true) {
    const ent = await entitlementsFor(m.id);
    if (ent.enforced && RANK[ent.plan as keyof typeof RANK] < RANK[ext.plan]) {
      return planRefusal(`The ${ext.name} extension is on the ${PLAN_NAMES[ext.plan]} plan; this Society is on ${ent.name}.`);
    }
    await pool.query(`UPDATE customers SET enabled_extensions = array_append(array_remove(enabled_extensions, $2), $2) WHERE id = $1`, [m.id, ext.key]);
    if (ext.key === 'library') await pool.query('INSERT INTO library_settings (customer_id) VALUES ($1) ON CONFLICT DO NOTHING', [m.id]);
  } else {
    await pool.query('UPDATE customers SET enabled_extensions = array_remove(enabled_extensions, $2) WHERE id = $1', [m.id, ext.key]);
  }
  const { rows: [c] } = await pool.query('SELECT enabled_extensions FROM customers WHERE id = $1', [m.id]);
  return NextResponse.json({ enabled: c.enabled_extensions });
}

export const PATCH = lockSafe(handlePATCH);
