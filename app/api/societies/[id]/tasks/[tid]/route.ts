import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { openRows, sealText } from '@/lib/societyCrypto';
import { lockSafe } from '@/lib/lockSafe';
import {
  assigneeId, canSeeSql, memberIds, notifyAssigned, ownCategoryIds, priorityId, QUICK_STATUSES, readDate, readRich, setMyCategories,
  taskAccess, TITLE_MAX, UUID_RE,
} from '@/lib/tasks';
import { readSubtasks, rollup, saveSubtasks, subtasksFor, withSubtasks, withTaskLock } from '@/lib/subtasks';

type Params = { params: Promise<{ id: string; tid: string }> };

async function load(societyId: number, me: string, tid: string) {
  if (!UUID_RE.test(tid)) return null;
  const { rows: [t] } = await pool.query(
    `SELECT t.id, t.number, t.owner_id, t.name, t.description, t.notes, t.status, t.priority_id, t.shared_all,
            to_char(t.due_date, 'YYYY-MM-DD') AS due_date, t.created_at, t.updated_at, t.completed_at,
            t.owner_id = $3 AS mine, u.user_handle AS owner,
            t.assignee_id, (SELECT au.user_handle FROM users au WHERE au.id = COALESCE(t.assignee_id, t.owner_id)) AS assignee,
            COALESCE(t.assignee_id, t.owner_id) = $3 AS assigned_to_me
     FROM society_tasks t LEFT JOIN users u ON u.id = t.owner_id
     WHERE t.id = $1 AND t.customer_id = $2 AND t.deleted_at IS NULL AND ${canSeeSql('$3')}`,
    [tid, societyId, me]);
  return t ?? null;
}

// GET — one task this member may see.
export async function GET(req: NextRequest, { params }: Params) {
  const { id, tid } = await params;
  const r = await taskAccess(req, id);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const t = await load(r.a.societyId, r.a.me, tid);
  if (!t) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await openRows(r.a.societyId, [t], ['name', 'description', 'notes']);
  const res = NextResponse.json({ task: (await withSubtasks(r.a.societyId, [t]))[0] });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

// PATCH — the author: { name?, description?, notes?, status?, priorityId?, dueDate?, categoryIds?, sharedAll?, shareWith?, assigneeId?,
// subtasks? } (subtasks: the whole list, [{ id? (an existing one), name, status, dueDate? }], in order; those left out are deleted).
// The member it's given to: { status?, notes?, categoryIds?, subtasks? } (their own categories; sub-tasks' statuses only).
// While a task has sub-tasks its status comes from theirs, so a status sent for it is ignored. Shared tasks are read-only to others.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const { id, tid } = await params;
  const r = await taskAccess(req, id);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const { a } = r;
  const t = await load(a.societyId, a.me, tid);
  if (!t) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  if (!t.mine) {
    const allowed = ['status', 'notes', 'categoryIds', 'subtasks'];
    if (!t.assigned_to_me || Object.keys(b).some(k => !allowed.includes(k))) {
      return NextResponse.json({ error: t.assigned_to_me ? 'You can change its status and notes; the rest is up to its author' : 'Only the task’s author can change it' }, { status: 403 });
    }
  }

  const sets: string[] = []; const vals: unknown[] = [];
  const set = (c: string, v: unknown) => { vals.push(v); sets.push(`${c} = $${vals.length}`); };
  if (b.name !== undefined) {
    const name = typeof b.name === 'string' && b.name.trim() ? b.name.trim().slice(0, TITLE_MAX) : null;
    if (!name) return NextResponse.json({ error: 'Give the task a title' }, { status: 400 });
    set('name', await sealText(a.societyId, name, true));
  }
  for (const f of ['description', 'notes'] as const) {
    if (b[f] === undefined) continue;
    const v = readRich(b[f]);
    if (v === undefined) return NextResponse.json({ error: 'The description or notes are too long' }, { status: 413 });
    set(f, await sealText(a.societyId, v, true));
  }
  if (b.status !== undefined && !(QUICK_STATUSES as readonly string[]).includes(b.status)) return NextResponse.json({ error: 'Unknown status' }, { status: 400 });
  if (b.dueDate !== undefined) {
    const d = readDate(b.dueDate);
    if (d === undefined) return NextResponse.json({ error: 'That date wasn’t understood' }, { status: 400 });
    set('due_date', d);
  }
  if (b.priorityId !== undefined) {
    const p = await priorityId(a.societyId, b.priorityId);
    if (p === false) return NextResponse.json({ error: 'That priority wasn’t found' }, { status: 400 });
    set('priority_id', p);
  }
  if (typeof b.sharedAll === 'boolean') set('shared_all', b.sharedAll);
  let newAssignee: string | null = null;
  if (b.assigneeId !== undefined) {
    const who = b.assigneeId == null || b.assigneeId === '' || b.assigneeId === a.me ? a.me : await assigneeId(a.societyId, b.assigneeId);
    if (!who) return NextResponse.json({ error: 'That person isn’t a member of this Society' }, { status: 400 });
    if (who !== (t.assignee_id ?? t.owner_id)) { set('assignee_id', who); newAssignee = who; }
  }
  const failed = await withTaskLock(tid, async c => {
    const existing = (await subtasksFor(a.societyId, [tid], c)).get(tid) ?? [];
    const subs = readSubtasks(b.subtasks, existing, !t.mine);
    if (subs && 'error' in subs) return subs.error;
    const count = subs && t.mine ? subs.length : existing.length;
    // No sub-tasks (or none left): the task's own status
    if (b.status !== undefined && !count) {
      set('status', b.status);
      if (b.status !== t.status) set('completed_at', b.status === 'complete' ? new Date() : null);
    }
    if (sets.length) {
      vals.push(tid);
      await c.query(`UPDATE society_tasks SET ${sets.join(', ')}, updated_at = now() WHERE id = $${vals.length}`, vals);
    }
    if (subs) {
      await saveSubtasks(c, a.societyId, tid, a.me, subs, existing, !t.mine);
      await c.query('UPDATE society_tasks SET updated_at = now() WHERE id = $1', [tid]);
    } else if (count) await rollup(c, tid);
    return null;
  });
  if (failed) return NextResponse.json({ error: failed }, { status: 400 });
  if (newAssignee) notifyAssigned(a.societyId, tid, newAssignee, a.me);
  const shareWith = t.mine ? await memberIds(a.societyId, a.me, b.shareWith) : undefined;
  if (shareWith) {
    await pool.query('DELETE FROM task_shares WHERE task_id = $1 AND NOT (user_id = ANY($2::uuid[]))', [tid, shareWith]);
    for (const u of shareWith) await pool.query('INSERT INTO task_shares (task_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [tid, u]);
  }
  const cats = await ownCategoryIds(a.societyId, a.me, b.categoryIds);
  if (cats) await setMyCategories(a.me, { taskId: tid }, cats);
  return NextResponse.json({ ok: true });
}

// DELETE — the author.
async function handleDELETE(req: NextRequest, { params }: Params) {
  const { id, tid } = await params;
  const r = await taskAccess(req, id);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const t = await load(r.a.societyId, r.a.me, tid);
  if (!t) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!t.mine) return NextResponse.json({ error: 'Only the task’s author can delete it' }, { status: 403 });
  await pool.query('UPDATE society_tasks SET deleted_at = now() WHERE id = $1', [tid]);
  await pool.query('DELETE FROM task_shares WHERE task_id = $1', [tid]);
  return NextResponse.json({ ok: true });
}

export const PATCH = lockSafe(handlePATCH);
export const DELETE = lockSafe(handleDELETE);
