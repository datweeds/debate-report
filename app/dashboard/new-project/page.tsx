'use client';

import UpgradeInvite, { isPlanBlock, type PlanBlock } from '@/components/UpgradeInvite';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { schedulePlan, type Plan, type PlanPerson, type PlanTask } from '@/lib/projectPlan';

type Society = { id: number; name: string; visibility: string; projects_on: boolean };
type Member = { user_id: string; user_handle: string | null; user_full_name: string | null };
type Row = PlanPerson & { kind: 'member' | 'role' };

const inputCls = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:border-blue-500 focus:outline-none';
const small = 'rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none';
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fmtShort = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const today = () => new Date().toISOString().slice(0, 10);
const label = (m?: Member) => m ? (m.user_full_name ? `${m.user_full_name} (@${m.user_handle})` : `@${m.user_handle ?? 'unknown'}`) : '';

export default function NewProjectPage() {
  return <Suspense fallback={null}><NewProject /></Suspense>;
}

// Society Admin → Projects → New project: blank, or drafted by the AI Project Planner
function NewProject() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [societies, setSocieties] = useState<Society[] | null>(null);
  const [sid, setSid] = useState<number | null>(params.get('society') ? Number(params.get('society')) : null);
  const [members, setMembers] = useState<Member[]>([]);
  const [mode, setMode] = useState<'ai' | 'blank'>('ai');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(today());
  const [managerId, setManagerId] = useState('');
  const [team, setTeam] = useState<Row[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState<'' | 'generating' | 'creating'>('');
  const [error, setError] = useState('');
  const [upgrade, setUpgrade] = useState<PlanBlock | null>(null);   // the Society's plan doesn't include this AI feature

  useEffect(() => { if (!loading && !user) router.replace('/login?next=/dashboard/new-project'); }, [loading, user, router]);
  useEffect(() => {
    if (!user) return;
    fetch('/api/manage/projects', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => {
      const list: Society[] = (d?.societies ?? []).filter((s: Society) => s.projects_on);
      setSocieties(list);
      setSid(cur => cur && list.some(s => s.id === cur) ? cur : list[0]?.id ?? null);
    });
  }, [user]);
  useEffect(() => {
    if (!sid) return;
    setPlan(null);
    fetch(`/api/manage/societies/${sid}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => {
      const ms: Member[] = d?.members ?? [];
      setMembers(ms);
      const me = ms.find(m => m.user_id === user?.sub);
      setManagerId(me?.user_id ?? '');
      setTeam(me ? [{ key: 'P1', kind: 'member', userId: me.user_id, role: 'Project lead', hoursPerWeek: 4, away: [] }] : []);
    });
  }, [sid, user?.sub]);

  const society = societies?.find(s => s.id === sid);
  const people: PlanPerson[] = team.map(({ kind: _k, ...p }) => p);
  const sched = useMemo(() => plan && startDate ? schedulePlan(startDate, people, plan) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, startDate, JSON.stringify(people)]);
  const tasks = plan?.areas.flatMap(a => a.tasks) ?? [];
  const nameOfKey = (k: string | null) => {
    const r = team.find(t => t.key === k);
    if (!r) return 'Nobody yet';
    return r.kind === 'role' ? `${r.role} (to find)` : `${label(members.find(m => m.user_id === r.userId))}: ${r.role}`;
  };

  // Team rows
  const nextKey = (prefix: 'P' | 'R') => { let i = 1; while (team.some(t => t.key === `${prefix}${i}`)) i++; return `${prefix}${i}`; };
  const setRow = (key: string, patch: Partial<Row>) => setTeam(t => t.map(r => r.key === key ? { ...r, ...patch } : r));
  const removeRow = (key: string) => {
    setTeam(t => t.filter(r => r.key !== key));
    setPlan(p => p && { areas: p.areas.map(a => ({ ...a, tasks: a.tasks.map(x => x.who === key ? { ...x, who: null } : x) })) });
  };

  // Plan edits
  const setTask = (key: string, patch: Partial<PlanTask>) =>
    setPlan(p => p && { areas: p.areas.map(a => ({ ...a, tasks: a.tasks.map(t => t.key === key ? { ...t, ...patch } : t) })) });
  const removeTask = (key: string) =>
    setPlan(p => p && { areas: p.areas.map(a => ({ ...a, tasks: a.tasks.filter(t => t.key !== key).map(t => ({ ...t, dependsOn: t.dependsOn.filter(d => d !== key) })) })).filter(a => a.tasks.length) });
  const addTask = (ai: number) => setPlan(p => {
    if (!p) return p;
    let i = 1; const keys = new Set(p.areas.flatMap(a => a.tasks.map(t => t.key))); while (keys.has(`N${i}`)) i++;
    return { areas: p.areas.map((a, j) => j === ai ? { ...a, tasks: [...a.tasks, { key: `N${i}`, name: 'New task', description: '', effortHours: 4, who: null, dependsOn: [] }] } : a) };
  });

  async function generate() {
    setError(''); setUpgrade(null); setBusy('generating');
    try {
      const r = await fetch('/api/manage/projects/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ societyId: sid, name, description, startDate, people: people.map(({ userId: _u, ...p }) => p) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { if (isPlanBlock(d)) setUpgrade(d); else setError(d.error ?? 'That didn’t work'); return; }
      setPlan(d.plan);
    } finally { setBusy(''); }
  }

  async function create() {
    setError(''); setBusy('creating');
    try {
      const r = await fetch('/api/manage/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ societyId: sid, name, description, startDate, managerId: managerId || null, people, plan: mode === 'ai' ? plan : null }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? 'Couldn’t create the project'); return; }
      router.push(`/society/${sid}/projects/${d.id}`);
    } finally { setBusy(''); }
  }

  const unfilled = team.filter(r => r.kind === 'member' && !r.userId).length;
  const canGenerate = !!sid && !!name.trim() && !!startDate && team.length > 0 && !unfilled && team.every(r => r.hoursPerWeek > 0);

  return (
    <div className="px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
            <Link href="/dashboard/projects" className="hover:text-slate-300">Projects</Link><span>/</span><span className="text-slate-300">New project</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-100">New project</h1>
          <p className="mt-1 text-sm text-slate-500">New to this? Read the <Link href="/guides/projects" className="text-blue-400 hover:text-blue-300">Project Manager’s guide</Link>.</p>
        </div>

        {societies && !societies.length && (
          <p className="rounded-2xl border border-slate-800 bg-dr-card p-6 text-sm text-slate-400">None of the Societies you run use Projects. Switch it on in Manage society → Features.</p>
        )}

        {!!societies?.length && (
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-dr-card p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">Society</label>
                <select value={sid ?? ''} onChange={e => setSid(Number(e.target.value))} className={inputCls}>
                  {societies.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">Start date <span className="font-normal text-slate-500">(when everyone can start)</span></label>
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className={inputCls} />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">Project name</label>
              <input value={name} onChange={e => setName(e.target.value)} maxLength={200} placeholder="e.g. Village Hall Quiz Night" className={inputCls} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">Description <span className="font-normal text-slate-500">(what it’s for, when it must happen, any constraints: the more you say, the better the plan)</span></label>
              <textarea value={description} onChange={e => setDescription(e.target.value)} rows={4} maxLength={4000} className={inputCls}
                placeholder="e.g. A fund-raising quiz night in the village hall on 13 February for about 80 people, raising £1,200 for the roof fund…" />
            </div>
            <div className="sm:w-1/2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">Project Manager</label>
              <select value={managerId} onChange={e => setManagerId(e.target.value)} className={inputCls}>
                <option value="">None for now</option>
                {members.map(m => <option key={m.user_id} value={m.user_id}>{label(m)}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {(['ai', 'blank'] as const).map(m => (
                <button key={m} onClick={() => setMode(m)}
                  className={`rounded-lg border px-3 py-2 text-sm font-semibold ${mode === m ? 'border-blue-500 bg-blue-500/10 text-blue-200' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
                  {m === 'ai' ? '✨ Use the AI Project Planner' : 'Start with a blank project'}
                </button>
              ))}
            </div>
          </div>
        )}

        {!!societies?.length && mode === 'blank' && (
          <div className="flex items-center gap-3">
            <button onClick={create} disabled={!name.trim() || !!busy} className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">
              {busy === 'creating' ? 'Creating…' : 'Create project'}
            </button>
            {error && <span className="text-sm text-rose-400">{error}</span>}
          </div>
        )}

        {!!societies?.length && mode === 'ai' && (
          <>
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-dr-card p-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-200">The team</h2>
                <p className="mt-0.5 text-xs text-slate-500">Who can work on it, their role, and the hours a week they can give. Add roles you still need to fill: their tasks are created with nobody on them yet.</p>
              </div>
              <div className="space-y-2">
                {team.map(r => (
                  <div key={r.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 p-2">
                    {r.kind === 'member' ? (
                      <select value={r.userId ?? ''} onChange={e => setRow(r.key, { userId: e.target.value })} className={`${small} min-w-[12rem]`}>
                        <option value="">Choose a member…</option>
                        {members.filter(m => m.user_id === r.userId || !team.some(t => t.userId === m.user_id)).map(m => <option key={m.user_id} value={m.user_id}>{label(m)}</option>)}
                      </select>
                    ) : <span className="min-w-[12rem] px-1 text-xs font-semibold text-amber-300">Role to fill</span>}
                    <input value={r.role} onChange={e => setRow(r.key, { role: e.target.value })} maxLength={80} placeholder="Role, e.g. Catering lead" className={`${small} min-w-[10rem] flex-1`} />
                    <label className="flex items-center gap-1 text-xs text-slate-400">
                      <input type="number" min={0.5} max={60} step={0.5} value={r.hoursPerWeek} onChange={e => setRow(r.key, { hoursPerWeek: Number(e.target.value) })} className={`${small} w-16`} />
                      hrs/week
                    </label>
                    {r.kind === 'member' && (
                      (r.away ?? []).length ? (r.away ?? []).map((a, i) => (
                        <span key={i} className="flex items-center gap-1 text-xs text-slate-400">away
                          <input type="date" value={a.from} onChange={e => setRow(r.key, { away: (r.away ?? []).map((x, j) => j === i ? { ...x, from: e.target.value } : x) })} className={small} />
                          to <input type="date" value={a.to} onChange={e => setRow(r.key, { away: (r.away ?? []).map((x, j) => j === i ? { ...x, to: e.target.value } : x) })} className={small} />
                          <button onClick={() => setRow(r.key, { away: (r.away ?? []).filter((_, j) => j !== i) })} className="text-slate-500 hover:text-rose-400" aria-label="Remove time away">✕</button>
                        </span>
                      )) : <button onClick={() => setRow(r.key, { away: [{ from: startDate, to: startDate }] })} className="text-xs text-blue-400 hover:text-blue-300">+ time away</button>
                    )}
                    <button onClick={() => removeRow(r.key)} className="ml-auto text-xs text-slate-500 hover:text-rose-400">Remove</button>
                  </div>
                ))}
              </div>
              <div className="flex gap-3 text-xs">
                <button onClick={() => setTeam(t => [...t, { key: nextKey('P'), kind: 'member', userId: null, role: '', hoursPerWeek: 3, away: [] }])} className="font-semibold text-blue-400 hover:text-blue-300">+ Add a member</button>
                <button onClick={() => setTeam(t => [...t, { key: nextKey('R'), kind: 'role', userId: null, role: '', hoursPerWeek: 3, away: [] }])} className="font-semibold text-amber-300 hover:text-amber-200">+ Add a role to fill</button>
              </div>
              <p className="text-[11px] text-slate-500">
                The AI is sent the project’s name and description, and each person’s role and hours, never their names.
                {society && society.visibility !== 'public' && <span className="text-amber-300/90"> This is a private Society: only describe what you’re happy to send to the AI provider.</span>}
                {' '}It counts towards this Society’s AI use, and is on the Team and Network plans. Dates are worked out by new.vote, not by the AI.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button onClick={generate} disabled={!canGenerate || !!busy} className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">
                  {busy === 'generating' ? 'Drafting the plan… (up to a minute)' : plan ? 'Draft again' : '✨ Draft the plan'}
                </button>
                {!canGenerate && <span className="text-xs text-slate-500">Needs a name, a start date, and everyone on the team chosen with their hours.</span>}
                {error && <span className="text-sm text-rose-400">{error}</span>}
                {upgrade && <div className="w-full"><UpgradeInvite block={upgrade} /></div>}
              </div>
            </div>

            {plan && sched && (
              <div className="space-y-4 rounded-2xl border border-slate-800 bg-dr-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-200">Draft plan: {tasks.length} tasks, {fmt(startDate)} to {fmt(sched.end)}</h2>
                    <p className="mt-0.5 text-xs text-slate-500">Edit anything below; dates update as you go. Nothing is saved until you create the project.</p>
                  </div>
                  <button onClick={create} disabled={!!busy || !tasks.length} className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-40">
                    {busy === 'creating' ? 'Creating…' : 'Create project'}
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {team.map(r => {
                    const l = sched.load[r.key];
                    return (
                      <div key={r.key} className="rounded-xl border border-slate-800 px-3 py-2 text-xs">
                        <p className="truncate font-semibold text-slate-200">{nameOfKey(r.key)}</p>
                        <p className="text-slate-500">{l?.hours ?? 0} hours{l?.from ? `, ${fmtShort(l.from)} to ${fmtShort(l.to!)}` : ', no tasks'}</p>
                      </div>
                    );
                  })}
                </div>
                {sched.problems.length > 0 && (
                  <ul className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-300">
                    {sched.problems.map(p => <li key={p}>{p}</li>)}
                  </ul>
                )}

                {plan.areas.map((a, ai) => (
                  <div key={ai} className="rounded-xl border border-slate-800">
                    <div className="border-b border-slate-800 px-3 py-2">
                      <input value={a.name} onChange={e => setPlan(p => p && { areas: p.areas.map((x, j) => j === ai ? { ...x, name: e.target.value } : x) })}
                        className="w-full bg-transparent text-sm font-semibold text-slate-100 focus:outline-none" aria-label="Area name" />
                    </div>
                    <ul className="divide-y divide-slate-800/60">
                      {a.tasks.map(t => {
                        const d = sched.dates[t.key];
                        return (
                          <li key={t.key} className="space-y-1.5 px-3 py-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="w-8 text-[10px] font-semibold text-slate-500">{t.key}</span>
                              <input value={t.name} onChange={e => setTask(t.key, { name: e.target.value })} maxLength={200} className={`${small} min-w-[12rem] flex-1`} />
                              <label className="flex items-center gap-1 text-xs text-slate-400">
                                <input type="number" min={0} max={400} step={0.5} value={t.effortHours} onChange={e => setTask(t.key, { effortHours: Math.max(0, Number(e.target.value)) })} className={`${small} w-16`} />h
                              </label>
                              <select value={t.who ?? ''} onChange={e => setTask(t.key, { who: e.target.value || null })} className={`${small} max-w-[14rem]`}>
                                <option value="">Nobody yet</option>
                                {team.map(r => <option key={r.key} value={r.key}>{nameOfKey(r.key)}</option>)}
                              </select>
                              <span className="whitespace-nowrap text-xs text-slate-400">{d ? (d.start === d.end ? fmtShort(d.start) : `${fmtShort(d.start)} – ${fmtShort(d.end)}`) : ''}</span>
                              <button onClick={() => removeTask(t.key)} className="text-xs text-slate-500 hover:text-rose-400" aria-label="Delete task">✕</button>
                            </div>
                            {(t.description || t.dependsOn.length > 0) && (
                              <div className="flex flex-wrap items-center gap-1.5 pl-10 text-[11px] text-slate-500">
                                {t.description && <span className="mr-2">{t.description}</span>}
                                {t.dependsOn.map(dk => (
                                  <span key={dk} className="flex items-center gap-1 rounded border border-slate-700 px-1.5" title={tasks.find(x => x.key === dk)?.name}>
                                    after {dk}
                                    <button onClick={() => setTask(t.key, { dependsOn: t.dependsOn.filter(x => x !== dk) })} className="hover:text-rose-400" aria-label={`Remove link to ${dk}`}>✕</button>
                                  </span>
                                ))}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    <div className="px-3 py-2"><button onClick={() => addTask(ai)} className="text-xs font-semibold text-blue-400 hover:text-blue-300">+ Add a task</button></div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
