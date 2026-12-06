'use client';

import UpgradeInvite, { isPlanBlock, type PlanBlock } from '@/components/UpgradeInvite';

import { useEffect, useMemo, useState } from 'react';
import { schedulePlan, type PlanPerson, type PlanTask } from '@/lib/projectPlan';
import { fmtDate, Sheet } from './shared';
import type { Task } from './TaskTree';
import type { CascadeResult } from './deps';
import { MovesList, previewMoves } from './Moves';

const small = 'rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none';

// Break a project task down into sub-tasks with the AI Project Planner: a draft to
// edit (dates follow the team's hours and the links), then create them in one go.
export default function Breakdown({ base, task, tasks, team, onClose, onDone, onTeam }: {
  base: string; task: Task; tasks: Task[]; team: PlanPerson[];
  onClose: () => void; onDone: () => void; onTeam: () => void;   // onTeam: go and set up the team
}) {
  const [draft, setDraft] = useState<PlanTask[] | null>(null);
  const [start, setStart] = useState<string>(task.start_date ?? new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState<'' | 'drafting' | 'saving'>('');
  const [error, setError] = useState('');
  const [upgrade, setUpgrade] = useState<PlanBlock | null>(null);   // the Society's plan doesn't include this AI feature
  const [tooSmall, setTooSmall] = useState('');
  const [moves, setMoves] = useState<CascadeResult | null>(null);
  const [moveThem, setMoveThem] = useState(true);
  const who = (k: string | null) => {
    const p = team.find(x => x.key === k);
    return p ? `${p.role}${p.userId ? '' : ' (to find)'}` : 'Nobody yet';
  };
  const sched = useMemo(() => draft ? schedulePlan(start, team, { areas: [{ name: 'x', tasks: draft }] }) : null, [draft, start, team]);
  const ends = sched?.end ?? null;
  // If the sub-tasks run later than the task, which tasks waiting for it would move
  useEffect(() => {
    setMoves(null);
    if (!ends || !task.end_date || ends <= task.end_date) return;
    const t = setTimeout(() => { previewMoves(base, { taskId: task.id, startDate: start, endDate: ends }).then(setMoves); }, 400);
    return () => clearTimeout(t);
  }, [base, task.id, task.end_date, start, ends]);
  const set = (key: string, patch: Partial<PlanTask>) => setDraft(d => d && d.map(t => t.key === key ? { ...t, ...patch } : t));

  async function generate() {
    setBusy('drafting'); setError(''); setTooSmall(''); setUpgrade(null);
    try {
      const r = await fetch(`${base}/tasks/${task.id}/breakdown`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { if (isPlanBlock(d)) setUpgrade(d); else setError(d.error ?? 'That didn’t work'); return; }
      if (d.tooSmall) { setTooSmall(d.reason); return; }
      setStart(d.start); setDraft(d.tasks);
    } finally { setBusy(''); }
  }
  async function apply() {
    setBusy('saving'); setError('');
    try {
      const r = await fetch(`${base}/tasks/${task.id}/breakdown`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apply: true, tasks: draft, start, moveDependants: moveThem }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? 'Couldn’t add the sub-tasks'); return; }
      onDone();
    } finally { setBusy(''); }
  }

  return (
    <Sheet title={`Break down “${task.name}”`} onClose={onClose} wide>
      <div className="space-y-4">
        {!team.length ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-slate-300">
            The AI Project Planner needs to know who can work on the project, their roles and their hours.
            <button onClick={onTeam} className="ml-1 font-semibold text-blue-400 hover:underline">Set up the team</button> first.
          </div>
        ) : !draft ? (
          <>
            <p className="text-sm text-slate-400">
              The AI suggests 5 to 20 sub-tasks that together make up this task, with effort and who should do each; new.vote works out the dates
              from the team’s hours. You can edit everything before it’s added. To add sub-tasks yourself, use “+ Sub-task” instead.
            </p>
            <p className="text-[11px] text-slate-500">The AI is sent the project and task names and descriptions, and the team’s roles and hours, never names. It counts towards this Society’s AI use (Team and Network plans).</p>
            {tooSmall && <p className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300">The AI thinks this task doesn’t need breaking down: {tooSmall}</p>}
            {error && <p className="text-sm text-rose-400">{error}</p>}
            {upgrade && <UpgradeInvite block={upgrade} />}
            <button onClick={generate} disabled={!!busy} className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">
              {busy === 'drafting' ? 'Drafting sub-tasks… (up to a minute)' : '✨ Draft sub-tasks'}
            </button>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <label className="flex items-center gap-1">Start from <input type="date" value={start} onChange={e => setStart(e.target.value)} className={small} /></label>
              {ends && <span>{draft.length} sub-tasks, {fmtDate(start)} – {fmtDate(ends)}</span>}
            </div>
            {ends && task.end_date && ends > task.end_date && (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
                These take until {fmtDate(ends)}; the task now ends {fmtDate(task.end_date)}. Its dates will follow its sub-tasks, so it will end later.
              </p>
            )}
            {moves && moves.moves.some(m => !m.follows) && (
              <div className="space-y-2 rounded-lg border border-slate-800 p-3">
                <label className="flex items-center gap-2 text-xs text-slate-200">
                  <input type="checkbox" checked={moveThem} onChange={e => setMoveThem(e.target.checked)} className="accent-blue-500" />
                  Also move the tasks that wait for it, keeping their length:
                </label>
                <MovesList r={moves} tasks={tasks} />
              </div>
            )}
            {sched && sched.problems.length > 0 && <ul className="text-xs text-amber-300">{sched.problems.map(p => <li key={p}>{p}</li>)}</ul>}
            <ul className="divide-y divide-slate-800/60 rounded-xl border border-slate-800">
              {draft.map(t => {
                const d = sched?.dates[t.key];
                return (
                  <li key={t.key} className="space-y-1 px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-7 text-[10px] font-semibold text-slate-500">{t.key}</span>
                      <input value={t.name} onChange={e => set(t.key, { name: e.target.value })} maxLength={200} className={`${small} min-w-[12rem] flex-1`} />
                      <label className="flex items-center gap-1 text-xs text-slate-400">
                        <input type="number" min={0} max={400} step={0.5} value={t.effortHours} onChange={e => set(t.key, { effortHours: Math.max(0, Number(e.target.value)) })} className={`${small} w-16`} />h
                      </label>
                      <select value={t.who ?? ''} onChange={e => set(t.key, { who: e.target.value || null })} className={`${small} max-w-[12rem]`}>
                        <option value="">Nobody yet</option>
                        {team.map(p => <option key={p.key} value={p.key}>{who(p.key)}</option>)}
                      </select>
                      <span className="whitespace-nowrap text-xs text-slate-400">{d ? (d.start === d.end ? fmtDate(d.start) : `${fmtDate(d.start)} – ${fmtDate(d.end)}`) : ''}</span>
                      <button onClick={() => setDraft(ds => ds && ds.filter(x => x.key !== t.key).map(x => ({ ...x, dependsOn: x.dependsOn.filter(k => k !== t.key) })))} className="text-xs text-slate-500 hover:text-rose-400" aria-label="Remove">✕</button>
                    </div>
                    {(t.description || t.dependsOn.length > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5 pl-9 text-[11px] text-slate-500">
                        {t.description && <span className="mr-2">{t.description}</span>}
                        {t.dependsOn.map(k => (
                          <span key={k} className="flex items-center gap-1 rounded border border-slate-700 px-1.5">after {k}
                            <button onClick={() => set(t.key, { dependsOn: t.dependsOn.filter(x => x !== k) })} className="hover:text-rose-400" aria-label={`Remove link to ${k}`}>✕</button>
                          </span>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <button onClick={() => setDraft(ds => { if (!ds) return ds; let i = 1; while (ds.some(x => x.key === `N${i}`)) i++; return [...ds, { key: `N${i}`, name: 'New sub-task', description: '', effortHours: 2, who: null, dependsOn: [] }]; })}
              className="text-xs font-semibold text-blue-400 hover:text-blue-300">+ Add a sub-task</button>
            {error && <p className="text-sm text-rose-400">{error}</p>}
            {upgrade && <UpgradeInvite block={upgrade} />}
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={apply} disabled={!!busy || !draft.length} className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-40">
                {busy === 'saving' ? 'Adding…' : `Add ${draft.length} sub-tasks`}
              </button>
              <button onClick={generate} disabled={!!busy} className="text-sm text-slate-400 hover:text-slate-200">{busy === 'drafting' ? 'Drafting…' : 'Draft again'}</button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
