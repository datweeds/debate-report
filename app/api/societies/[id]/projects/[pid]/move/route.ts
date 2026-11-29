import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { projectContext } from '@/lib/projects';
import { moderatedSocietyIds } from '@/lib/roles';
import { moveProject, projectMoveImpact } from '@/lib/projectMove';
import { lockSafe } from '@/lib/lockSafe';

type Params = { params: Promise<{ id: string; pid: string }> };

// The other Societies this Society Admin runs, which can take the project
async function targets(userId: string, here: number) {
  const ids = (await moderatedSocietyIds(userId)).filter(x => x !== here);
  const { rows } = await pool.query(
    `SELECT id, name, NOT ('projects' = ANY(COALESCE(disabled_sections, '{}'))) AS projects_on
       FROM customers WHERE id = ANY($1::int[]) AND status IS DISTINCT FROM 'closed' AND status IS DISTINCT FROM 'deleted' ORDER BY name`, [ids]);
  return rows as { id: number; name: string; projects_on: boolean }[];
}

// GET — where the project can go; with ?to=<id>, who would lose their task allocations
export async function GET(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const c = await projectContext(req, id, pid);
  if (!c?.me || !c.a.canModerate) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const societies = await targets(c.me, c.a.societyId);
  const to = Number(new URL(req.url).searchParams.get('to'));
  if (!to) return NextResponse.json({ societies, sealed: !!c.sealed });
  if (!societies.some(s => s.id === to)) return NextResponse.json({ error: 'You must be a Society Admin of both Societies' }, { status: 403 });
  return NextResponse.json({ societies, sealed: !!c.sealed, impact: await projectMoveImpact(pool, pid, to) });
}

// POST { targetSocietyId } — a Society Admin of both Societies moves the project
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const c = await projectContext(req, id, pid);
  if (!c?.me || !c.a.canModerate) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const to = Number(b.targetSocietyId);
  const target = (await targets(c.me, c.a.societyId)).find(s => s.id === to);
  if (!target) return NextResponse.json({ error: 'You must be a Society Admin of both Societies' }, { status: 403 });
  if (!target.projects_on) return NextResponse.json({ error: `${target.name} has Projects switched off. Turn it on in its Features first.` }, { status: 409 });
  // Sealed text can only be re-encrypted in members' browsers
  if (c.sealed) return NextResponse.json({ error: 'A sealed project can’t be moved. Unseal it first (Project settings), then move it.' }, { status: 409 });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const impact = await moveProject(client, pid, to);
    await client.query('COMMIT');
    return NextResponse.json({ ok: true, impact, url: `/society/${to}/projects/${pid}` });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('project move failed:', err);
    return NextResponse.json({ error: 'The move failed; nothing was changed' }, { status: 500 });
  } finally {
    client.release();
  }
}

export const POST = lockSafe(handlePOST);
