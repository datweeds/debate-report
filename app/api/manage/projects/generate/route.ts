import { aiUpgradeRefusal } from '@/lib/plans';
import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { moderatedSocietyIds } from '@/lib/roles';
import { aiComplete, AiUnavailable } from '@/lib/ai/gateway';
import { readPeople, readPlan, schedulePlan } from '@/lib/projectPlan';

// POST { societyId, name, description, startDate, people: [{ key, role, hoursPerWeek, away? }] }
// — the AI Project Planner's first draft (Team and Network plans). The AI proposes areas, tasks, effort and who
// (by role); dates are worked out here from people's hours and the dependencies.
// The AI sees roles and hours only (P1, P2… and R1, R2…), never anyone's name.
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const sid = Number(b.societyId);
  if (!(await moderatedSocietyIds(session.sub)).includes(sid)) return NextResponse.json({ error: 'Only this Society’s Admins can do this' }, { status: 403 });
  const { rows: [soc] } = await pool.query(`SELECT status, disabled_sections FROM customers WHERE id = $1`, [sid]);
  if (!soc || ['closed', 'deleted'].includes(soc.status) || (soc.disabled_sections ?? []).includes('projects')) {
    return NextResponse.json({ error: 'This Society doesn’t use Projects' }, { status: 403 });
  }
  const name = typeof b.name === 'string' ? b.name.trim().slice(0, 200) : '';
  const description = typeof b.description === 'string' ? b.description.trim().slice(0, 4000) : '';
  const startDate = typeof b.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.startDate) ? b.startDate : '';
  if (!name || !startDate) return NextResponse.json({ error: 'Give the project a name and a start date' }, { status: 400 });
  const people = readPeople(b.people).map(p => ({ ...p, userId: null }));
  if (!people.length) return NextResponse.json({ error: 'Add at least one person or role to the team' }, { status: 400 });

  const team = people.map(p => `- ${p.key}: ${p.role}, ${p.hoursPerWeek} hours a week${p.key.startsWith('R') ? ' (role not filled yet)' : ''}`).join('\n');
  const prompt = `Plan a starter project for a community group.

Project: ${name}
Description: ${description || '(none given)'}
Start date: ${startDate}

Team (refer to people only by these keys):
${team}

Reply with JSON only, in exactly this shape:
{"areas": [{"name": "Area name", "tasks": [
  {"key": "T1", "name": "Short task name (imperative, under 80 characters)", "description": "One or two sentences on what doing it involves",
   "effortHours": 6, "who": "P1", "dependsOn": []}
]}]}

Rules:
- 5 to 20 top-level tasks in all, depending on how complex the project is (don't pad a simple project out), grouped into 2 to 6 areas (workstreams).
- Keep each task at the level of a piece of work one person or pair can own; the Project Manager breaks big ones down later.
- Keys T1, T2, T3… are unique across the whole plan.
- "effortHours" is the realistic total person-hours of work (not elapsed time); 0 only for a milestone.
- "who" is the single team key whose role best fits the task. Spread the work sensibly across the team.
- "dependsOn" lists keys of tasks that must finish before this one can start. Only real dependencies; most tasks have none or one.
- Keep it high-level and practical for volunteers. No dates: they are worked out separately.`;

  let raw: unknown;
  try {
    const { text } = await aiComplete({ task: 'projects.generate', tier: 'standard', societyId: sid,
      system: 'You are an experienced project planner for community and voluntary groups. Reply with JSON only.', user: prompt, maxTokens: 8000,
      // On Team and Network plans; a Sys Admin may use it in any Society they run
      planExempt: !!session.isSysAdmin });
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('No JSON in the reply');
    raw = JSON.parse(m[0]);
  } catch (err) {
    if (err instanceof AiUnavailable) return err.upgrade ? aiUpgradeRefusal(err.message, sid, session.sub) : NextResponse.json({ error: `AI isn’t available for this Society: ${err.message}` }, { status: 503 });
    console.error('[projects.generate]', err);
    return NextResponse.json({ error: 'The AI couldn’t produce a plan this time. Please try again.' }, { status: 502 });
  }
  const plan = readPlan(raw, people, 20);
  if (!plan.areas.length) return NextResponse.json({ error: 'The AI’s plan was empty. Please try again with a fuller description.' }, { status: 502 });
  return NextResponse.json({ plan, schedule: schedulePlan(startDate, people, plan) });
}
