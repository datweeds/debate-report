'use client';

import { useState } from 'react';
import type { CascadeResult } from './deps';
import { fmtDate, send, Sheet } from './shared';
import type { Task } from './TaskTree';

const range = (s: string | null, e: string | null) => !s && !e ? 'no dates' : s === e || !e ? fmtDate(s) : !s ? fmtDate(e) : `${fmtDate(s)} – ${fmtDate(e)}`;

/** Ask the server what would move (a preview). Null when it can't say (e.g. not allowed). */
export async function previewMoves(base: string, body: Record<string, unknown>): Promise<CascadeResult | null> {
  const r = await fetch(`${base}/reschedule`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return r?.ok ? r.json() : null;
}

// The tasks that would move, and the ones that can't (complete), in words
export function MovesList({ r, tasks }: { r: CascadeResult; tasks: Task[] }) {
  const name = (id: string) => tasks.find(t => t.id === id)?.name ?? 'A project task';
  const own = r.moves.filter(m => !m.follows), parents = r.moves.filter(m => m.follows);
  return (
    <div className="space-y-2 text-xs">
      {own.length > 0 && (
        <ul className="divide-y divide-slate-800/60 rounded-lg border border-slate-800">
          {own.map(m => (
            <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-3 px-2.5 py-1.5">
              <span className="text-slate-200">{name(m.id)}</span>
              <span className="text-slate-400">
                <span className="line-through decoration-slate-600">{range(m.from.start, m.from.end)}</span> → <span className="text-slate-100">{range(m.to.start, m.to.end)}</span>
                <span className="ml-1.5 text-amber-300">+{m.days} day{m.days === 1 ? '' : 's'}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {parents.length > 0 && <p className="text-slate-500">Their parent tasks follow: {parents.map(m => name(m.id)).join(', ')}.</p>}
      {r.stuck.length > 0 && <p className="text-amber-300">Complete, so not moved (its dates will still clash): {r.stuck.map(name).join(', ')}.</p>}
      {r.loop && <p className="text-rose-400">The links between these tasks go round in a circle through their sub-tasks, so not everything could be settled. Check the dependencies.</p>}
    </div>
  );
}

// "Fix the clashes": push later every task whose dates break its dependencies, with a preview
export function FixClashes({ base, tasks, count, onDone }: { base: string; tasks: Task[]; count: number; onDone: () => void }) {
  const [r, setR] = useState<CascadeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function open() {
    setBusy(true); setError('');
    const p = await previewMoves(base, {});
    setBusy(false);
    if (!p) { setError('Couldn’t work out the moves'); return; }
    setR(p);
  }
  async function apply() {
    setBusy(true);
    const err = await send(`${base}/reschedule`, 'POST', { apply: true });
    setBusy(false);
    if (err) setError(err); else { setR(null); onDone(); }
  }
  return (
    <>
      <button onClick={open} disabled={busy} className="rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs text-rose-300 hover:border-rose-400 disabled:opacity-50">
        ⚠ {count} date clash{count === 1 ? '' : 'es'} · Fix
      </button>
      {error && <span className="text-xs text-rose-400">{error}</span>}
      {r && (
        <Sheet title="Fix the date clashes" onClose={() => setR(null)}>
          <div className="space-y-3">
            {r.moves.length ? (
              <>
                <p className="text-sm text-slate-300">These tasks start (or end) sooner than the tasks they depend on allow. Moving them later, keeping their length, and the tasks that wait for them:</p>
                <MovesList r={r} tasks={tasks} />
                <div className="flex gap-3">
                  <button onClick={apply} disabled={busy} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">{busy ? 'Moving…' : `Move ${r.moves.filter(m => !m.follows).length} tasks`}</button>
                  <button onClick={() => setR(null)} className="text-sm text-slate-400 hover:text-slate-200">Cancel</button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-slate-300">Nothing can be moved to fix these: the tasks that clash are complete. Change their dependencies instead.</p>
                <MovesList r={r} tasks={tasks} />
              </>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
