// Task dependencies: the date rules, shared by the browser and the server.
//
// A task depends on another task in one of three ways:
//   'finish'         it can't start until the other has finished (the usual case)
//   'start'          it can't start before the other has started
//   'finish_finish'  it can't finish before the other has finished
// Each can have a lag in working days (Monday to Friday): 2 = two working days
// later, -1 = a working day earlier (a lead). With no lag, a task may start on
// the day the other finishes. Dates are 'YYYY-MM-DD', so they compare as strings.

export type DepKind = 'finish' | 'start' | 'finish_finish';
export type Dep = { task_id: string; kind: DepKind; lag?: number };
export const DEP_KINDS: DepKind[] = ['finish', 'start', 'finish_finish'];
export const DEP_LABEL: Record<DepKind, string> = { finish: 'finishes', start: 'starts', finish_finish: 'finishes' };
// The choice in the task form: "[this task] … [the other task]"
export const DEP_OPTION: Record<DepKind, string> = {
  finish: 'Starts after it finishes', start: 'Starts once it starts', finish_finish: 'Ends after it finishes',
};
export const LAG_MAX = 365;
// Whether a dependency limits the task's end (rather than its start)
export const limitsEnd = (k: DepKind) => k === 'finish_finish';

type Dated = { id: string; name: string; start_date: string | null; end_date: string | null; due_date: string | null };

// When a task begins (start, or failing that its end or due date)
export const beginsOf = (t: Dated) => t.start_date ?? t.end_date ?? t.due_date;
// When a task ends (end, or failing that its due date or start)
export const endsOf = (t: Dated) => t.end_date ?? t.due_date ?? t.start_date;

const DAY = 86400000;
const isWorkday = (d: number) => { const w = new Date(d * DAY).getUTCDay(); return w !== 0 && w !== 6; };
/** A date moved by n working days (Monday to Friday); n = 0 leaves it as it is. */
export function addWorkdays(date: string, n: number): string {
  if (!n) return date;
  let d = Math.round(Date.parse(`${date}T00:00:00Z`) / DAY);
  const step = n > 0 ? 1 : -1;
  for (let left = Math.abs(n); left > 0;) { d += step; if (isWorkday(d)) left--; }
  return new Date(d * DAY).toISOString().slice(0, 10);
}
/** A date moved by n calendar days. */
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** How many working days to move `from` so it lands on or after `to` (to > from). */
export function workdaysBetween(from: string, to: string): number {
  let n = 0;
  while (addWorkdays(from, n) < to) n++;
  return n;
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

// The earliest date the task may begin (or, for finish-to-finish, end) under one
// dependency (null = no date to go on)
export const earliestFor = (other: Dated, kind: DepKind, lag = 0) => {
  const base = kind === 'start' ? beginsOf(other) : endsOf(other);
  return base ? addWorkdays(base, lag) : null;
};

/** "2 working days after", "1 working day before", "after" */
export function lagWords(lag = 0): string {
  if (!lag) return 'after';
  const n = Math.abs(lag);
  return `${n} working day${n === 1 ? '' : 's'} ${lag > 0 ? 'after' : 'before'}`;
}
/** "starts 2 working days after “Book the hall” finishes" */
export function depWords(kind: DepKind, lag: number | undefined, otherName: string): string {
  return `${limitsEnd(kind) ? 'ends' : 'starts'} ${kind === 'start' && !lag ? 'once' : lagWords(lag)} “${otherName}” ${DEP_LABEL[kind]}`;
}

const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** The dependency's problem, in words, or null if the dates agree (or aren't set). */
export function depProblem(task: Dated, other: Dated, kind: DepKind, lag = 0): string | null {
  const mine = limitsEnd(kind) ? endsOf(task) : beginsOf(task), earliest = earliestFor(other, kind, lag);
  if (!mine || !earliest || mine >= earliest) return null;
  return `${limitsEnd(kind) ? 'ends' : 'starts'} too soon: it ${depWords(kind, lag, other.name)} (${fmt(earliest)} at the soonest)`;
}

