'use client';

import { useMemo, useRef, useState } from 'react';
import { allIn, depProblems, depSummary, flatten, isOverdue, sections, type Task, type TaskGroup, type TreeNode } from './TaskTree';
import { addDays, depProblem, type CascadeResult } from './deps';
import { MovesList, previewMoves } from './Moves';
import { send, Sheet } from './shared';
import { slip, slipText, TASK_STATUS, todayKey, type Baseline } from './shared';

const DAY = 86400000;
const toDay = (d: string) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY);
const fromDay = (n: number) => new Date(n * DAY);
const ROW = 32;   // px: each row is h-8

// A bar's first and last day, or null when the task has no dates
function span(t: Task): { s: number; e: number } | null {
  const s = t.start_date ? toDay(t.start_date) : null;
  const e = t.end_date ? toDay(t.end_date) : t.due_date ? toDay(t.due_date) : null;
  const a = s ?? e, b = e ?? s;
  return a == null || b == null ? null : { s: Math.min(a, b), e: Math.max(a, b) };
}

// The chart's rows: group headers (when the project has groups) and tasks
type Row =
  | { kind: 'group'; key: string; name: string; tasks: TreeNode[]; shut: boolean }
  | { kind: 'task'; key: string; t: TreeNode; grouped: boolean };

