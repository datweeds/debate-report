// Project Generator: works out realistic task dates from effort, people's hours and
// dependencies. Plain code (no AI), shared by the server and the browser preview, so
// the same plan always gives the same dates.
//
// Calendar: Monday to Friday. Each person can give hoursPerWeek / 5 hours on a working
// day, none on days they're away. A task takes its effort in person-hours from the
// people on it, working together; it can't start until every task it waits for has
// finished. Tasks are booked in order, so nobody is booked beyond their hours across
// tasks running side by side.

export type SchedPerson = { key: string; hoursPerWeek: number; away?: { from: string; to: string }[] };
export type SchedTask = { key: string; effortHours: number; who: string[]; dependsOn: string[] };
export type SchedResult = {
  dates: Record<string, { start: string; end: string }>;
  end: string;                                   // the last task's end (the project's end)
  load: Record<string, { hours: number; from: string | null; to: string | null }>;
  problems: string[];                            // e.g. tasks nobody can work on
};

const DAY = 86400000;
const toDay = (s: string) => Math.floor(Date.parse(`${s}T00:00:00Z`) / DAY);
const fromDay = (d: number) => new Date(d * DAY).toISOString().slice(0, 10);
const weekday = (d: number) => { const w = new Date(d * DAY).getUTCDay(); return w !== 0 && w !== 6; };
const nextWorkday = (d: number) => { while (!weekday(d)) d++; return d; };
const LIMIT_DAYS = 3 * 365;   // nothing is scheduled more than three years out

/** Tasks in an order where everything a task waits for comes first (cycles are broken). */
export function dependencyOrder(tasks: SchedTask[]): SchedTask[] {
  const byKey = new Map(tasks.map(t => [t.key, t]));
  const out: SchedTask[] = [];
  const state = new Map<string, 1 | 2>();   // 1 = visiting, 2 = done
  const visit = (t: SchedTask) => {
    if (state.get(t.key) === 2) return;
    if (state.get(t.key) === 1) return;     // a cycle: ignore this link
    state.set(t.key, 1);
    for (const k of t.dependsOn) { const d = byKey.get(k); if (d) visit(d); }
    state.set(t.key, 2);
    out.push(t);
  };
  for (const t of tasks) visit(t);
  return out;
}

/** Remove links that point at unknown tasks or make a loop. */
export function cleanDependencies(tasks: SchedTask[]): SchedTask[] {
  const keys = new Set(tasks.map(t => t.key));
  const order = dependencyOrder(tasks);
  const pos = new Map(order.map((t, i) => [t.key, i]));
  return tasks.map(t => ({ ...t, dependsOn: [...new Set(t.dependsOn)].filter(k => keys.has(k) && k !== t.key && pos.get(k)! < pos.get(t.key)!) }));
}

export function schedule(startDate: string, people: SchedPerson[], tasks: SchedTask[]): SchedResult {
  const start = nextWorkday(toDay(startDate));
  const perDay = new Map(people.map(p => [p.key, Math.max(0, p.hoursPerWeek) / 5]));
  const awayDays = new Map(people.map(p => [p.key, (p.away ?? []).map(a => [toDay(a.from), toDay(a.to)] as const)]));
  const booked = new Map<string, Map<number, number>>();   // person → day → hours
  const free = (who: string, d: number) => {
    if (!weekday(d) || (awayDays.get(who) ?? []).some(([a, b]) => d >= a && d <= b)) return 0;
    return Math.max(0, (perDay.get(who) ?? 0) - (booked.get(who)?.get(d) ?? 0));
  };
  const book = (who: string, d: number, h: number) => {
    if (!booked.has(who)) booked.set(who, new Map());
    const m = booked.get(who)!; m.set(d, (m.get(d) ?? 0) + h);
  };

  const dates: SchedResult['dates'] = {};
  const endDay = new Map<string, number>();
  const problems: string[] = [];
  const load: SchedResult['load'] = Object.fromEntries(people.map(p => [p.key, { hours: 0, from: null, to: null }]));
  let last = start;

  for (const t of dependencyOrder(cleanDependencies(tasks))) {
    // Starts the working day after everything it waits for has finished
    let earliest = start;
    for (const k of t.dependsOn) { const e = endDay.get(k); if (e != null) earliest = Math.max(earliest, e + 1); }
    earliest = nextWorkday(earliest);
    const who = t.who.filter(w => perDay.has(w) && perDay.get(w)! > 0);
    let remaining = Math.max(0, t.effortHours);
    if (remaining === 0) {                      // a milestone
      dates[t.key] = { start: fromDay(earliest), end: fromDay(earliest) };
      endDay.set(t.key, earliest); last = Math.max(last, earliest); continue;
    }
    if (!who.length) {
      problems.push(`${t.key}: nobody with hours is on this task, so it was given ${Math.ceil(remaining / 4)} working days`);
      // Unassigned: assume one person at 4 hours a day until someone is found
      let d = earliest, days = Math.max(1, Math.ceil(remaining / 4)), first = d;
      while (days > 0) { if (weekday(d)) days--; if (days > 0) d++; }
      dates[t.key] = { start: fromDay(first), end: fromDay(d) };
      endDay.set(t.key, d); last = Math.max(last, d); continue;
    }
    let d = earliest, first: number | null = null;
    while (remaining > 1e-6 && d - start < LIMIT_DAYS) {
      const avail = who.map(w => [w, free(w, d)] as const).filter(([, h]) => h > 0);
      const total = avail.reduce((s, [, h]) => s + h, 0);
      if (total > 0) {
        if (first == null) first = d;
        const take = Math.min(total, remaining);
        for (const [w, h] of avail) {
          const part = take * (h / total);
          book(w, d, part);
          load[w].hours += part;
          load[w].from = load[w].from && load[w].from! < fromDay(d) ? load[w].from : fromDay(d);
          load[w].to = load[w].to && load[w].to! > fromDay(d) ? load[w].to : fromDay(d);
        }
        remaining -= take;
      }
      if (remaining > 1e-6) d++;
    }
    if (remaining > 1e-6) problems.push(`${t.key}: couldn’t be fitted within three years`);
    dates[t.key] = { start: fromDay(first ?? earliest), end: fromDay(d) };
    endDay.set(t.key, d); last = Math.max(last, d);
  }
  for (const k of Object.keys(load)) load[k].hours = Math.round(load[k].hours * 10) / 10;
  return { dates, end: fromDay(last), load, problems };
}
