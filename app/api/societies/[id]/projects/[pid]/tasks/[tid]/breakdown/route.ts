import { aiUpgradeRefusal } from '@/lib/plans';
import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { openText, sealText } from '@/lib/societyCrypto';
import { projectContext, UUID_RE, type ProjectContext } from '@/lib/projects';
import { aiComplete, AiUnavailable } from '@/lib/ai/gateway';
import { isSocietyModerator } from '@/lib/roles';
import { readPlan, schedulePlan, type Plan } from '@/lib/projectPlan';
import { loadTeam, rollUp } from '@/lib/projectRollup';
import { applyCascade } from '@/lib/projectCascade';
import { lockSafe } from '@/lib/lockSafe';

type Params = { params: Promise<{ id: string; pid: string; tid: string }> };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const today = () => new Date().toISOString().slice(0, 10);

type Ctx = { error: NextResponse } | { error?: undefined; c: ProjectContext; pid: string; tid: string; task: Record<string, any> };
async function context(req: NextRequest, p: Params['params']): Promise<Ctx> {
  const { id, pid, tid } = await p;
  const c = await projectContext(req, id, pid);
  if (!c || !UUID_RE.test(tid)) return { error: NextResponse.json({ error: 'Not found' }, { status: 404 }) };
  if (!c.canManage) return { error: NextResponse.json({ error: 'Only the Project Manager or a Society Admin can break tasks down' }, { status: 403 }) };
  if (c.sealed) return { error: NextResponse.json({ error: 'This project is sealed, so the AI can’t read it. Add sub-tasks by hand.' }, { status: 400 }) };
  const { rows: [task] } = await pool.query(
    `SELECT id, parent_id, name, description, is_milestone, to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date
     FROM project_tasks WHERE id = $1 AND project_id = $2`, [tid, pid]);
  if (!task) return { error: NextResponse.json({ error: 'Not found' }, { status: 404 }) };
  if (task.is_milestone) return { error: NextResponse.json({ error: 'A milestone can’t be broken down' }, { status: 400 }) };
  return { c, pid, tid, task };
}