/** The latest date a task's dependencies allow it to start, or null. */
export function earliestStart(deps: Dep[], byId: Map<string, Dated>): string | null {
  return latest(deps.filter(d => !limitsEnd(d.kind)), byId);
}
/** The earliest date its finish-to-finish dependencies allow it to end, or null. */
export function earliestEnd(deps: Dep[], byId: Map<string, Dated>): string | null {
  return latest(deps.filter(d => limitsEnd(d.kind)), byId);
}
function latest(deps: Dep[], byId: Map<string, Dated>): string | null {
  let out: string | null = null;
  for (const d of deps) {
    const other = byId.get(d.task_id);
    const e = other ? earliestFor(other, d.kind, d.lag ?? 0) : null;
    if (e && (!out || e > out)) out = e;
  }
  return out;
}

/**
 * Would making `taskId` depend on `deps` create a loop? `edges` is every
 * existing dependency (task → what it depends on), excluding taskId's own.
 */
export function makesLoop(taskId: string, deps: string[], edges: Map<string, string[]>): boolean {
  const seen = new Set<string>();
  const stack = [...deps];
  while (stack.length) {
    const n = stack.pop()!;
    if (n === taskId) return true;
    if (seen.has(n)) continue;
    seen.add(n);
    stack.push(...(edges.get(n) ?? []));
  }
  return false;
}

/** A task's own ancestors and descendants: not allowed as dependencies. */
export function family(taskId: string, tasks: { id: string; parent_id: string | null }[]): Set<string> {
  const parent = new Map(tasks.map(t => [t.id, t.parent_id]));
  const out = new Set<string>([taskId]);
  for (let p = parent.get(taskId) ?? null; p; p = parent.get(p) ?? null) out.add(p);
  const children = new Map<string, string[]>();
  for (const t of tasks) if (t.parent_id) children.set(t.parent_id, [...(children.get(t.parent_id) ?? []), t.id]);
  const stack = [...(children.get(taskId) ?? [])];
  while (stack.length) { const c = stack.pop()!; out.add(c); stack.push(...(children.get(c) ?? [])); }
  return out;
}

// ── Moving the tasks that wait ───────────────────────────────────────────────

export type CascadeTask = Dated & { parent_id: string | null; status: string };
export type CascadeDep = { task_id: string; depends_on: string; kind: DepKind; lag: number };
export type Move = { id: string; from: { start: string | null; end: string | null }; to: { start: string | null; end: string | null; due: string | null }; days: number; follows: boolean };
export type CascadeResult = { moves: Move[]; stuck: string[]; loop: boolean };

/**
 * Push later every task whose dependencies its dates now break, and the tasks
 * that wait for those, and so on. `changed` gives a task's new dates (or null to
 * fix every clash in the project). Only tasks downstream of a change move, never
 * earlier, by whole working days (so they keep their length); a parent task moves all its
 * sub-tasks; parents follow their sub-tasks. Complete tasks never move: they
 * come back in `stuck`. Pure, so the preview and the save agree.
 */
