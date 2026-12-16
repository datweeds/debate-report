import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { moderatedSocietyIds } from '@/lib/roles';
import { notifyNew } from '@/lib/notify';
import { openRows, sealText } from '@/lib/societyCrypto';
import { isSocietyMember } from '@/lib/projects';
import { lockSafe } from '@/lib/lockSafe';
import { readPeople, readPlan, schedulePlan } from '@/lib/projectPlan';
import { rollUp, saveTeam } from '@/lib/projectRollup';

// Society Admin → Projects: every project in the Societies you run.
// GET — the Societies (and whether each uses Projects) and their projects.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  const mine = await moderatedSocietyIds(session.sub);
  const { rows: societies } = await pool.query(
    `SELECT id, name, visibility, NOT ('projects' = ANY(COALESCE(disabled_sections, '{}'))) AS projects_on
     FROM customers WHERE id = ANY($1::int[]) AND status NOT IN ('closed', 'deleted') ORDER BY name`, [mine]);
  const { rows: projects } = await pool.query(
    `SELECT p.id, p.customer_id, p.name, p.status, p.protection,
            to_char(p.start_date, 'YYYY-MM-DD') AS start_date, to_char(p.end_date, 'YYYY-MM-DD') AS end_date,
            m.user_handle AS manager, p.created_at,
            COUNT(t.id) FILTER (WHERE t.status <> 'cancelled')::int AS task_count, COUNT(t.id) FILTER (WHERE t.status = 'complete')::int AS done_count,
            COUNT(t.id) FILTER (WHERE t.status NOT IN ('complete', 'cancelled') AND t.due_date < CURRENT_DATE)::int AS overdue_count
     FROM projects p LEFT JOIN users m ON m.id = p.manager_id LEFT JOIN project_tasks t ON t.project_id = p.id
     WHERE p.customer_id = ANY($1::int[]) AND p.deleted_at IS NULL
     GROUP BY p.id, m.user_handle ORDER BY (p.status = 'complete'), p.created_at DESC`, [societies.map(s => s.id)]);
  for (const s of societies) await openRows(s.id, projects.filter(p => p.customer_id === s.id), ['name']);
  return NextResponse.json({ societies, projects });
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// POST { societyId, name, description?, managerId?, startDate?, people?, plan? } — a new project:
// blank, or from the Project Generator's (edited) plan, with its areas, tasks, people and dates.
async function handlePOST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const sid = Number(b.societyId);
  if (!(await moderatedSocietyIds(session.sub)).includes(sid)) return NextResponse.json({ error: 'Only this Society’s Admins can create projects in it' }, { status: 403 });
  const { rows: [soc] } = await pool.query(`SELECT status, disabled_sections FROM customers WHERE id = $1`, [sid]);
  if (!soc || ['closed', 'deleted'].includes(soc.status)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if ((soc.disabled_sections ?? []).includes('projects')) return NextResponse.json({ error: 'This Society has switched off Projects' }, { status: 403 });

  const name = typeof b.name === 'string' ? b.name.trim().slice(0, 200) : '';
  if (!name) return NextResponse.json({ error: 'A project name is required' }, { status: 400 });
  const description = typeof b.description === 'string' && b.description.trim() ? b.description.trim().slice(0, 4000) : null;
  const start = typeof b.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.startDate) ? b.startDate : null;
  let manager: string | null = null;
  if (typeof b.managerId === 'string' && b.managerId) {
    if (!await isSocietyMember(sid, b.managerId)) return NextResponse.json({ error: 'The Project Manager must be a member of this Society' }, { status: 400 });
    manager = b.managerId;
  }
  const people = readPeople(b.people);
  for (const p of people) {
    if (p.key.startsWith('R')) p.userId = null;
    else if (p.userId && !await isSocietyMember(sid, p.userId)) return NextResponse.json({ error: 'Everyone on the team must be a member of this Society' }, { status: 400 });
  }
  const plan = b.plan ? readPlan(b.plan, people, 20) : null;
  if (plan && !start) return NextResponse.json({ error: 'Choose a start date' }, { status: 400 });
  const sched = plan ? schedulePlan(start!, people, plan) : null;
  const roleOf = new Map(people.map(p => [p.key, p]));

  const client = await pool.connect();
  let pid: string;
  try {
    await client.query('BEGIN');
    ({ rows: [{ id: pid }] } = await client.query(
      `INSERT INTO projects (customer_id, name, description, manager_id, start_date, end_date, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [sid, await sealText(sid, name), await sealText(sid, description ? `<p>${esc(description).replace(/\n+/g, '</p><p>')}</p>` : null),
       manager, start, sched?.end ?? null, session.sub]));
    if (plan && sched) {
      const ids = new Map<string, string>();
      for (const [gi, area] of plan.areas.entries()) {
        const { rows: [g] } = await client.query(
          `INSERT INTO project_task_groups (project_id, name, sort_order, created_by) VALUES ($1, $2, $3, $4) RETURNING id`,
          [pid, await sealText(sid, area.name), gi + 1, session.sub]);
        for (const [ti, t] of area.tasks.entries()) {
          const d = sched.dates[t.key];
          const person = t.who ? roleOf.get(t.who) : undefined;
          const note = person ? `Role: ${person.role}${person.userId ? '' : ' (to be found)'}` : null;
          const html = `${t.description ? `<p>${esc(t.description)}</p>` : ''}${note ? `<p><em>${esc(note)}.</em></p>` : ''}` || null;
          const { rows: [row] } = await client.query(
            `INSERT INTO project_tasks (project_id, sort_order, name, description, start_date, end_date, due_date, status, created_by, group_id, effort_hours, is_milestone)
             VALUES ($1, $2, $3, $4, $5, $6, $6, 'new', $7, $8, $9, $10) RETURNING id`,
            [pid, ti + 1, await sealText(sid, t.name), await sealText(sid, html), d?.start ?? null, d?.end ?? null, session.sub, g.id, t.effortHours, t.effortHours === 0]);
          ids.set(t.key, row.id);
          if (person?.userId) {
            await client.query(`INSERT INTO project_task_assignees (task_id, user_id, assigned_by) VALUES ($1, $2, $3)`, [row.id, person.userId, session.sub]);
          }
        }
      }
      for (const t of plan.areas.flatMap(a => a.tasks)) {
        for (const dep of t.dependsOn) {
          if (ids.has(dep)) await client.query(`INSERT INTO project_task_deps (task_id, depends_on) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [ids.get(t.key), ids.get(dep)]);
        }
      }
    }
    await client.query('COMMIT');
  } catch (err) { await client.query('ROLLBACK'); throw err; } finally { client.release(); }
  // Keep the team, so later breakdowns and the workload view know who can do what
  if (people.length) await saveTeam(sid, pid, people);
  await rollUp(pid);
  notifyNew({ societyId: sid, kind: 'projects', authorId: session.sub, title: name, url: `/society/${sid}/projects/${pid}` });
  return NextResponse.json({ id: pid }, { status: 201 });
}

export const POST = lockSafe(handlePOST);
