import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { canSeeSql, taskAccess } from '@/lib/tasks';

type Params = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// POST { taskId | projectTaskId, pinned } — pin or unpin a task this member can
// see. Pins are their own: nobody else sees them.
async function handlePOST(req: NextRequest, { params }: Params) {
  const r = await taskAccess(req, (await params).id);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const { a } = r;
  const b = await req.json().catch(() => ({}));
  const pinned = b.pinned !== false;
  const [col, id] = typeof b.taskId === 'string' ? ['task_id', b.taskId] : typeof b.projectTaskId === 'string' ? ['project_task_id', b.projectTaskId] : [null, null];
  if (!col || !UUID.test(id)) return NextResponse.json({ error: 'Which task?' }, { status: 400 });
  const { rows: [ok] } = col === 'task_id'
    ? await pool.query(`SELECT 1 FROM society_tasks t WHERE t.id = $1 AND t.customer_id = $2 AND t.deleted_at IS NULL AND ${canSeeSql('$3')}`, [id, a.societyId, a.me])
    : await pool.query(`SELECT 1 FROM project_tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = $1 AND p.customer_id = $2 AND p.deleted_at IS NULL`, [id, a.societyId]);
  if (!ok) return NextResponse.json({ error: 'That task wasn’t found' }, { status: 404 });
  if (pinned) await pool.query(`INSERT INTO task_pins (user_id, ${col}) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [a.me, id]);
  else await pool.query(`DELETE FROM task_pins WHERE user_id = $1 AND ${col} = $2`, [a.me, id]);
  return NextResponse.json({ pinned });
}

export const POST = lockSafe(handlePOST);
