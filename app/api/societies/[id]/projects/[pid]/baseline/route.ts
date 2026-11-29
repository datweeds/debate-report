import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { projectContext } from '@/lib/projects';
import { lockSafe } from '@/lib/lockSafe';

type Params = { params: Promise<{ id: string; pid: string }> };

// POST — save the project's baseline: every task's dates as they are now, to
// compare against as the plan changes. Replaces any earlier baseline.
// The Project Manager or a Society Admin.
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const c = await projectContext(req, id, pid);
  if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!c.canManage) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { rows } = await pool.query(
    `SELECT id, to_char(start_date, 'YYYY-MM-DD') AS s, to_char(end_date, 'YYYY-MM-DD') AS e, to_char(due_date, 'YYYY-MM-DD') AS d
     FROM project_tasks WHERE project_id = $1`, [pid]);
  if (!rows.length) return NextResponse.json({ error: 'Add some project tasks first' }, { status: 400 });
  const tasks = Object.fromEntries(rows.map(r => [r.id, { s: r.s, e: r.e, d: r.d }]));
  const end = rows.map(r => r.e ?? r.d ?? r.s).filter(Boolean).sort().pop() ?? null;
  await pool.query(
    `INSERT INTO project_baselines (project_id, saved_by, end_date, tasks) VALUES ($1, $2, $3, $4)
     ON CONFLICT (project_id) DO UPDATE SET saved_at = now(), saved_by = $2, end_date = $3, tasks = $4`,
    [pid, c.me, end, JSON.stringify(tasks)]);
  return NextResponse.json({ ok: true });
}

// DELETE — clear the baseline.
async function handleDELETE(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const c = await projectContext(req, id, pid);
  if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!c.canManage) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  await pool.query('DELETE FROM project_baselines WHERE project_id = $1', [pid]);
  return NextResponse.json({ ok: true });
}

export const POST = lockSafe(handlePOST);
export const DELETE = lockSafe(handleDELETE);
