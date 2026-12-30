// Sub-tasks of a Society Task: each has its own title, status and due date;
// everything else (who sees it, who it's given to, priority, categories)
// follows the task. While a task has any, its status comes from theirs (see
// taskRollup). Titles are encrypted with the Society's key. Server-only.

import type { PoolClient } from 'pg';
import pool from './db';
import { openRows, sealText } from './societyCrypto';
import { QUICK_STATUSES, readDate, TITLE_MAX, UUID_RE } from './tasks';
import { rollupStatus } from './taskRollup';

export const SUBTASK_MAX = 100;

export type Subtask = { id: string; task_id: string; number: number; name: string; status: string; due_date: string | null; completed_at: string | null };
/** One sub-task as sent from the browser: an id for one that exists, none for a new one. */
export type SubtaskIn = { id?: string; name?: string; status: string; dueDate?: string | null };

type Q = Pick<PoolClient, 'query'>;

/** The sub-tasks of these tasks (titles opened), by task, in their order. */
export async function subtasksFor(societyId: number, taskIds: string[], q: Q = pool): Promise<Map<string, Subtask[]>> {
  const by = new Map<string, Subtask[]>();
  if (!taskIds.length) return by;
  const { rows } = await q.query(
    `SELECT id, task_id, number, name, status, to_char(due_date, 'YYYY-MM-DD') AS due_date, completed_at
     FROM task_subtasks WHERE task_id = ANY($1::uuid[]) ORDER BY task_id, sort_order, created_at`, [taskIds]);
  await openRows(societyId, rows, ['name']);
  for (const r of rows) (by.get(r.task_id) ?? by.set(r.task_id, []).get(r.task_id)!).push(r);
  return by;
}

/** Attach each task's sub-tasks (as `subtasks`) to rows from society_tasks. */
export async function withSubtasks<T extends { id: string }>(societyId: number, tasks: T[]): Promise<(T & { subtasks: Subtask[] })[]> {
  const by = await subtasksFor(societyId, tasks.map(t => t.id));
  return tasks.map(t => Object.assign(t, { subtasks: by.get(t.id) ?? [] }));
}

/**
 * Check a task's whole list of sub-tasks from the browser, against the ones it
 * has. limited (the member it's given to, not its author): only the status of
 * existing ones can change; none are added or removed. Returns the list, or
 * the problem. undefined: no list sent.
 */
export function readSubtasks(v: unknown, existing: Subtask[], limited: boolean): SubtaskIn[] | { error: string } | undefined {
  if (v === undefined) return undefined;
  if (!Array.isArray(v)) return { error: 'The sub-tasks weren’t understood' };
  if (v.length > SUBTASK_MAX) return { error: `A task can have up to ${SUBTASK_MAX} sub-tasks` };
  const have = new Map(existing.map(s => [s.id, s]));
  const seen = new Set<string>();
  const out: SubtaskIn[] = [];
  for (const [i, raw] of v.entries()) {
    const x = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const id = typeof x.id === 'string' && x.id ? x.id : undefined;
    if (id && (!UUID_RE.test(id) || !have.has(id) || seen.has(id))) return { error: 'One of the sub-tasks wasn’t found: it may have been deleted. Reopen the task and try again.' };
    if (id) seen.add(id);
    if (limited && !id) return { error: 'Only the task’s author can add sub-tasks' };
    const status = x.status === undefined ? (id ? have.get(id)!.status : 'new') : x.status;
    if (typeof status !== 'string' || !(QUICK_STATUSES as readonly string[]).includes(status)) return { error: `Sub-task ${i + 1}: unknown status` };
    if (limited) { out.push({ id, status }); continue; }
    const name = typeof x.name === 'string' ? x.name.trim().slice(0, TITLE_MAX) : '';
    if (!name) return { error: `Sub-task ${i + 1} needs a title` };
    const dueDate = readDate(x.dueDate ?? null);
    if (dueDate === undefined) return { error: `Sub-task ${i + 1}: that due date wasn’t understood` };
    out.push({ id, name, status, dueDate });
  }
  return out;
}

/**
 * Save a checked list (inside the caller's transaction, with the task row
 * locked): update the ones that changed, add new ones, and (for the author)
 * remove the ones left out. Then the task's status follows.
 */
export async function saveSubtasks(q: Q, societyId: number, taskId: string, me: string, list: SubtaskIn[], existing: Subtask[], limited: boolean) {
  const have = new Map(existing.map(s => [s.id, s]));
  if (!limited) {
    const keep = list.filter(s => s.id).map(s => s.id!);
    await q.query('DELETE FROM task_subtasks WHERE task_id = $1 AND NOT (id = ANY($2::uuid[]))', [taskId, keep]);
  }
  for (const [i, s] of list.entries()) {
    const old = s.id ? have.get(s.id) : undefined;
    if (old) {
      const statusChanged = s.status !== old.status;
      const nameChanged = !limited && s.name !== old.name;
      const dueChanged = !limited && (s.dueDate ?? null) !== old.due_date;
      if (!statusChanged && !nameChanged && !dueChanged && limited) continue;
      await q.query(
        `UPDATE task_subtasks SET status = $2, sort_order = COALESCE($3, sort_order),
                name = COALESCE($4, name), due_date = CASE WHEN $5 THEN $6::date ELSE due_date END,
                completed_at = CASE WHEN $7 THEN (CASE WHEN $2 = 'complete' THEN now() END) ELSE completed_at END,
                updated_at = CASE WHEN $7 OR $8 OR $5 THEN now() ELSE updated_at END
         WHERE id = $1`,
        [s.id, s.status, limited ? null : i, nameChanged ? await sealText(societyId, s.name!, true) : null,
         dueChanged, s.dueDate ?? null, statusChanged, nameChanged]);
    } else {
      // The next reference number in this task (never given out twice)
      await q.query(
        `WITH n AS (UPDATE society_tasks SET subtask_seq = subtask_seq + 1 WHERE id = $1 RETURNING subtask_seq)
         INSERT INTO task_subtasks (task_id, number, sort_order, name, status, due_date, created_by, completed_at)
         SELECT $1, n.subtask_seq, $2, $3, $4, $5, $6, CASE WHEN $4 = 'complete' THEN now() END FROM n`,
        [taskId, i, await sealText(societyId, s.name!, true), s.status, s.dueDate ?? null, me]);
    }
  }
  return rollup(q, taskId);
}

/** Set a task's status from its sub-tasks' (if it has any). Returns that status, or null. */
export async function rollup(q: Q, taskId: string): Promise<string | null> {
  const { rows } = await q.query('SELECT status FROM task_subtasks WHERE task_id = $1', [taskId]);
  const s = rollupStatus(rows.map(r => r.status));
  if (s) {
    await q.query(
      `UPDATE society_tasks SET status = $2, updated_at = now(),
              completed_at = CASE WHEN $2 = 'complete' THEN now() ELSE NULL END
       WHERE id = $1 AND status IS DISTINCT FROM $2`, [taskId, s]);
  }
  return s;
}

/** Run fn in a transaction with the task's row locked (so two saves can't interleave). */
export async function withTaskLock<T>(taskId: string, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT 1 FROM society_tasks WHERE id = $1 FOR UPDATE', [taskId]);
    const r = await fn(client);
    await client.query('COMMIT');
    return r;
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}
