'use client';

import { useEffect, useState } from 'react';
import { card, MEDIA_LABEL, type Media } from './shared';

type Stats = {
  catalogue: { titles: number; copies: number; loanable: number; in_house: number; lent_to_library: number; missing: number; never_borrowed: number; media: { media: Media; n: number }[] };
  loans: { total: number; current: number; overdue: number; due_soon: number; returned: number; on_time: number; late: number; avg_days: number | null; renewals: number; borrowers_now: number; on_time_pct: number | null };
  holds: { waiting: number; ready: number };
  monthly: { month: string; lent: number; on_time: number; late: number }[];
  top: { id: string; title: string; n: number }[];
  byTag: { id: string; name: string; color: string; n: number }[];
  enriching: { total: number; done: number; running: boolean } | null;
};

const C = { lent: '#38bdf8', onTime: '#34d399', late: '#fb7185', soon: '#fbbf24', grid: '#334155', text: '#94a3b8' };
const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });

function Tile({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: string; tone?: string }) {
  return (
    <div className={`${card} px-4 py-3`}>
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-0.5 text-2xl font-semibold tabular-nums ${tone ?? 'text-slate-100'}`}>{value}</p>
      {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
}

function Legend({ items }: { items: [string, string][] }) {
  return <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">{items.map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />{l}</span>)}</div>;
}

// Loans out, and returns (on time and late), by month: two bars a month
function MonthlyChart({ rows }: { rows: Stats['monthly'] }) {
  const W = 640, H = 200, L = 28, B = 22, T = 8;
  const max = Math.max(1, ...rows.map(r => Math.max(r.lent, r.on_time + r.late)));
  const step = Math.max(1, Math.ceil(max / 4));
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
  const top = ticks.at(-1)! || 1;
  const y = (v: number) => H - B - (v / top) * (H - B - T);
  const slot = (W - L) / rows.length, bw = Math.min(14, slot / 3);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Books lent and returned by month, last 12 months">
      {ticks.map(v => <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke={C.grid} strokeWidth="0.5" /><text x={L - 6} y={y(v) + 3} textAnchor="end" fontSize="9" fill={C.text}>{v}</text></g>)}
      {rows.map((r, i) => {
        const x = L + i * slot + slot / 2;
        return (
          <g key={r.month}>
            <title>{`${monthName(r.month)} ${r.month.slice(0, 4)}: ${r.lent} lent, ${r.on_time} returned on time, ${r.late} late`}</title>
            <rect x={x - bw - 1} y={y(r.lent)} width={bw} height={H - B - y(r.lent)} rx="1.5" fill={C.lent} />
            <rect x={x + 1} y={y(r.on_time)} width={bw} height={H - B - y(r.on_time)} rx="1.5" fill={C.onTime} />
            <rect x={x + 1} y={y(r.on_time + r.late)} width={bw} height={y(r.on_time) - y(r.on_time + r.late)} rx="1.5" fill={C.late} />
            <text x={x} y={H - 7} textAnchor="middle" fontSize="9" fill={C.text}>{monthName(r.month)}</text>
          </g>
        );
      })}
    </svg>
  );
}

// One bar split into parts, with counts
function SplitBar({ parts, empty }: { parts: { label: string; n: number; color: string }[]; empty: string }) {
  const total = parts.reduce((a, p) => a + p.n, 0);
  if (!total) return <p className="text-xs text-slate-500">{empty}</p>;
  return (
    <div className="space-y-2">
      <div className="flex h-5 overflow-hidden rounded-md" role="img" aria-label={parts.map(p => `${p.label} ${p.n}`).join(', ')}>
        {parts.filter(p => p.n).map(p => <div key={p.label} style={{ width: `${(p.n / total) * 100}%`, background: p.color }} title={`${p.label}: ${p.n}`} />)}
      </div>
      <Legend items={parts.map(p => [p.color, `${p.label} ${p.n} (${Math.round((p.n / total) * 100)}%)`])} />
    </div>
  );
}

// Horizontal bars, longest first
function Bars({ rows, color, empty, onPick }: { rows: { id: string; label: string; n: number; color?: string }[]; color: string; empty: string; onPick?: (id: string) => void }) {
  if (!rows.length) return <p className="text-xs text-slate-500">{empty}</p>;
  const max = Math.max(...rows.map(r => r.n));
  return (
    <ul className="space-y-1.5">
      {rows.map(r => (
        <li key={r.id} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-2 text-xs">
          {onPick ? <button type="button" onClick={() => onPick(r.id)} className="truncate text-left text-slate-300 hover:underline">{r.label}</button> : <span className="truncate text-slate-300">{r.label}</span>}
          <span className="h-3 rounded-sm" style={{ width: `${Math.max(3, (r.n / max) * 100)}%`, background: r.color ?? color }} />
          <span className="tabular-nums text-slate-400">{r.n}</span>
        </li>
      ))}
    </ul>
  );
}

export default function AnalyticsPanel({ sid, onOpen, reloadKey }: { sid: number; onOpen: (id: string) => void; reloadKey: number }) {
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => { void fetch(`/api/societies/${sid}/library/stats`).then(r => r.json()).then(setS); }, [sid, reloadKey]);
  if (!s) return <p className="text-sm text-slate-500">Loading…</p>;
  const l = s.loans, c = s.catalogue;
  const onTimeNow = l.current - l.overdue - l.due_soon;
  return (
    <div className="space-y-4">
      {s.enriching?.running && <p className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">Filling in descriptions, subjects and covers from public sources: {s.enriching.done} of {s.enriching.total} books so far.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Tile label="Books" value={c.titles} sub={`${c.copies} copies · ${c.in_house} in-house only`} />
        <Tile label="On loan now" value={l.current} sub={`to ${l.borrowers_now} member${l.borrowers_now === 1 ? '' : 's'}`} />
        <Tile label="Overdue now" value={l.overdue} tone={l.overdue ? 'text-rose-300' : undefined} sub={`${l.due_soon} due within 3 days`} />
        <Tile label="Returned on time" value={l.on_time_pct === null ? '–' : `${l.on_time_pct}%`} tone="text-emerald-300" sub={`${l.on_time} on time · ${l.late} late`} />
        <Tile label="Loans in all" value={l.total} sub={l.avg_days === null ? `${l.renewals} renewals` : `kept ${l.avg_days} days on average · ${l.renewals} renewals`} />
        <Tile label="Reservations" value={s.holds.waiting + s.holds.ready} sub={`${s.holds.ready} set aside · ${s.holds.waiting} waiting`} />
        <Tile label="Never borrowed" value={c.never_borrowed} sub={c.titles ? `${Math.round((c.never_borrowed / c.titles) * 100)}% of books` : undefined} />
        <Tile label="In members’ collections" value={c.lent_to_library} sub="copies not the Society’s" />
        <Tile label="Missing" value={c.missing} tone={c.missing ? 'text-amber-300' : undefined} sub="copies marked missing" />
        <Tile label="Can be borrowed" value={c.loanable} sub="copies on the shelf" />
      </div>

      <section className={`${card} space-y-2 p-4`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-200">Lent and returned, by month</h3>
          <Legend items={[[C.lent, 'Lent'], [C.onTime, 'Returned on time'], [C.late, 'Returned late']]} />
        </div>
        <MonthlyChart rows={s.monthly} />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className={`${card} space-y-3 p-4`}>
          <h3 className="text-sm font-semibold text-slate-200">Books on loan now</h3>
          <SplitBar empty="No books are on loan." parts={[{ label: 'On time', n: onTimeNow, color: C.onTime }, { label: 'Due within 3 days', n: l.due_soon, color: C.soon }, { label: 'Overdue', n: l.overdue, color: C.late }]} />
          <h3 className="pt-2 text-sm font-semibold text-slate-200">All returns</h3>
          <SplitBar empty="No books have been returned yet." parts={[{ label: 'On time', n: l.on_time, color: C.onTime }, { label: 'Late', n: l.late, color: C.late }]} />
        </section>
        <section className={`${card} space-y-2 p-4`}>
          <h3 className="text-sm font-semibold text-slate-200">The collection</h3>
          <Bars color="#a3e635" empty="The catalogue is empty." rows={c.media.map(m => ({ id: m.media, label: MEDIA_LABEL[m.media] ?? m.media, n: m.n }))} />
        </section>
        <section className={`${card} space-y-2 p-4`}>
          <h3 className="text-sm font-semibold text-slate-200">Borrowed most</h3>
          <Bars color={C.lent} empty="Nothing has been borrowed yet." rows={s.top.map(t => ({ id: t.id, label: t.title, n: t.n }))} onPick={onOpen} />
        </section>
        <section className={`${card} space-y-2 p-4`}>
          <h3 className="text-sm font-semibold text-slate-200">Loans by tag</h3>
          <Bars color={C.lent} empty="No tagged books have been borrowed yet." rows={s.byTag.map(t => ({ id: t.id, label: t.name, n: t.n, color: t.color }))} />
        </section>
      </div>
      <p className="text-[11px] text-slate-500">Counts include every loan since the library started. Who borrowed what is forgotten after the period in the library’s rules; the dates are kept, so these figures stay complete.</p>
    </div>
  );
}
