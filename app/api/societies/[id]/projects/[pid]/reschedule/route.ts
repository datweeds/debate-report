import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { projectContext, readDate, UUID_RE } from '@/lib/projects';
import { applyCascade, previewCascade } from '@/lib/projectCascade';
import { rollUp } from '@/lib/projectRollup';
import { lockSafe } from '@/lib/lockSafe';

type Params = { params: Promise<{ id: string; pid: string }> };

// POST — moving the tasks that wait (the Project Manager or a Society Admin):
//   { taskId, startDate?, endDate?, dueDate? }  what would move if that task had those
//                                                dates (a preview; saving is the task PATCH
//                                                with moveDependants)
//   {}                                           what would move to clear every clash
//   { apply: true }                              clear every clash
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const c = await projectContext(req, id, pid);
  if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!c.canManage) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (b.taskId !== undefined) {
    if (typeof b.taskId !== 'string' || !UUID_RE.test(b.taskId)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const { rows: [t] } = await pool.query(
      `SELECT to_char(start_date, 'YYYY-MM-DD') AS s, to_char(end_date, 'YYYY-MM-DD') AS e, to_char(due_date, 'YYYY-MM-DD') AS d
       FROM project_tasks WHERE id = $1 AND project_id = $2`, [b.taskId, pid]);
    if (!t) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const pick = (v: unknown, old: string | null) => { const r = readDate(v); return r === undefined ? old : r; };
    const r = await previewCascade(pid, { id: b.taskId, start_date: pick(b.startDate, t.s), end_date: pick(b.endDate, t.e), due_date: pick(b.dueDate, t.d) });
    return NextResponse.json(r);
  }
  if (b.apply === true) {
    const r = await applyCascade(pid, null);
    await rollUp(pid);
    return NextResponse.json(r);
  }
  return NextResponse.json(await previewCascade(pid, null));
}

export const POST = lockSafe(handlePOST);
