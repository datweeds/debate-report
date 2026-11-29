'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

type Counts = { alerts: number; appeals: number; flags: number; oldest: string | null };

const ago = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};

// Manage society: how many alerts are waiting, and the way to deal with them
export default function AlertsSummaryCard({ societyId }: { societyId: number }) {
  const [c, setC] = useState<Counts | null>(null);
  useEffect(() => {
    const load = () => fetch(`/api/manage/societies/${societyId}/alert-counts`).then(async r => r.ok && setC(await r.json())).catch(() => {});
    load();
    window.addEventListener('dr:alerts-changed', load);
    return () => window.removeEventListener('dr:alerts-changed', load);
  }, [societyId]);
  if (!c) return null;
  const total = c.alerts + c.appeals + c.flags;
  const parts = [
    c.alerts && `${c.alerts} alert${c.alerts === 1 ? '' : 's'}`,
    c.appeals && `${c.appeals} appeal${c.appeals === 1 ? '' : 's'}`,
    c.flags && `${c.flags} flagged statement${c.flags === 1 ? '' : 's'}`,
  ].filter(Boolean);
  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 ${total ? 'border-amber-500/40 bg-amber-500/10' : 'border-slate-800 bg-dr-card'}`}>
      <span className={`grid h-9 min-w-9 place-items-center rounded-full px-2 text-sm font-bold ${total ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-emerald-300'}`}>
        {total || '✓'}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-100">{total ? 'Alerts waiting for review' : 'No alerts waiting'}</p>
        <p className="text-xs text-slate-400">
          {total ? `${parts.join(', ')}${c.oldest ? `. Oldest raised ${ago(c.oldest)}.` : '.'}` : 'Reports, scanner alerts and flags for this Society will appear here.'}
        </p>
      </div>
      <Link href={`/dashboard/scanner?society=${societyId}`}
        className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${total ? 'bg-amber-400 text-slate-900 hover:bg-amber-300' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
        {total ? 'Review them →' : 'Alert Review'}
      </Link>
    </div>
  );
}
