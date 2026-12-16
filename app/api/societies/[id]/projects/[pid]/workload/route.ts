import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { projectContext } from '@/lib/projects';
import { loadTeam } from '@/lib/projectRollup';

type Params = { params: Promise<{ id: string; pid: string }> };

const DAY = 86400000;
const toDay = (s: string) => Math.floor(Date.parse(`${s}T00:00:00Z`) / DAY);
const fromDay = (d: number) => new Date(d * DAY).toISOString().slice(0, 10);
const isWorkday = (d: number) => { const w = new Date(d * DAY).getUTCDay(); return w !== 0 && w !== 6; };
const monday = (d: number) => d - ((new Date(d * DAY).getUTCDay() + 6) % 7);

// GET — the team's workload week by week: hours booked on this project and on the
// Society's other projects, against the hours each person said they can give.
// Effort on a task is spread evenly over its working days and shared between the
// people on it. Only open tasks without sub-tasks (their parents add these up).
export async function GET(req: NextRequest, { params }: Params) {
  const { id, pid } = await params;
  const c = await projectContext(req, id, pid);
  if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const team = await loadTeam(c.a.societyId, pid);
  const members = team.filter(p => p.userId);
  const weeksAhead = 16;
  const first = monday(Math.max(toDay(new Date().toISOString().slice(0, 10)), c.project.start_date ? toDay(c.project.start_date) : 0));
  const weeks = Array.from({ length: weeksAhead }, (_, i) => first + i * 7);

  const { rows: tasks } = members.length ? await pool.query(
    `SELECT t.project_id, t.effort_hours, to_char(t.start_date, 'YYYY-MM-DD') AS s, to_char(COALESCE(t.end_date, t.due_date), 'YYYY-MM-DD') AS e,
            array_agg(a.user_id::text) AS who
     FROM project_tasks t JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL AND p.customer_id = $1 AND p.status <> 'complete'
     JOIN project_task_assignees a ON a.task_id = t.id
     WHERE t.status NOT IN ('complete', 'cancelled') AND NOT EXISTS (SELECT 1 FROM project_tasks k WHERE k.parent_id = t.id)
     GROUP BY t.id`, [c.a.societyId]) : { rows: [] };

  const load = new Map<string, Map<number, { here: number; elsewhere: number }>>();
  const unestimated = new Map<string, number>();
  for (const t of tasks) {
    const who = (t.who as string[]).filter(u => members.some(m => m.userId === u));
    if (!who.length) continue;
    if (t.effort_hours == null || !t.s || !t.e) { if (t.project_id === pid) for (const u of who) unestimated.set(u, (unestimated.get(u) ?? 0) + 1); continue; }
    const days: number[] = [];
    for (let d = toDay(t.s); d <= toDay(t.e); d++) if (isWorkday(d)) days.push(d);
    if (!days.length) days.push(toDay(t.s));
    const perDay = Number(t.effort_hours) / days.length / who.length;
    for (const u of who) {
      if (!load.has(u)) load.set(u, new Map());
      const m = load.get(u)!;
      for (const d of days) {
        const w = monday(d);
        const cell = m.get(w) ?? { here: 0, elsewhere: 0 };
        if (t.project_id === pid) cell.here += perDay; else cell.elsewhere += perDay;
        m.set(w, cell);
      }
    }
  }
  const { rows: users } = members.length
    ? await pool.query('SELECT id::text, user_handle, user_full_name FROM users WHERE id = ANY($1::uuid[])', [members.map(m => m.userId)]) : { rows: [] };
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return NextResponse.json({
    weeks: weeks.map(fromDay),
    people: team.map(p => {
      const u = users.find(x => x.id === p.userId);
      return {
        key: p.key, role: p.role, hoursPerWeek: p.hoursPerWeek, userId: p.userId ?? null,
        name: u ? (u.user_full_name ? `${u.user_full_name} (@${u.user_handle})` : `@${u.user_handle}`) : null,
        unestimated: p.userId ? unestimated.get(p.userId) ?? 0 : 0,
        weeks: weeks.map(w => { const cell = p.userId ? load.get(p.userId)?.get(w) : undefined; return { here: r1(cell?.here ?? 0), elsewhere: r1(cell?.elsewhere ?? 0) }; }),
      };
    }),
  });
}
