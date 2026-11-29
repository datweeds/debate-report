// Moving the tasks that wait for a task whose dates change (see cascade() in
// components/projects/deps.ts for the rules). Server-only.
import pool from './db';
import { cascade, moveDates, type CascadeDep, type CascadeResult, type CascadeTask } from '@/components/projects/deps';

async function load(projectId: string): Promise<{ tasks: CascadeTask[]; deps: CascadeDep[] }> {
  const [{ rows: tasks }, { rows: deps }] = await Promise.all([
    pool.query<CascadeTask>(
      `SELECT id, parent_id, status, '' AS name, to_char(start_date, 'YYYY-MM-DD') AS start_date,
              to_char(end_date, 'YYYY-MM-DD') AS end_date, to_char(due_date, 'YYYY-MM-DD') AS due_date
       FROM project_tasks WHERE project_id = $1`, [projectId]),
    pool.query<CascadeDep>(
      `SELECT d.task_id, d.depends_on, d.kind, d.lag_days AS lag FROM project_task_deps d
       JOIN project_tasks t ON t.id = d.task_id WHERE t.project_id = $1`, [projectId]),
  ]);
  return { tasks, deps };
}

type Change = { id: string; start_date: string | null; end_date: string | null; due_date: string | null };

/** What would move if `change` were made (null: fix every clash in the project). */
export async function previewCascade(projectId: string, change: Change | null): Promise<CascadeResult> {
  const { tasks, deps } = await load(projectId);
  return cascade(tasks, deps, change);
}

/**
 * Move the tasks downstream of `changedId` (already saved with its new dates), or
 * every clash when null. Parent tasks are left for rollUp(). Returns what moved.
 */
export async function applyCascade(projectId: string, changedId: string | null): Promise<CascadeResult> {
  const { tasks, deps } = await load(projectId);
  const self = changedId ? tasks.find(t => t.id === changedId) : null;
  const r = cascade(tasks, deps, self ? { id: self.id, start_date: self.start_date, end_date: self.end_date, due_date: self.due_date } : null);
  for (const m of moveDates(r)) {
    await pool.query('UPDATE project_tasks SET start_date = $2, end_date = $3, due_date = $4, updated_at = now() WHERE id = $1 AND project_id = $5',
      [m.id, m.start_date, m.end_date, m.due_date, projectId]);
  }
  return r;
}