// A simple Gantt chart: one row per task (indented by level), a bar from start
// to end, ◆ at the due date, a line for today, and an arrow from each task to
// the tasks that depend on it (red when the dates clash). Task Groups get a
// header row with a bar spanning their tasks, and collapse to just that row.
// Scrolls sideways on phones.
export default function Gantt({ tasks, groups, projectStart, projectEnd, onOpen, baseline, base, canEdit, onChanged }: {
  tasks: Task[]; groups: TaskGroup[]; projectStart: string | null; projectEnd: string | null; onOpen?: (id: string) => void;
  baseline?: Baseline | null;   // drawn as a thin grey bar under each task
  base?: string; canEdit?: boolean; onChanged?: () => void;   // drag bars to move tasks (the Project Manager)
}) {
  // Dragging: a bar moves the task; its right edge moves the end. Parents follow their sub-tasks, so don't drag.
  const [drag, setDrag] = useState<{ id: string; mode: 'move' | 'end'; x0: number; dx: number } | null>(null);
  const dragged = useRef(false);
  const [pending, setPending] = useState<{ t: Task; body: Record<string, string | null>; r: CascadeResult | null } | null>(null);
  const [dragError, setDragError] = useState('');
  const [saving, setSaving] = useState(false);
  const parents = useMemo(() => new Set(tasks.map(t => t.parent_id).filter(Boolean) as string[]), [tasks]);
  const draggable = (t: Task) => !!canEdit && !!base && !parents.has(t.id);
  async function dropped(t: Task, mode: 'move' | 'end', days: number) {
    if (!days || !base) return;
    const sh = (d: string | null) => d ? addDays(d, days) : d;
    const start = t.start_date, end = t.end_date ?? t.due_date ?? t.start_date;
    const body: Record<string, string | null> = t.is_milestone
      ? (() => { const d = sh(t.due_date ?? end ?? start); return { startDate: d, endDate: d, dueDate: d }; })()
      : mode === 'move'
        ? { startDate: sh(start), endDate: sh(t.end_date), dueDate: t.due_date && t.due_date === t.end_date ? sh(t.due_date) : t.due_date }
        : { startDate: start, endDate: (() => { const e = sh(end)!; return start && e < start ? start : e; })(), dueDate: t.due_date && t.due_date === t.end_date ? (() => { const e = sh(end)!; return start && e < start ? start : e; })() : t.due_date };
    setDragError('');
    const r = await previewMoves(base, { taskId: t.id, ...body });
    if (r && (r.moves.some(m => !m.follows) || r.stuck.length || r.loop)) { setPending({ t, body, r }); return; }
    await save(t, body, false);
  }
  async function save(t: Task, body: Record<string, string | null>, moveDependants: boolean) {
    if (!base) return;
    setSaving(true);
    const err = await send(`${base}/tasks/${t.id}`, 'PATCH', { ...body, moveDependants });
    setSaving(false);
    setPending(null);
    if (err) setDragError(err); else onChanged?.();
  }
  const start = (e: React.PointerEvent, t: Task, mode: 'move' | 'end') => {
    if (!draggable(t) || e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragged.current = false;
    setDrag({ id: t.id, mode, x0: e.clientX, dx: 0 });
  };
  const moveBy = (e: React.PointerEvent) => { if (drag) { if (Math.abs(e.clientX - drag.x0) > 3) dragged.current = true; setDrag({ ...drag, dx: e.clientX - drag.x0 }); } };
  const [shut, setShut] = useState<Set<string>>(new Set());
  const toggle = (key: string) => setShut(s => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  // Each task's row, or its group's row when the group is collapsed
  const { rows, rowOf } = useMemo(() => {
    const rows: Row[] = [];
    const rowOf = new Map<string, number>();
    for (const sec of sections(tasks, groups)) {
      const all = allIn(sec.roots);
      if (groups.length) {
        const key = `g:${sec.group?.id ?? 'none'}`, closed = shut.has(key);
        rows.push({ kind: 'group', key, name: sec.group?.name ?? 'Ungrouped', tasks: all, shut: closed });
        if (closed) { for (const t of all) rowOf.set(t.id, rows.length - 1); continue; }
      }
      for (const t of flatten(sec.roots)) { rows.push({ kind: 'task', key: t.id, t, grouped: groups.length > 0 }); rowOf.set(t.id, rows.length - 1); }
    }
    return { rows, rowOf };
  }, [tasks, groups, shut]);
  const byId = useMemo(() => new Map(tasks.map(t => [t.id, t])), [tasks]);

  const range = useMemo(() => {
    const days: number[] = [];
    for (const t of tasks) for (const d of [t.start_date, t.end_date, t.due_date]) if (d) days.push(toDay(d));
    for (const d of [projectStart, projectEnd]) if (d) days.push(toDay(d));
    for (const b of Object.values(baseline?.tasks ?? {})) for (const d of [b.s, b.e]) if (d) days.push(toDay(d));
    if (!days.length) return null;
    const today = toDay(todayKey());
    const start = Math.min(...days) - 3, end = Math.max(...days, Math.min(today, Math.max(...days) + 14)) + 3;
    const span = end - start + 1;
    // Wider days for short projects, narrower for long ones
    const px = span <= 45 ? 26 : span <= 120 ? 12 : span <= 365 ? 5 : 2.5;
    return { start, end, span, px, today };
  }, [tasks, projectStart, projectEnd, baseline]);

  if (!tasks.length) return <div className="rounded-2xl border border-slate-800 bg-dr-card p-10 text-center text-sm text-slate-500">No project tasks yet.</div>;
  if (!range) return <div className="rounded-2xl border border-slate-800 bg-dr-card p-10 text-center text-sm text-slate-500">Give project tasks start, end or due dates to see them on the chart.</div>;

  const width = range.span * range.px;
  const x = (day: number) => (day - range.start) * range.px;

  // Dependency arrows: from the other task's end ('finish') or start ('start')
  // to this task's start (finish-to-finish: end to end), with elbows that go round when they must
  // (a task in a collapsed group is drawn from or to its group's row)
  const arrows = tasks.flatMap(t => (t.dependencies ?? []).flatMap(d => {
    const other = byId.get(d.task_id), i = rowOf.get(t.id), j = rowOf.get(d.task_id);
    const to = span(t), from = other ? span(other) : null;
    if (!other || i == null || j == null || i === j || !to || !from) return [];
    const x1 = d.kind === 'start' ? x(from.s) : x(from.e) + range.px, y1 = j * ROW + ROW / 2;
    const y2 = i * ROW + ROW / 2;
    const gap = 6;
    const bad = !!depProblem(t, other, d.kind, d.lag ?? 0);
    if (d.kind === 'finish_finish') {
      // End to end: out to the right of both, then back to this task's end
      const x2 = x(to.e) + range.px, right = Math.max(x1, x2) + gap;
      return [{ key: `${t.id}-${d.task_id}`, path: `M${x1},${y1} H${right} V${y2} H${x2 + 1}`, bad }];
    }
    const x2 = x(to.s);
    const path = x2 - gap >= x1 + gap
      ? `M${x1},${y1} H${x1 + gap} V${y2} H${x2 - 1}`
      : `M${x1},${y1} H${x1 + gap} V${y2 + (y2 > y1 ? -ROW / 2 : ROW / 2)} H${x2 - gap} V${y2} H${x2 - 1}`;
    return [{ key: `${t.id}-${d.task_id}`, path, bad }];
  }));

  // Month labels across the top, and a tick at each month / week start
  const months: { left: number; label: string }[] = [];
  const weeks: number[] = [];
  for (let d = range.start; d <= range.end; d++) {
    const date = fromDay(d);
    // Label each month; label the partial first month only if there's room before the next
    const daysLeftInMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)).getTime() / DAY - d;
    if (date.getUTCDate() === 1 || (d === range.start && daysLeftInMonth * range.px >= 70)) {
      months.push({ left: x(d), label: date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) });
    }
    if (date.getUTCDay() === 1 && range.px >= 5) weeks.push(x(d));
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-dr-card">
      <div className="flex">
        {/* Task names (fixed) */}
        <div className="w-36 sm:w-60 flex-shrink-0 border-r border-slate-800">
          <div className="h-9 border-b border-slate-800 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Project task</div>
          {rows.map(r => r.kind === 'group' ? (
            <button key={r.key} onClick={() => toggle(r.key)} title={r.shut ? `Show the project tasks in ${r.name}` : `Collapse ${r.name}`}
              className="flex h-8 w-full items-center gap-1.5 border-b border-slate-800/50 bg-slate-800/40 px-3 text-left text-xs font-semibold text-slate-100 hover:bg-slate-800/70">
              <span className="w-3 text-slate-400">{r.shut ? '▸' : '▾'}</span>
              <span className="truncate">{r.name}</span>
              <span className="ml-auto flex-shrink-0 text-[10px] font-normal text-slate-500">{r.tasks.length}</span>
            </button>
          ) : (
            <button key={r.key} onClick={() => onOpen?.(r.t.id)} title={r.t.name}
              className="block h-8 w-full truncate border-b border-slate-800/50 px-3 text-left text-xs text-slate-200 hover:bg-slate-800/40"
              style={{ paddingLeft: `${0.75 + (r.t.depth + (r.grouped ? 1 : 0)) * 0.9}rem` }}>
              {r.t.name}
            </button>
          ))}
        </div>
        {/* Timeline (scrolls) */}
        <div className="flex-1 overflow-x-auto">
          <div className="relative" style={{ width }}>
            <div className="relative h-9 border-b border-slate-800">
              {months.map(m => <span key={m.left} className="absolute top-2 whitespace-nowrap pl-1 text-[11px] text-slate-400" style={{ left: m.left }}>{m.label}</span>)}
            </div>
            <div className="relative">
              {weeks.map(w => <div key={w} className="absolute top-0 bottom-0 border-l border-slate-800/60" style={{ left: w }} />)}
              {months.map(m => <div key={`m${m.left}`} className="absolute top-0 bottom-0 border-l border-slate-700" style={{ left: m.left }} />)}
              {range.today >= range.start && range.today <= range.end && (
                <div className="absolute top-0 bottom-0 z-10 border-l-2 border-rose-500/70" style={{ left: x(range.today) }} title="Today" />
              )}
              {rows.map(r => {
                if (r.kind === 'group') {
                  // A bracket from the group's first day to its last
                  const spans = r.tasks.map(span).filter(Boolean) as { s: number; e: number }[];
                  const done = r.tasks.filter(t => t.status === 'complete').length;
                  if (!spans.length) return <div key={r.key} className="h-8 border-b border-slate-800/50 bg-slate-800/20" />;
                  const gs = Math.min(...spans.map(p => p.s)), ge = Math.max(...spans.map(p => p.e));
                  const w = (ge - gs + 1) * range.px;
                  return (
                    <div key={r.key} className="relative h-8 border-b border-slate-800/50 bg-slate-800/20">
                      <button onClick={() => toggle(r.key)} title={`${r.name}: ${done}/${r.tasks.length} complete`}
                        className="absolute top-2.5 h-3 overflow-hidden rounded-sm bg-slate-500/50 hover:brightness-125" style={{ left: x(gs), width: w }}>
                        <span className="block h-full bg-emerald-500/70" style={{ width: `${r.tasks.length ? (done / r.tasks.length) * 100 : 0}%` }} />
                      </button>
                      <span className="pointer-events-none absolute top-2 h-4 border-l-2 border-slate-300" style={{ left: x(gs) }} />
                      <span className="pointer-events-none absolute top-2 h-4 border-r-2 border-slate-300" style={{ left: x(gs) + w - 2 }} />
                    </div>
                  );
                }
                const t = r.t;
                const problems = depProblems(t, byId);
                const s = t.start_date ? toDay(t.start_date) : null;
                const e = t.end_date ? toDay(t.end_date) : t.due_date ? toDay(t.due_date) : null;
                const due = t.due_date ? toDay(t.due_date) : null;
                const barStart = s ?? e;
                const barEnd = e ?? s;
                const was = baseline?.tasks[t.id];
                const ws = was ? (was.s ?? was.e ?? was.d) : null, we = was ? (was.e ?? was.d ?? was.s) : null;
                const moved = slip(baseline, t);
                const live = drag?.id === t.id ? Math.round(drag.dx / range.px) : 0;
                const shiftL = drag?.id === t.id && drag.mode === 'move' ? live : 0, growR = drag?.id === t.id && drag.mode === 'end' ? live : 0;
                const finish = (e: React.PointerEvent) => {
                  if (drag?.id !== t.id) return;
                  const d = drag; setDrag(null);
                  if (dragged.current) void dropped(t, d.mode, Math.round((e.clientX - d.x0) / range.px));
                };
                const canDrag = draggable(t);
                return (
                  <div key={r.key} className="relative h-8 border-b border-slate-800/50">
                    {ws && we && (
                      <span className="pointer-events-none absolute top-[26px] h-1 rounded-sm bg-slate-400/50"
                        style={{ left: x(toDay(ws)), width: Math.max(range.px, (toDay(we) - toDay(ws) + 1) * range.px) }} />
                    )}
                    {t.is_milestone && (barStart ?? due) != null && (
                      <button onClick={() => { if (dragged.current) { dragged.current = false; return; } onOpen?.(t.id); }} title={`Milestone: ${t.name}${canDrag ? ' (drag to move)' : ''}`}
                        onPointerDown={e => start(e, t, 'move')} onPointerMove={moveBy} onPointerUp={finish} onPointerCancel={() => setDrag(null)}
                        className={`absolute top-1 text-base leading-none ${t.status === 'complete' ? 'text-emerald-400' : t.status === 'cancelled' ? 'text-slate-500' : 'text-violet-300'} hover:brightness-125 ${canDrag ? 'cursor-grab touch-none' : ''}`}
                        style={{ left: x((due ?? barStart)!) + (shiftL || growR) * range.px + range.px / 2 - 6 }}>◆</button>
                    )}
                    {!t.is_milestone && barStart != null && barEnd != null && (
                      <button onClick={() => { if (dragged.current) { dragged.current = false; return; } onOpen?.(t.id); }}
                        onPointerDown={e => start(e, t, 'move')} onPointerMove={moveBy} onPointerUp={finish} onPointerCancel={() => setDrag(null)}
                        title={[`${t.name}: ${TASK_STATUS[t.status].label}`, canDrag ? 'Drag to move it; drag its right edge to change its end' : '',
                          t.dependencies?.length ? depSummary(t, byId) : '',
                          problems.length ? `⚠ Dates clash: ${problems.join('; ')}` : '',
                          typeof moved === 'number' ? `Baseline: ${slipText(moved)}` : moved === 'new' ? 'Added since the baseline' : ''].filter(Boolean).join('\n')}
                        className={`absolute top-2 h-4 rounded ${TASK_STATUS[t.status].bar} ${t.depth > 0 ? 'opacity-80' : ''} ${problems.length ? 'ring-2 ring-rose-500' : ''} ${drag?.id === t.id ? 'ring-2 ring-blue-400' : ''} hover:brightness-125 ${canDrag ? 'cursor-grab touch-none' : ''}`}
                        style={{ left: x(Math.min(barStart, barEnd)) + shiftL * range.px, width: Math.max(range.px, (Math.abs(barEnd - barStart) + 1 + growR) * range.px) }}>
                        {canDrag && <span onPointerDown={e => start(e, t, 'end')} onPointerMove={e => { e.stopPropagation(); moveBy(e); }} onPointerUp={e => { e.stopPropagation(); finish(e); }}
                          className="absolute -right-1 top-0 h-full w-2.5 cursor-ew-resize touch-none rounded-r bg-white/0 hover:bg-white/30" aria-hidden="true" />}
                      </button>
                    )}
                    {due != null && !t.is_milestone && (
                      <span className={`absolute top-1 text-sm leading-none ${isOverdue(t) ? 'text-rose-400' : 'text-amber-300'}`}
                        style={{ left: x(due) + range.px / 2 - 5 }} title={`Due ${t.due_date}`}>◆</span>
                    )}
                  </div>
                );
              })}
              {arrows.length > 0 && (
                <svg className="pointer-events-none absolute left-0 top-0 z-20" width={width} height={rows.length * ROW} aria-hidden="true">
                  <defs>
                    {['ok', 'bad'].map(k => (
                      <marker key={k} id={`gantt-arrow-${k}`} viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto">
                        <path d="M0,0 L6,3 L0,6 z" className={k === 'bad' ? 'fill-rose-500' : 'fill-slate-300'} />
                      </marker>
                    ))}
                  </defs>
                  {arrows.map(a => (
                    <path key={a.key} d={a.path} fill="none" strokeWidth={1.5} strokeDasharray={a.bad ? '4 3' : undefined}
                      className={a.bad ? 'stroke-rose-500' : 'stroke-slate-300/80'} markerEnd={`url(#gantt-arrow-${a.bad ? 'bad' : 'ok'})`} />
                  ))}
                </svg>
              )}
            </div>
          </div>
        </div>
      </div>
      {(dragError || (canEdit && base)) && (
        <p className={`border-t border-slate-800 px-3 py-1.5 text-[11px] ${dragError ? 'text-rose-400' : 'text-slate-500'} print:hidden`}>
          {dragError || 'Drag a bar to move a task, or its right edge to change when it ends. Tasks with sub-tasks follow them.'}
        </p>
      )}
      {pending && (
        <Sheet title={`Move “${pending.t.name}”`} onClose={() => setPending(null)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-300">{pending.r?.moves.some(m => !m.follows) ? 'Tasks that wait for this one would start too soon. Move them later too (keeping their length)?' : 'These dates affect tasks that wait for this one.'}</p>
            {pending.r && <MovesList r={pending.r} tasks={tasks} />}
            <div className="flex flex-wrap gap-3">
              {pending.r?.moves.some(m => !m.follows) && <button onClick={() => save(pending.t, pending.body, true)} disabled={saving} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">{saving ? 'Saving…' : 'Move them too'}</button>}
              <button onClick={() => save(pending.t, pending.body, false)} disabled={saving} className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:border-slate-500 disabled:opacity-40">Just this task</button>
              <button onClick={() => setPending(null)} className="text-sm text-slate-400 hover:text-slate-200">Cancel</button>
            </div>
          </div>
        </Sheet>
      )}
      <div className="flex flex-wrap gap-4 border-t border-slate-800 px-3 py-2 text-[11px] text-slate-400">
        {Object.values(TASK_STATUS).map(s => <span key={s.label} className="flex items-center gap-1.5"><span className={`h-2.5 w-4 rounded ${s.bar}`} />{s.label}</span>)}
        <span className="flex items-center gap-1.5"><span className="text-amber-300">◆</span>Due date</span>
        <span className="flex items-center gap-1.5"><span className="text-violet-300">◆</span>Milestone</span>
        <span className="flex items-center gap-1.5"><span className="h-3 border-l-2 border-rose-500" />Today</span>
        {baseline && <span className="flex items-center gap-1.5"><span className="h-1 w-4 rounded-sm bg-slate-400/50" />Baseline ({new Date(baseline.saved_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })})</span>}
        <span className="flex items-center gap-1.5"><span className="text-slate-300">→</span>Depends on</span>
        <span className="flex items-center gap-1.5"><span className="text-rose-400">⇢</span>Dates clash</span>
        {groups.length > 0 && <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-slate-500/50"><span className="block h-full w-1/2 bg-emerald-500/70" /></span>Group (share complete)</span>}
      </div>
    </div>
  );
}