export function cascade(tasks: CascadeTask[], deps: CascadeDep[],
  changed: { id: string; start_date: string | null; end_date: string | null; due_date: string | null } | null): CascadeResult {
  const orig = new Map(tasks.map(t => [t.id, t]));
  const cur = new Map(tasks.map(t => [t.id, { ...t }]));
  const kids = new Map<string, string[]>();
  for (const t of tasks) if (t.parent_id) kids.set(t.parent_id, [...(kids.get(t.parent_id) ?? []), t.id]);
  const ancestors = (id: string) => { const out: string[] = []; for (let p = orig.get(id)?.parent_id ?? null; p; p = orig.get(p)?.parent_id ?? null) out.push(p); return out; };
  const descendants = (id: string) => { const out: string[] = []; const st = [...(kids.get(id) ?? [])]; while (st.length) { const c = st.pop()!; out.push(c); st.push(...(kids.get(c) ?? [])); } return out; };
  const min = (xs: (string | null)[]) => xs.filter(Boolean).sort()[0] ?? null;
  const max = (xs: (string | null)[]) => xs.filter(Boolean).sort().pop() ?? null;
  const rollUp = (id: string) => {
    for (const p of ancestors(id)) {
      const cs = (kids.get(p) ?? []).map(k => cur.get(k)!);
      const t = cur.get(p)!;
      t.start_date = min(cs.map(c => c.start_date ?? c.end_date ?? c.due_date));
      t.end_date = max(cs.map(c => c.end_date ?? c.due_date ?? c.start_date));
      t.due_date = max(cs.map(c => c.due_date ?? c.end_date));
    }
  };
  // Moved n working days later, so it keeps its working days and stays off weekends
  const shift = (t: CascadeTask, n: number) => {
    if (t.start_date) t.start_date = addWorkdays(t.start_date, n);
    if (t.end_date) t.end_date = addWorkdays(t.end_date, n);
    if (t.due_date) t.due_date = addWorkdays(t.due_date, n);
  };

  // What has moved so far: only their dependants may be pushed
  const moved = new Set<string>(changed ? [] : tasks.map(t => t.id));
  const fixed = new Set<string>();
  if (changed) {
    const t = cur.get(changed.id);
    if (t) {
      Object.assign(t, { start_date: changed.start_date, end_date: changed.end_date, due_date: changed.due_date });
      rollUp(t.id);
      for (const id of [t.id, ...ancestors(t.id)]) { moved.add(id); fixed.add(id); }
    }
  }
  const stuck = new Set<string>();
  const byTask = deps.filter(d => cur.has(d.task_id) && cur.has(d.depends_on));
  let loop = false;
  for (let round = 0, again = true; again; round++) {
    if (round > tasks.length * 4 + 20) { loop = true; break; }
    again = false;
    for (const d of byTask) {
      if (!moved.has(d.depends_on)) continue;
      const t = cur.get(d.task_id)!, other = cur.get(d.depends_on)!;
      const mine = limitsEnd(d.kind) ? endsOf(t) : beginsOf(t), earliest = earliestFor(other, d.kind, d.lag);
      if (!mine || !earliest || mine >= earliest) continue;
      if (fixed.has(t.id)) continue;   // the task being edited stays where it was put
      const group = [t.id, ...descendants(t.id)];
      if (group.some(id => ['complete', 'cancelled'].includes(cur.get(id)!.status))) { stuck.add(t.id); continue; }
      const n = workdaysBetween(mine, earliest);
      for (const id of group) { shift(cur.get(id)!, n); moved.add(id); }
      for (const id of group) rollUp(id);
      for (const a of ancestors(t.id)) moved.add(a);
      again = true;
    }
  }
  const moves: Move[] = [];
  for (const [id, t] of cur) {
    const o = orig.get(id)!;
    if (changed && id === changed.id) continue;
    if (t.start_date === o.start_date && t.end_date === o.end_date && t.due_date === o.due_date) continue;
    const a = beginsOf(o), b = beginsOf(t);
    moves.push({ id, from: { start: o.start_date, end: o.end_date }, to: { start: t.start_date, end: t.end_date, due: t.due_date },
      days: a && b ? daysBetween(a, b) : 0, follows: kids.has(id) });
  }
  // Earliest-starting first, so the list reads like the plan
  moves.sort((x, y) => (x.to.start ?? '').localeCompare(y.to.start ?? ''));
  return { moves, stuck: [...stuck], loop };
}

/** New dates for each moved task (for saving). */
export const moveDates = (r: CascadeResult) =>
  r.moves.filter(m => !m.follows).map(m => ({ id: m.id, start_date: m.to.start, end_date: m.to.end, due_date: m.to.due }));
