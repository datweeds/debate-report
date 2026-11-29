'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';

type Society = { id: number; name: string; visibility: string; projects_on: boolean };
type Project = {
  id: string; customer_id: number; name: string; status: string; protection: string;
  start_date: string | null; end_date: string | null; manager: string | null;
  task_count: number; done_count: number; overdue_count: number;
};

const fmt = (d: string | null) => d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–';
const STATUS: Record<string, string> = { active: 'Active', complete: 'Complete', on_hold: 'On hold', planning: 'Planning' };

// Society Admin → Projects: every project in the Societies you run
export default function ManageProjectsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<{ societies: Society[]; projects: Project[] } | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<number | 'all'>('all');

  useEffect(() => { if (!loading && !user) router.replace('/login?next=/dashboard/projects'); }, [loading, user, router]);
  useEffect(() => {
    if (!user) return;
    fetch('/api/manage/projects', { cache: 'no-store' }).then(async r => r.ok ? setData(await r.json()) : setError('Couldn’t load your projects'));
  }, [user]);

  const name = (id: number) => data?.societies.find(s => s.id === id)?.name ?? '';
  const shown = data?.projects.filter(p => filter === 'all' || p.customer_id === filter) ?? [];

  return (
    <div className="px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
              <Link href="/dashboard" className="hover:text-slate-300">Dashboard</Link><span>/</span><span className="text-slate-300">Projects</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-100">Projects</h1>
            <p className="mt-1 text-sm text-slate-500">{data ? `${shown.length} project${shown.length === 1 ? '' : 's'} in the Societies you run` : ' '}
              {' '}· <Link href="/guides/projects" className="text-blue-400 hover:text-blue-300">Project Manager’s guide</Link></p>
          </div>
          <Link href="/dashboard/new-project" className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500">
            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
            New project
          </Link>
        </div>

        {error && <p className="rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>}
        {!data && !error && <div className="h-40 animate-pulse rounded-2xl bg-slate-800/40" />}

        {data && data.societies.length > 1 && (
          <div className="mb-4">
            <select value={filter} onChange={e => setFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200">
              <option value="all">All my Societies</option>
              {data.societies.map(s => <option key={s.id} value={s.id}>{s.name}{s.projects_on ? '' : ' (Projects off)'}</option>)}
            </select>
          </div>
        )}

        {data && !shown.length && (
          <div className="rounded-2xl border border-slate-800 bg-dr-card p-10 text-center text-sm text-slate-500">
            No projects yet. <Link href="/dashboard/new-project" className="text-blue-400 hover:underline">Start one</Link>, or let the AI Project Planner draft it for you.
          </div>
        )}

        {shown.length > 0 && (
          <ul className="space-y-3">
            {shown.map(p => {
              const pct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;
              const sealed = p.protection === 'sealed' || p.name?.startsWith('sn1:');
              return (
                <li key={p.id} className="rounded-2xl border border-slate-800 bg-dr-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100">{sealed ? <>🔐 Sealed project</> : p.name}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {name(p.customer_id)} · {STATUS[p.status] ?? p.status} · {fmt(p.start_date)} to {fmt(p.end_date)}{p.manager ? ` · Project Manager @${p.manager}` : ' · no Project Manager'}
                      </p>
                    </div>
                    <Link href={`/society/${p.customer_id}/projects/${p.id}`} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800">Open and edit</Link>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
                    <span className="whitespace-nowrap text-xs text-slate-400">{p.done_count}/{p.task_count} tasks done{p.overdue_count ? <span className="text-amber-400"> · {p.overdue_count} overdue</span> : null}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
