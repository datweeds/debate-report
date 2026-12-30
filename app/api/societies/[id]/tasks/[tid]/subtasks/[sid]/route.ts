import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { canSeeSql, taskAccess, UUID_RE } from '@/lib/tasks';
import { readSubtasks, saveSubtasks, subtasksFor, withTaskLock } from '@/lib/subtasks';

type Params = { params: Promise<{ id: string; tid: string; sid: string }> };

// One sub-task, changed from the Tasks list. Its task's author: PATCH { name?, status?, dueDate? }
// or DELETE. The member the task is given to: PATCH { status }. The task's status follows.
async function change(req: NextRequest, { params }: Params, del: boolean) {
  const { id, tid, sid } = await params;
  const r = await taskAccess(req, id);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const { a } = r;
  if (!UUID_RE.test(tid) || !UUID_RE.test(sid)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows: [t] } = await pool.query(
    `SELECT t.owner_id = $3 AS mine, COALESCE(t.assignee_id, t.owner_id) = $3 AS assigned_to_me
     FROM society_tasks t WHERE t.id = $1 AND t.customer_id = $2 AND t.deleted_at IS NULL AND ${canSeeSql('$3')}`,
    [tid, a.societyId, a.me]);
  if (!t) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!t.mine && !t.assigned_to_me) return NextResponse.json({ error: 'Only the task’s author can change it' }, { status: 403 });
  const b = del ? {} : await req.json().catch(() => ({}));
  if (!t.mine && (del || Object.keys(b).some(k => k !== 'status'))) {
    return NextResponse.json({ error: 'You can change a sub-task’s status; the rest is up to the task’s author' }, { status: 403 });
  }

  const out = await withTaskLock(tid, async c => {
    const existing = (await subtasksFor(a.societyId, [tid], c)).get(tid) ?? [];
    const s = existing.find(x => x.id === sid);
    if (!s) return { error: 'That sub-task wasn’t found: it may have been deleted', status: 404 };
    const list = del ? existing.filter(x => x.id !== sid) : existing.map(x => x.id !== sid ? x : {
      ...x, name: b.name ?? x.name, status: b.status ?? x.status, due_date: b.dueDate !== undefined ? b.dueDate : x.due_date,
    });
    const subs = readSubtasks(list.map(x => t.mine ? { id: x.id, name: x.name, status: x.status, dueDate: x.due_date } : { id: x.id, status: x.status }), existing, !t.mine);
    if (!subs || 'error' in subs) return { error: subs?.error ?? 'Not understood', status: 400 };
    const taskStatus = await saveSubtasks(c, a.societyId, tid, a.me, subs, existing, !t.mine);
    await c.query('UPDATE society_tasks SET updated_at = now() WHERE id = $1', [tid]);
    return { taskStatus };
  });
  if ('error' in out) return NextResponse.json({ error: out.error }, { status: out.status });
  return NextResponse.json({ ok: true, taskStatus: out.taskStatus });
}

export const PATCH = lockSafe((req: NextRequest, p: Params) => change(req, p, false));
export const DELETE = lockSafe((req: NextRequest, p: Params) => change(req, p, true));
