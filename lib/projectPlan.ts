// Project Generator: the plan's shape, and reading one safely (from the AI, or back
// from the browser after editing). Shared by the server and the browser.
import { cleanDependencies, schedule, type SchedPerson, type SchedResult } from './projectSchedule';

// The team: members (P1, P2…: the AI only ever sees these keys and their roles) and
// roles nobody fills yet (R1, R2…: their tasks are created without anyone on them)
export type PlanPerson = { key: string; role: string; hoursPerWeek: number; away?: { from: string; to: string }[]; userId?: string | null };
export type PlanTask = { key: string; name: string; description: string; effortHours: number; who: string | null; dependsOn: string[] };
export type PlanArea = { name: string; tasks: PlanTask[] };
export type Plan = { areas: PlanArea[] };

const str = (v: unknown, max: number) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
export const MAX_TASKS = 80;

/** A plan from untrusted JSON: trimmed, with only known people and tasks, unique keys and no loops. */
export function readPlan(raw: unknown, people: PlanPerson[], maxTasks = MAX_TASKS): Plan {
  const known = new Set(people.map(p => p.key));
  const areasIn = Array.isArray((raw as { areas?: unknown })?.areas) ? (raw as { areas: unknown[] }).areas : [];
  const seen = new Set<string>();
  let n = 0;
  const areas: PlanArea[] = [];
  for (const a of areasIn.slice(0, 12)) {
    const name = str((a as { name?: unknown })?.name, 80);
    const tasksIn = Array.isArray((a as { tasks?: unknown })?.tasks) ? (a as { tasks: unknown[] }).tasks : [];
    const tasks: PlanTask[] = [];
    for (const t of tasksIn) {
      if (n >= maxTasks) break;
      const o = t as Record<string, unknown>;
      const tname = str(o.name, 200);
      if (!tname) continue;
      let key = str(o.key ?? o.id, 12) || `T${n + 1}`;
      if (seen.has(key)) key = `T${n + 1}x`;
      seen.add(key); n++;
      const effort = Math.round(Math.min(400, Math.max(0, Number(o.effortHours ?? o.effort_hours) || 0)) * 2) / 2;
      const whoRaw = Array.isArray(o.who) ? o.who[0] : o.who;
      const who = typeof whoRaw === 'string' && known.has(whoRaw) ? whoRaw : null;
      const deps = Array.isArray(o.dependsOn ?? o.depends_on) ? ((o.dependsOn ?? o.depends_on) as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 10) : [];
      tasks.push({ key, name: tname, description: str(o.description, 1000), effortHours: effort, who, dependsOn: deps });
    }
    if (name && tasks.length) areas.push({ name, tasks });
  }
  // Only links to tasks in the plan, and no loops
  const flat = areas.flatMap(a => a.tasks);
  const clean = new Map(cleanDependencies(flat.map(t => ({ key: t.key, effortHours: t.effortHours, who: t.who ? [t.who] : [], dependsOn: t.dependsOn })))
    .map(t => [t.key, t.dependsOn]));
  for (const t of flat) t.dependsOn = clean.get(t.key) ?? [];
  return { areas };
}

export function readPeople(raw: unknown): PlanPerson[] {
  const list = Array.isArray(raw) ? raw.slice(0, 30) : [];
  const out: PlanPerson[] = [];
  for (const [i, p] of list.entries()) {
    const o = p as Record<string, unknown>;
    const key = typeof o.key === 'string' && /^[PR]\d{1,2}$/.test(o.key) ? o.key : `P${i + 1}`;
    if (out.some(x => x.key === key)) continue;
    const away = Array.isArray(o.away) ? (o.away as Record<string, unknown>[])
      .filter(a => typeof a?.from === 'string' && typeof a?.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.from as string) && /^\d{4}-\d{2}-\d{2}$/.test(a.to as string) && a.from <= a.to)
      .slice(0, 10).map(a => ({ from: a.from as string, to: a.to as string })) : [];
    out.push({ key, role: str(o.role, 80) || (key.startsWith('R') ? 'Volunteer' : 'Team member'),
      hoursPerWeek: Math.min(60, Math.max(0, Number(o.hoursPerWeek) || 0)), away,
      userId: typeof o.userId === 'string' && /^[0-9a-f-]{36}$/i.test(o.userId) ? o.userId : null });
  }
  return out;
}

export function schedulePlan(startDate: string, people: PlanPerson[], plan: Plan): SchedResult {
  const sp: SchedPerson[] = people.map(p => ({ key: p.key, hoursPerWeek: p.hoursPerWeek, away: p.away }));
  return schedule(startDate, sp, plan.areas.flatMap(a => a.tasks.map(t => ({ key: t.key, effortHours: t.effortHours, who: t.who ? [t.who] : [], dependsOn: t.dependsOn }))));
}
