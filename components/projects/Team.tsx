'use client';

import { useEffect, useState } from 'react';
import type { PlanPerson } from '@/lib/projectPlan';
import { fmtDate, send, type Member } from './shared';

const small = 'rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none';
type Workload = {
  weeks: string[];
  people: { key: string; role: string; hoursPerWeek: number; userId: string | null; name: string | null; unestimated: number; weeks: { here: number; elsewhere: number }[] }[];
};

// The project's team (who, role, hours a week, time away) and their workload week by week
export default function Team({ societyId, base, team, canManage, sealed, onChanged }: {
  societyId: number; base: string; team: PlanPerson[]; canManage: boolean; sealed: boolean; onChanged: () => void;
}) {
  const [rows, setRows] = useState<PlanPerson[]>(team);
  const [members, setMembers] = useState<Member[]>([]);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [load, setLoad] = useState<Workload | null>(null);
  useEffect(() => setRows(team), [team]);
  useEffect(() => {
    fetch(`/api/societies/${societyId}/members`).then(r => r.ok ? r.json() : null).then(d => setMembers(d?.members ?? [])).catch(() => {});
  }, [societyId]);
  useEffect(() => {
    if (sealed) return;
    fetch(`${base}/workload`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(setLoad).catch(() => {});
  }, [base, team, sealed]);

  if (sealed) return <p className="rounded-2xl border border-slate-800 bg-dr-card p-6 text-sm text-slate-400">A sealed project doesn’t keep a team list: new.vote can’t read it, so it can’t plan around it.</p>;
  const nameOf = (uid?: string | null) => { const m = members.find(x => x.id === uid); return m ? (m.name ? `${m.name} (@${m.handle})` : `@${m.handle}`) : ''; };
  const nextKey = (p: 'P' | 'R') => { let i = 1; while (rows.some(r => r.key === `${p}${i}`)) i++; return `${p}${i}`; };
  const setRow = (key: string, patch: Partial<PlanPerson>) => setRows(rs => rs.map(r => r.key === key ? { ...r, ...patch } : r));

  async function save() {
    setError('');
    if (rows.some(r => r.key.startsWith('P') && !r.userId)) { setError('Choose a member for each person, or remove the row'); return; }
    const err = await send(base, 'PATCH', { team: rows });
    if (err) setError(err); else { setEditing(false); onChanged(); }
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-2xl border border-slate-800 bg-dr-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-200">Team</h3>
            <p className="text-xs text-slate-500">Who can work on this project, their role and the hours a week they can give. The AI Project Planner and the workload below use it.</p>
          </div>
          {canManage && !editing && <button onClick={() => setEditing(true)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500">{rows.length ? 'Edit team' : 'Set up the team'}</button>}
        </div>
        {!editing ? (
          rows.length ? (
            <ul className="divide-y divide-slate-800/60 text-sm">
              {rows.map(r => (
                <li key={r.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className={r.userId ? 'text-slate-200' : 'text-amber-300'}>{r.userId ? nameOf(r.userId) || 'A member' : 'Role to fill'}</span>
                  <span className="text-slate-400">{r.role}</span>
                  <span className="text-xs text-slate-500">{r.hoursPerWeek} hrs/week</span>
                  {(r.away ?? []).map((a, i) => <span key={i} className="text-xs text-slate-500">away {fmtDate(a.from)} – {fmtDate(a.to)}</span>)}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">No team set up yet.</p>
        ) : (
          <>
            <div className="space-y-2">
              {rows.map(r => (
                <div key={r.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 p-2">
                  {r.key.startsWith('P') ? (
                    <select value={r.userId ?? ''} onChange={e => setRow(r.key, { userId: e.target.value })} className={`${small} min-w-[12rem]`}>
                      <option value="">Choose a member…</option>
                      {members.filter(m => m.id === r.userId || !rows.some(x => x.userId === m.id)).map(m => <option key={m.id} value={m.id}>{m.name ? `${m.name} (@${m.handle})` : `@${m.handle}`}</option>)}
                    </select>
                  ) : <span className="min-w-[12rem] px-1 text-xs font-semibold text-amber-300">Role to fill</span>}
                  <input value={r.role} onChange={e => setRow(r.key, { role: e.target.value })} maxLength={80} placeholder="Role" className={`${small} min-w-[10rem] flex-1`} />
                  <label className="flex items-center gap-1 text-xs text-slate-400">
                    <input type="number" min={0.5} max={60} step={0.5} value={r.hoursPerWeek} onChange={e => setRow(r.key, { hoursPerWeek: Number(e.target.value) })} className={`${small} w-16`} /> hrs/week
                  </label>
                  {r.key.startsWith('P') && ((r.away ?? []).length ? (r.away ?? []).map((a, i) => (
                    <span key={i} className="flex items-center gap-1 text-xs text-slate-400">away
                      <input type="date" value={a.from} onChange={e => setRow(r.key, { away: (r.away ?? []).map((x, j) => j === i ? { ...x, from: e.target.value } : x) })} className={small} />
                      to <input type="date" value={a.to} onChange={e => setRow(r.key, { away: (r.away ?? []).map((x, j) => j === i ? { ...x, to: e.target.value } : x) })} className={small} />
                      <button onClick={() => setRow(r.key, { away: (r.away ?? []).filter((_, j) => j !== i) })} className="text-slate-500 hover:text-rose-400" aria-label="Remove time away">✕</button>
                    </span>
                  )) : <button onClick={() => { const d = new Date().toISOString().slice(0, 10); setRow(r.key, { away: [{ from: d, to: d }] }); }} className="text-xs text-blue-400 hover:text-blue-300">+ time away</button>)}
                  <button onClick={() => setRows(rs => rs.filter(x => x.key !== r.key))} className="ml-auto text-xs text-slate-500 hover:text-rose-400">Remove</button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <button onClick={() => setRows(rs => [...rs, { key: nextKey('P'), userId: null, role: '', hoursPerWeek: 3, away: [] }])} className="font-semibold text-blue-400 hover:text-blue-300">+ Add a member</button>
              <button onClick={() => setRows(rs => [...rs, { key: nextKey('R'), userId: null, role: '', hoursPerWeek: 3, away: [] }])} className="font-semibold text-amber-300 hover:text-amber-200">+ Add a role to fill</button>
              <span className="flex-1" />
              <button onClick={save} className="rounded-lg bg-blue-600 px-4 py-1.5 font-semibold text-white hover:bg-blue-500">Save team</button>
              <button onClick={() => { setRows(team); setEditing(false); setError(''); }} className="text-slate-500 hover:text-slate-300">Cancel</button>
            </div>
            {error && <p className="text-xs text-rose-400">{error}</p>}
          </>
        )}
      </section>

      {load && load.people.some(p => p.userId) && (
        <section className="space-y-2 rounded-2xl border border-slate-800 bg-dr-card p-5">
          <h3 className="text-sm font-semibold text-slate-200">Workload, week by week</h3>
          <p className="text-xs text-slate-500">
            Hours of work booked each week on open tasks with an effort estimate, spread over each task’s dates and shared between the people on it.
            Red means more than the person said they can give.
          </p>
          <div className="overflow-x-auto">
            <table className="text-xs">
              <thead>
                <tr className="text-slate-500">
                  <th className="sticky left-0 bg-dr-card py-1 pr-3 text-left font-semibold">Week of</th>
                  {load.weeks.map(w => <th key={w} className="px-1 py-1 font-normal whitespace-nowrap">{new Date(`${w}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}</th>)}
                </tr>
              </thead>
              <tbody>
                {load.people.filter(p => p.userId).map(p => (
                  <tr key={p.key}>
                    <td className="sticky left-0 bg-dr-card py-1 pr-3 whitespace-nowrap text-slate-300">
                      {p.name ?? p.role} <span className="text-slate-500">· {p.hoursPerWeek}h</span>
                      {p.unestimated > 0 && <span className="ml-1 text-amber-300" title="Tasks here with no effort estimate or dates aren’t counted">+{p.unestimated} not estimated</span>}
                    </td>
                    {p.weeks.map((w, i) => {
                      const total = w.here + w.elsewhere;
                      const over = total > p.hoursPerWeek + 0.05;
                      return (
                        <td key={i} className="px-0.5 py-1">
                          <div title={`${w.here}h on this project, ${w.elsewhere}h on others; can give ${p.hoursPerWeek}h`}
                            className={`flex h-6 w-10 items-center justify-center rounded text-[10px] ${over ? 'bg-rose-500/25 font-semibold text-rose-200' : total ? 'bg-blue-500/15 text-slate-200' : 'text-slate-600'}`}>
                            {total ? `${Math.round(total * 10) / 10}${w.elsewhere ? '*' : ''}` : '·'}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500">* includes hours on the Society’s other projects.</p>
        </section>
      )}
    </div>
  );
}
