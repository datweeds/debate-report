import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { isSocietyModerator } from '@/lib/roles';
import { isSocietyMember, projectContext, readDate, ptext } from '@/lib/projects';
import { openText, sealText } from '@/lib/societyCrypto';
import { loadTeam, rollUp, saveTeam } from '@/lib/projectRollup';
import { addWorkdays, workdaysBetween } from '@/components/projects/deps';
import { notifyNew } from '@/lib/notify';
import { lockSafe } from '@/lib/lockSafe';

type Params = { params: Promise<{ id: string; pid: string }> };

// POST { name, startDate?, toSocietyId?, keepPeople? } — a new project from this one,
// as a template: its groups, tasks and sub-tasks, descriptions, effort, milestones and
// dependencies, all marked New. With startDate, dates move by working days so the
// first one falls on it. Same Society: the Project Manager, team and (keepPeople)
// the people on each task come too. Not status reports, comments or the RAID log.
// Needs: running the project (PM or Society Admin), and being a Society Admin where
// the copy goes. Not for sealed projects (the server can't read them).
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const c = await projectContext(req, id, pid);
  if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!c.canManage) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (c.sealed) return NextResponse.json({ error: 'Sealed projects can’t be copied, because new.vote can’t read them' }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  const from = c.a.societyId;
  const to = Number.isInteger(b.toSocietyId) ? b.toSocietyId as number : from;
  if (!(await isSocietyModerator(c.a.session, to))) return NextResponse.json({ error: 'Only a Society Admin can create projects there' }, { status: 403 });
  const same = to === from;
  const name = ptext({ sealed: null }, b.name, 200) ?? `${c.project.name} (copy)`.slice(0, 200);
  const start = readDate(b.startDate) ?? null;

  const [{ rows: groups }, { rows: tasks }, { rows: deps }, { rows: people }] = await Promise.all([
    pool.query('SELECT id, name, sort_order FROM project_task_groups WHERE project_id = $1 ORDER BY sort_order', [pid]),
    pool.query(
      `SELECT id, parent_id, group_id, sort_order, name, description, effort_hours, is_milestone,
              to_char(start_date, 'YYYY-MM-DD') AS s, to_char(end_date, 'YYYY-MM-DD') AS e, to_char(due_date, 'YYYY-MM-DD') AS d
       FROM project_tasks WHERE project_id = $1`, [pid]),
    pool.query('SELECT d.task_id, d.depends_on, d.kind, d.lag_days FROM project_task_deps d JOIN project_tasks t ON t.id = d.task_id WHERE t.project_id = $1', [pid]),
    pool.query('SELECT a.task_id, a.user_id FROM project_task_assignees a JOIN project_tasks t ON t.id = a.task_id WHERE t.project_id = $1', [pid]),
  ]);
  // How far to move the dates: from the earliest date in the project to startDate
  const first = [c.project.start_date, ...tasks.flatMap(t => [t.s, t.e, t.d])].filter(Boolean).sort()[0] as string | undefined;
  const n = start && first ? (start >= first ? workdaysBetween(first, start) : -workdaysBetween(start, first)) : 0;
  const move = (d: string | null) => d && n ? addWorkdays(d, n) : d;
  const reseal = async (v: string | null) => v == null ? null : sealText(to, await openText(from, v));

  const manager = same && c.project.manager_id ? c.project.manager_id : c.me;
  const client = await pool.connect();
  let newId: string;
  try {
    await client.query('BEGIN');
    const { rows: [p] } = await client.query(
      `INSERT INTO projects (customer_id, name, description, manager_id, start_date, end_date, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [to, await sealText(to, name), c.project.description ? await sealText(to, c.project.description) : null,
       manager, start ?? c.project.start_date, move(c.project.end_date), c.me]);
    newId = p.id;
    const gid = new Map<string, string>();
    for (const g of groups) {
      const { rows: [row] } = await client.query(
        'INSERT INTO project_task_groups (project_id, name, sort_order, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
        [newId, await reseal(g.name), g.sort_order, c.me]);
      gid.set(g.id, row.id);
    }
    // Parents before their sub-tasks
    const tid = new Map<string, string>();
    const left = [...tasks];
    for (let guard = 0; left.length && guard < 50; guard++) {
      for (let i = 0; i < left.length; i++) {
        const t = left[i];
        if (t.parent_id && !tid.has(t.parent_id)) continue;
        const { rows: [row] } = await client.query(
          `INSERT INTO project_tasks (project_id, parent_id, group_id, sort_order, name, description, start_date, end_date, due_date, status, created_by, effort_hours, is_milestone)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'new', $10, $11, $12) RETURNING id`,
          [newId, t.parent_id ? tid.get(t.parent_id) : null, t.group_id ? gid.get(t.group_id) ?? null : null, t.sort_order,
           await reseal(t.name), await reseal(t.description), move(t.s), move(t.e), move(t.d), c.me, t.effort_hours, t.is_milestone]);
        tid.set(t.id, row.id);
        left.splice(i--, 1);
      }
    }
    for (const d of deps) {
      if (tid.has(d.task_id) && tid.has(d.depends_on)) {
        await client.query('INSERT INTO project_task_deps (task_id, depends_on, kind, lag_days) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING',
          [tid.get(d.task_id), tid.get(d.depends_on), d.kind, d.lag_days]);
      }
    }
    if (same && b.keepPeople === true) {
      for (const a of people) {
        if (tid.has(a.task_id) && await isSocietyMember(to, a.user_id)) {
          await client.query('INSERT INTO project_task_assignees (task_id, user_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [tid.get(a.task_id), a.user_id, c.me]);
        }
      }
    }
    await client.query('COMMIT');
  } catch (err) { await client.query('ROLLBACK'); throw err; } finally { client.release(); }
  // The team (roles, hours, time away): same Society only, as it names members
  if (same) {
    const team = await loadTeam(from, pid);
    if (team.length) await saveTeam(to, newId, team.map(p => ({ ...p, away: [] })));
  }
  await rollUp(newId);
  notifyNew({ societyId: to, kind: 'projects', authorId: c.me, title: name, url: `/society/${to}/projects/${newId}` });
  return NextResponse.json({ id: newId, societyId: to }, { status: 201 });
}

export const POST = lockSafe(handlePOST);
