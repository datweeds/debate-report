import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { moderatedSociety } from '@/lib/societies';
import { entitlementsFor, planRefusal } from '@/lib/plans';
import { EXTENSIONS, extensionByKey, PLAN_NAMES } from '@/lib/extensions';
import { getSessionFromRequest } from '@/lib/auth';

type Params = { params: Promise<{ id: string }> };
const RANK = { free: 0, society: 1, society_plus: 2 } as const;

// GET — Society Admins: which extensions this Society has switched on, and what its plan includes.
export async function GET(req: NextRequest, { params }: Params) {
  const m = await moderatedSociety(req, params);
  if (!m) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const [{ rows: [c] }, ent, session] = await Promise.all([pool.query('SELECT enabled_extensions FROM customers WHERE id = $1', [m.id]), entitlementsFor(m.id), getSessionFromRequest(req)]);
  const enabled: string[] = c?.enabled_extensions ?? [];
  const sys = !!session?.isSysAdmin;
  return NextResponse.json({
    enabled,
    // Unlisted extensions only where they're on, or for the new.vote team
    extensions: EXTENSIONS.filter(e => !e.unlisted || sys || enabled.includes(e.key)).map(e => ({ key: e.key, name: e.name, tagline: e.tagline, plan: e.plan, planName: PLAN_NAMES[e.plan], status: e.status,
      included: !ent.enforced || RANK[ent.plan as keyof typeof RANK] >= RANK[e.plan], byInvitation: !!e.byInvitation, canSwitchOn: !e.byInvitation || sys })),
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
    if (ext.byInvitation && !(await getSessionFromRequest(req))?.isSysAdmin) {
      return NextResponse.json({ error: `${ext.name} is being tried out by invitation: ask the new.vote team to switch it on.` }, { status: 403 });
    }
    const ent = await entitlementsFor(m.id);
    if (ent.enforced && RANK[ent.plan as keyof typeof RANK] < RANK[ext.plan]) {
      return planRefusal(`The ${ext.name} extension is on the ${PLAN_NAMES[ext.plan]} plan; this Society is on ${ent.name}.`);
    }
    await pool.query(`UPDATE customers SET enabled_extensions = array_append(array_remove(enabled_extensions, $2), $2) WHERE id = $1`, [m.id, ext.key]);
    if (ext.key === 'library') await pool.query('INSERT INTO library_settings (customer_id) VALUES ($1) ON CONFLICT DO NOTHING', [m.id]);
    if (ext.key === 'videos') await pool.query('INSERT INTO video_settings (customer_id) VALUES ($1) ON CONFLICT DO NOTHING', [m.id]);
  } else {
    await pool.query('UPDATE customers SET enabled_extensions = array_remove(enabled_extensions, $2) WHERE id = $1', [m.id, ext.key]);
  }
  const { rows: [c] } = await pool.query('SELECT enabled_extensions FROM customers WHERE id = $1', [m.id]);
  return NextResponse.json({ enabled: c.enabled_extensions });
}

export const PATCH = lockSafe(handlePATCH);