// POST { } — the AI's draft sub-tasks (5 to 20) for this task, with dates worked out from
// the project's team. { apply: true, tasks: [...] } — create the (edited) sub-tasks.
async function handlePOST(req: NextRequest, { params }: Params) {
  const x = await context(req, params);
  if (x.error) return x.error;
  const { c, pid, tid, task } = x;
  const sid = c.a.societyId;
  const b = await req.json().catch(() => ({}));
  const team = await loadTeam(sid, pid);
  if (!team.length) return NextResponse.json({ error: 'Set up the project’s team first (Project settings → Team), so the plan knows who can do what.', needsTeam: true }, { status: 400 });
  const start = (typeof b.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.start) ? b.start : null) ?? task.start_date ?? c.project.start_date ?? today();

  if (b.apply === true) {
    const plan = readPlan({ areas: [{ name: 'Sub-tasks', tasks: b.tasks }] }, team, 20);
    const list = plan.areas[0]?.tasks ?? [];
    if (!list.length) return NextResponse.json({ error: 'There are no sub-tasks to add' }, { status: 400 });
    const sched = schedulePlan(start, team, plan);
    const userOf = new Map(team.map(p => [p.key, p.userId ?? null]));
    const roleOf = new Map(team.map(p => [p.key, p.role]));
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [{ n }] } = await client.query('SELECT COALESCE(MAX(sort_order), 0) AS n FROM project_tasks WHERE parent_id = $1', [tid]);
      const ids = new Map<string, string>();
      for (const [i, t] of list.entries()) {
        const d = sched.dates[t.key];
        const role = t.who ? roleOf.get(t.who) : null;
        const html = `${t.description ? `<p>${esc(t.description)}</p>` : ''}${role ? `<p><em>Role: ${esc(role)}${userOf.get(t.who!) ? '' : ' (to be found)'}.</em></p>` : ''}`;
        const { rows: [row] } = await client.query(
          `INSERT INTO project_tasks (project_id, parent_id, sort_order, name, description, start_date, end_date, due_date, status, created_by, effort_hours, is_milestone)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 'new', $8, $9, $10) RETURNING id`,
          [pid, tid, Number(n) + i + 1, await sealText(sid, t.name), await sealText(sid, html || null), d?.start ?? null, d?.end ?? null, c.me,
           t.effortHours, t.effortHours === 0]);
        ids.set(t.key, row.id);
        const uid = t.who ? userOf.get(t.who) : null;
        if (uid) await client.query('INSERT INTO project_task_assignees (task_id, user_id, assigned_by) VALUES ($1, $2, $3)', [row.id, uid, c.me]);
      }
      for (const t of list) for (const dep of t.dependsOn) {
        if (ids.has(dep)) await client.query('INSERT INTO project_task_deps (task_id, depends_on) VALUES ($1, $2) ON CONFLICT DO NOTHING', [ids.get(t.key), ids.get(dep)]);
      }
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    await rollUp(pid);
    // { moveDependants: true }: push later the tasks that wait for this one, if it now ends later
    let moved = 0;
    if (b.moveDependants === true) {
      moved = (await applyCascade(pid, tid)).moves.filter(m => !m.follows).length;
      if (moved) await rollUp(pid);
    }
    return NextResponse.json({ ok: true, moved }, { status: 201 });
  }

  // The draft: the task, where it sits, and the project, for context
  const chain: string[] = [];
  for (let p = task.parent_id as string | null, i = 0; p && i < 10; i++) {
    const { rows: [up] } = await pool.query('SELECT parent_id, name FROM project_tasks WHERE id = $1', [p]);
    if (!up) break;
    chain.unshift(await openText(sid, up.name)); p = up.parent_id;
  }
  const strip = (h: string | null) => (h ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1500);
  const name = await openText(sid, task.name as string);
  const desc = strip(await openText(sid, task.description));
  const team_ = team.map(p => `- ${p.key}: ${p.role}, ${p.hoursPerWeek} hours a week${p.userId ? '' : ' (role not filled yet)'}`).join('\n');
  const prompt = `Break one task of a community group's project into sub-tasks.

Project: ${await openText(sid, c.project.name)}
Project description: ${strip(await openText(sid, c.project.description)) || '(none)'}
${chain.length ? `This task sits under: ${chain.join(' › ')}\n` : ''}Task to break down: ${name}
Task description: ${desc || '(none)'}

Team (refer to people only by these keys):
${team_}

Reply with JSON only, in exactly this shape:
{"tasks": [{"key": "S1", "name": "Short sub-task name (imperative, under 80 characters)", "description": "One sentence on what it involves",
  "effortHours": 3, "who": "P1", "dependsOn": []}]}
If the task is too small to need at least 5 sub-tasks, reply instead: {"tooSmall": true, "reason": "One sentence why"}

Rules:
- 5 to 20 sub-tasks, depending on how much work the task really involves. Don't pad it out.
- Together the sub-tasks cover the whole task and nothing outside it.
- "effortHours" is realistic person-hours of work; 0 only for a milestone.
- "who" is the single team key whose role fits best; spread the work sensibly.
- "dependsOn" lists keys of sub-tasks that must finish first. Only real dependencies.`;

  let raw: Record<string, unknown>;
  try {
    const { text } = await aiComplete({ task: 'projects.breakdown', tier: 'standard', societyId: sid,
      system: 'You are an experienced project planner for community and voluntary groups. Reply with JSON only.', user: prompt, maxTokens: 5000,
      planExempt: !!c.a.session?.isSysAdmin && await isSocietyModerator(c.a.session, sid) });
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('No JSON in the reply');
    raw = JSON.parse(m[0]);
  } catch (err) {
    if (err instanceof AiUnavailable) return err.upgrade ? aiUpgradeRefusal(err.message, sid, c.a.session?.sub) : NextResponse.json({ error: `AI isn’t available for this Society: ${err.message}` }, { status: 503 });
    console.error('[projects.breakdown]', err);
    return NextResponse.json({ error: 'The AI couldn’t break this task down this time. Please try again.' }, { status: 502 });
  }
  if (raw.tooSmall) return NextResponse.json({ tooSmall: true, reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 300) : 'This task is small enough to do as it is.' });
  const plan: Plan = readPlan({ areas: [{ name: 'Sub-tasks', tasks: raw.tasks }] }, team, 20);
  if (!plan.areas.length) return NextResponse.json({ error: 'The AI’s answer was empty. Please try again.' }, { status: 502 });
  return NextResponse.json({ tasks: plan.areas[0].tasks, team, start, schedule: schedulePlan(start, team, plan) });
}

export const POST = lockSafe(handlePOST);
