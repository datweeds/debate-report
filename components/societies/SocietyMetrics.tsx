'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import SectionIcon, { SECTION_TINT } from '@/components/SectionIcon';

type Metrics = Record<string, number>;

const PERIODS = [1, 7, 30, 90, 365];

// Activity in the Society: a tile per section with its total and what's new
// in the last N days, each linking to the section.
export default function SocietyMetrics({ societyId, disabled = [] }: { societyId: number; disabled?: string[] }) {
  const [days, setDays] = useState(7);
  const [custom, setCustom] = useState('');
  const [m, setM] = useState<Metrics | null>(null);

  // Remember the reader's chosen period
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem('dr_metrics_days'));
      if (saved >= 1 && saved <= 3650) setDays(saved);
    } catch { /* storage unavailable */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem('dr_metrics_days', String(days)); } catch { /* storage unavailable */ }
    let cancelled = false;
    fetch(`/api/societies/${societyId}/metrics?days=${days}`).then(r => r.ok ? r.json() : null).then(d => {
      if (!cancelled && d) setM(d.metrics);
    });
    return () => { cancelled = true; };
  }, [societyId, days]);

  const base = `/society/${societyId}`;
  const tiles: { k: string; label: string; href: string; total: number; recent: number; detail?: string }[] = m ? [
    { k: 'debates', label: 'Debates', href: base, total: m.debates, recent: m.debates_recent,
      detail: `${m.arguments} arguments, ${m.arguments_recent} new` },
    { k: 'polls', label: 'Polls', href: `${base}/polls`, total: m.polls, recent: m.polls_recent,
      detail: `${m.polls_open} open, ${m.poll_votes} votes cast` },
    { k: 'news', label: 'News editions', href: `${base}/news`, total: m.news, recent: m.news_recent },
    { k: 'discussions', label: 'Discussions', href: `${base}/discussions`, total: m.threads, recent: m.threads_recent,
      detail: `${m.posts} messages, ${m.posts_recent} new` },
    { k: 'meet', label: 'Calls joined', href: `${base}/meet`, total: m.call_joins, recent: m.call_joins_recent },
    { k: 'documents', label: 'Documents', href: `${base}/documents`, total: m.documents, recent: m.documents_recent },
    { k: 'events', label: 'Events', href: `${base}/events`, total: m.events, recent: m.events_recent,
      detail: `${m.events_upcoming} upcoming` },
    { k: 'tasks', label: 'Tasks', href: `${base}/tasks`, total: m.my_tasks, recent: m.my_tasks_recent,
      detail: `${m.my_tasks_open} not done` },
    { k: 'projects', label: 'Projects', href: `${base}/projects`, total: m.projects, recent: m.projects_recent,
      detail: `${m.tasks} tasks, ${m.tasks_recent} new` },
    { k: 'principles', label: 'Principles', href: `${base}/principles`, total: m.principles, recent: m.principle_versions_recent,
      detail: m.principle_versions_recent ? undefined : 'no new versions' },
    { k: 'members', label: 'Members', href: `${base}/about`, total: m.members, recent: m.members_recent },
  ] : [];

  return (
    <section className="rounded-2xl border border-slate-800 bg-dr-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-200">Activity</h2>
        <div className="flex flex-wrap items-center gap-1 text-xs" role="group" aria-label="Period">
          <span className="mr-1 text-slate-500">New in the last</span>
          {PERIODS.map(p => (
            <button key={p} onClick={() => { setDays(p); setCustom(''); }}
              className={`rounded-md px-2 py-1 ${days === p && !custom ? 'bg-blue-500/20 text-blue-300' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'}`}>
              {p === 1 ? 'day' : p === 365 ? 'year' : `${p} days`}
            </button>
          ))}
          <input inputMode="numeric" value={custom} placeholder="days" aria-label="Number of days"
            onChange={e => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 4);
              setCustom(v);
              const n = Number(v);
              if (n >= 1 && n <= 3650) setDays(n);
            }}
            className={`w-14 rounded-md border bg-slate-900 px-2 py-1 text-slate-200 ${custom ? 'border-blue-500/60' : 'border-slate-700'}`} />
        </div>
      </div>
      {!m ? (
        <div className="h-28 rounded-xl bg-slate-800/40 animate-pulse" />
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {tiles.filter(t => !disabled.includes(featureOfTile(t.href, base))).map(t => (
            <Link key={t.label} href={t.href}
              className="group flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/40 px-3 py-2 transition-colors hover:border-blue-500/40 hover:bg-blue-500/5">
              {/* The icon, as tall as the two lines beside it: "METRIC: N, +N", then its detail */}
              <SectionIcon k={t.k} strokeWidth={1.2} className={`h-9 w-9 flex-shrink-0 ${SECTION_TINT[t.k] ?? 'text-slate-400'}`} />
              <div className="min-w-0">
                <p className="flex flex-wrap items-baseline gap-x-1.5 text-sm">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 group-hover:text-blue-300">{t.label}:</span>
                  <span className="font-bold tabular-nums text-slate-100">{t.total},</span>
                  <span className={`tabular-nums ${t.recent > 0 ? 'font-semibold text-emerald-400' : 'text-slate-500'}`}>+{t.recent}</span>
                </p>
                <p className="mt-0.5 min-h-[1rem] text-[11px] text-slate-500">{t.detail ?? '\u00a0'}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
      <p className="mt-3 text-[11px] text-slate-500">Totals, with how many are new in the last {days === 1 ? 'day' : `${days} days`}. Debates you can’t see aren’t counted.</p>
    </section>
  );
}

// A tile's feature, from where it links ('' is Debate; About and members are always shown)
function featureOfTile(href: string, base: string) {
  const slug = href.slice(base.length).replace(/^\//, '');
  return slug === '' ? 'debates' : slug;
}
