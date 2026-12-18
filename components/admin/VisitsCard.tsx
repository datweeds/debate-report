'use client';

// System Admin → Analytics: visits to each page, counted without cookies (lib/visits.ts).

import { useEffect, useMemo, useState } from 'react';

type Day = { day: string; views: number; visitors: number; signed_in: number };
type Page = { path: string; views: number; visitors: number; signed_in: number };
type Data = { days: number; daily: Day[]; pages: Page[]; sources: { source: string; visitors: number }[] };

const PERIODS = [{ d: 1, label: 'Today' }, { d: 7, label: '7 days' }, { d: 30, label: '30 days' }, { d: 90, label: '90 days' }, { d: 365, label: '12 months' }];
const n = (x: number) => x.toLocaleString('en-GB');

function DailyChart({ daily }: { daily: Day[] }) {
  // Long periods: by week, so the bars stay readable
  const rows = useMemo(() => {
    if (daily.length <= 92) return daily.map(d => ({ label: d.day, views: d.views, visitors: d.visitors }));
    const weeks: { label: string; views: number; visitors: number }[] = [];
    daily.forEach((d, i) => {
      if (i % 7 === 0) weeks.push({ label: `w/c ${d.day}`, views: 0, visitors: 0 });
      const w = weeks[weeks.length - 1]; w.views += d.views; w.visitors += d.visitors;
    });
    return weeks;
  }, [daily]);
  const max = Math.max(1, ...rows.map(r => r.views));
  const W = 640, H = 150, B = 18, gap = rows.length > 40 ? 1 : 3, bw = (W - gap * rows.length) / rows.length;
  const y = (v: number) => (H - B) * (1 - v / max);
  const tick = (s: string) => new Date(s.replace('w/c ', '') + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-40 w-full" role="img" aria-label="Visits by day">
      {rows.map((r, i) => {
        const x = i * (bw + gap);
        return (
          <g key={r.label}>
            <rect x={x} y={y(r.views)} width={bw} height={H - B - y(r.views)} rx="1.5" fill="#60a5fa" fillOpacity="0.35" />
            <rect x={x} y={y(r.visitors)} width={bw} height={H - B - y(r.visitors)} rx="1.5" fill="#22d3ee" />
            <title>{`${r.label.startsWith('w/c') ? r.label : tick(r.label)}: ${n(r.visitors)} visitors, ${n(r.views)} page views`}</title>
          </g>
        );
      })}
      {rows.length > 1 && [0, rows.length - 1].map(i => (
        <text key={i} x={i ? W : 0} y={H - 4} fontSize="10" fill="#64748b" textAnchor={i ? 'end' : 'start'}>{tick(rows[i].label)}</text>
      ))}
      <text x={W} y="10" fontSize="10" fill="#64748b" textAnchor="end">{n(max)} views</text>
    </svg>
  );
}

export default function VisitsCard() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/admin/visits?days=${days}`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(d => { if (live) { setData(d); setError(''); } })
      .catch(() => { if (live) setError('Couldn’t load visits'); });
    return () => { live = false; };
  }, [days]);

  const totals = useMemo(() => data?.daily.reduce((t, d) => ({ views: t.views + d.views, visitors: t.visitors + d.visitors, signedIn: t.signedIn + d.signed_in }),
    { views: 0, visitors: 0, signedIn: 0 }), [data]);
  const pages = (data?.pages ?? []).filter(p => !q || p.path.includes(q.toLowerCase()));
  const shown = all ? pages : pages.slice(0, 15);
  const sourceTotal = data?.sources.reduce((t, s) => t + s.visitors, 0) ?? 0;

  return (
    <div className="rounded-2xl border border-slate-800 bg-dr-card p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Website visits</h3>
          <p className="mt-1 max-w-xl text-xs text-slate-500">
            Counted without cookies. A visitor is recognised only within one day, so the visitor figures are daily visitors
            added up. Your own visits as Sys Admin, bots, and browsers that ask not to be tracked aren’t counted.
            Private Societies’ pages are grouped under [private].
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {PERIODS.map(p => (
            <button key={p.d} type="button" onClick={() => setDays(p.d)}
              className={`rounded-full border px-3 py-1 text-xs ${days === p.d ? 'border-blue-500 bg-blue-500/15 text-blue-200' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}>{p.label}</button>
          ))}
        </div>
      </div>

      {error ? <p className="text-sm text-rose-400">{error}</p> : !data || !totals ? <div className="h-40 animate-pulse rounded-xl bg-slate-800/40" /> : (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            {[
              ['Visitors', n(totals.visitors), 'daily visitors, added up'],
              ['Page views', n(totals.views), totals.visitors ? `${(totals.views / totals.visitors).toFixed(1)} per visitor` : ''],
              ['Signed in', totals.views ? `${Math.round(100 * totals.signedIn / totals.views)}%` : '–', 'of page views'],
            ].map(([label, value, note]) => (
              <div key={label} className="rounded-xl border border-slate-800 bg-slate-900/40 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
                <p className="text-xl font-bold text-slate-100">{value}</p>
                <p className="text-[11px] text-slate-500">{note}</p>
              </div>
            ))}
          </div>

          {data.daily.length > 1 && (
            <div>
              <DailyChart daily={data.daily} />
              <p className="mt-1 flex gap-4 text-[11px] text-slate-500">
                <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-cyan-400" />Visitors</span>
                <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-blue-400/40" />Page views</span>
              </p>
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-slate-300">Pages</p>
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Filter, e.g. /guides" aria-label="Filter pages"
                  className="w-48 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 placeholder-slate-600 focus:border-blue-500 focus:outline-none" />
              </div>
              {pages.length ? (
                <table className="w-full text-xs">
                  <thead><tr className="text-left text-slate-500"><th className="py-1 font-medium">Page</th><th className="py-1 text-right font-medium">Visitors</th><th className="py-1 text-right font-medium">Views</th></tr></thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {shown.map(p => (
                      <tr key={p.path}>
                        <td className="max-w-0 truncate py-1.5 pr-3 font-mono text-slate-300" title={p.path}>{p.path}</td>
                        <td className="py-1.5 text-right text-slate-200">{n(p.visitors)}</td>
                        <td className="py-1.5 text-right text-slate-400">{n(p.views)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="py-4 text-center text-xs text-slate-600">No visits yet</p>}
              {pages.length > 15 && (
                <button type="button" onClick={() => setAll(!all)} className="mt-2 text-xs text-blue-400 hover:text-blue-300">
                  {all ? 'Show the top 15' : `Show all ${pages.length}`}
                </button>
              )}
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-300">Where visitors came from</p>
              {data.sources.length ? (
                <ul className="space-y-1.5 text-xs">
                  {data.sources.map(s => (
                    <li key={s.source}>
                      <div className="flex justify-between gap-2"><span className="truncate text-slate-300">{s.source.startsWith('utm:') ? `Campaign: ${s.source.slice(4)}` : s.source}</span><span className="text-slate-400">{n(s.visitors)}</span></div>
                      <div className="mt-0.5 h-1 rounded bg-slate-800"><div className="h-1 rounded bg-cyan-400/70" style={{ width: `${(100 * s.visitors) / Math.max(sourceTotal, 1)}%` }} /></div>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-xs text-slate-600">Only direct visits so far (typed in, bookmarks, apps).</p>}
              <p className="mt-3 text-[11px] text-slate-600">Tag links you share with <code>?utm_source=linkedin</code> to see them here as campaigns.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
