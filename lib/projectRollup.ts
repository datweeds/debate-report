// Parent project tasks follow their sub-tasks: dates span them, effort adds up, and
// status follows theirs (all complete → complete, all new → new, all paused → paused,
// otherwise in progress; cancelled sub-tasks are left out, and all cancelled → cancelled). Run after any change to a project's tasks. Server-only.
import pool from './db';
import { openText, sealText } from './societyCrypto';
import { readPeople, type PlanPerson } from './projectPlan';

type Row = {
  id: string; parent_id: string | null; status: string; is_milestone: boolean;
  start_date: string | null; end_date: string | null; due_date: string | null; effort_hours: string | null;
};

export async function rollUp(projectId: string): Promise<void> {
  const { rows } = await pool.query<Row>(
    `SELECT id, parent_id, status, is_milestone, effort_hours,
            to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date, to_char(due_date, 'YYYY-MM-DD') AS due_date
     FROM project_tasks WHERE project_id = $1`, [projectId]);
  const kids = new Map<string, Row[]>();
  for (const r of rows) if (r.parent_id) kids.set(r.parent_id, [...(kids.get(r.parent_id) ?? []), r]);
  const byId = new Map(rows.map(r => [r.id, r]));
  const done = new Set<string>();
  const min = (xs: (string | null)[]) => xs.filter(Boolean).sort()[0] ?? null;
  const max = (xs: (string | null)[]) => xs.filter(Boolean).sort().pop() ?? null;
  const updates: Row[] = [];

  // Bottom up, so a parent sees its children's rolled-up values
  const visit = (r: Row): Row => {
    if (done.has(r.id)) return byId.get(r.id)!;
    done.add(r.id);
    const cs = (kids.get(r.id) ?? []).map(visit);
    if (!cs.length) return r;
    const live = cs.filter(c => c.status !== 'cancelled');
    const statuses = new Set(live.map(c => c.status));
    const status = !live.length ? 'cancelled' : statuses.size === 1 ? [...statuses][0] : 'in_progress';
    const efforts = cs.map(c => c.effort_hours).filter(e => e != null).map(Number);
    const next: Row = {
      ...r, status, is_milestone: false,
      start_date: min(cs.map(c => c.start_date ?? c.end_date ?? c.due_date)),
      end_date: max(cs.map(c => c.end_date ?? c.due_date ?? c.start_date)),
      due_date: max(cs.map(c => c.due_date ?? c.end_date)),
      effort_hours: efforts.length ? String(Math.round(efforts.reduce((a, b) => a + b, 0) * 10) / 10) : null,
    };
    const changed = next.status !== r.status || next.start_date !== r.start_date || next.end_date !== r.end_date
      || next.due_date !== r.due_date || Number(next.effort_hours ?? -1) !== Number(r.effort_hours ?? -1) || r.is_milestone;
    if (changed) updates.push(next);
    byId.set(r.id, next);
    return next;
  };
  for (const r of rows) visit(r);
  for (const u of updates) {
    await pool.query(
      `UPDATE project_tasks SET status = $2, is_milestone = false, start_date = $3, end_date = $4, due_date = $5, effort_hours = $6, updated_at = now() WHERE id = $1`,
      [u.id, u.status, u.start_date, u.end_date, u.due_date, u.effort_hours]);
  }
}

/** Whether a task has sub-tasks (its dates, effort and status are then worked out). */
export async function hasSubtasks(taskId: string): Promise<boolean> {
  const { rows } = await pool.query('SELECT 1 FROM project_tasks WHERE parent_id = $1 LIMIT 1', [taskId]);
  return rows.length > 0;
}

/** The project's saved team (for the AI Project Planner and the workload view). */
export async function loadTeam(societyId: number, projectId: string): Promise<PlanPerson[]> {
  const { rows: [p] } = await pool.query('SELECT team FROM projects WHERE id = $1', [projectId]);
  if (!p?.team) return [];
  try { return readPeople(JSON.parse(await openText(societyId, p.team as string))); } catch { return []; }
}

export async function saveTeam(societyId: number, projectId: string, team: PlanPerson[]): Promise<void> {
  await pool.query('UPDATE projects SET team = $2 WHERE id = $1', [projectId, team.length ? await sealText(societyId, JSON.stringify(team)) : null]);
}

/** Effort in hours (to the half hour); null clears it; undefined = not given or not understood. */
export const readEffort = (v: unknown): number | null | undefined =>
  v === undefined ? undefined : v === null || v === '' ? null
    : Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 9999 ? Math.round(Number(v) * 2) / 2 : undefined;
