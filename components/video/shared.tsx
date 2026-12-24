'use client';

// Shared bits for the Video Studio screens.
import type { Manifest, Scene } from '@/lib/video/manifest';
import type { Snapshot, SnapStatement } from '@/lib/video/snapshot';

export { Modal, send } from '@/components/tasks/shared';
export type { Manifest, Scene, Snapshot, SnapStatement };

export type Status = 'snapshotting' | 'scripting' | 'script_review' | 'rendering' | 'final_review' | 'approved' | 'published' | 'unpublished' | 'failed' | 'cancelled';
export const STATUS: Record<Status, { label: string; cls: string }> = {
  snapshotting: { label: 'Taking a snapshot', cls: 'bg-slate-700/60 text-slate-200' },
  scripting: { label: 'Writing the script', cls: 'bg-slate-700/60 text-slate-200' },
  script_review: { label: 'Script review', cls: 'bg-amber-500/15 text-amber-200' },
  rendering: { label: 'Making the video', cls: 'bg-slate-700/60 text-slate-200' },
  final_review: { label: 'Final review', cls: 'bg-amber-500/15 text-amber-200' },
  approved: { label: 'Approved', cls: 'bg-blue-500/15 text-blue-200' },
  published: { label: 'Published', cls: 'bg-emerald-500/15 text-emerald-200' },
  unpublished: { label: 'Unpublished', cls: 'bg-slate-700/60 text-slate-300' },
  failed: { label: 'Failed', cls: 'bg-rose-500/15 text-rose-200' },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-800 text-slate-400' },
};
export const BUSY: Status[] = ['snapshotting', 'scripting', 'rendering'];
export const NEXT_STEP: Record<Status, string> = {
  snapshotting: 'Wait: a few seconds', scripting: 'Wait: about a minute', script_review: 'Review and approve the script',
  rendering: 'Wait: about 10 minutes', final_review: 'Watch it and approve, or request changes', approved: 'Publish it',
  published: 'Share the link', unpublished: 'Publish again, or delete', failed: 'Retry', cancelled: 'Delete, or start a new video',
};

export type Item = {
  id: string; origin: 'check' | 'ai' | 'render'; severity: 'blocking' | 'advisory'; code: string; scene: string | null; line: string | null;
  source: string | null; reason: string; fix: string | null; accepted_reason: string | null; accepted_at: string | null; accepted_by: string | null;
};
export type Cost = { mode: 'platform' | 'own' | 'off'; script: number; review: number; scene: number; left: number | null; limit: number | null; shared: number; exempt: boolean } | null;
export type Voice = { id: string; label: string };

export const inputCls = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none';
export const btn = 'rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50';
export const btnGhost = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-50';
export const btnDanger = 'rounded-lg border border-rose-500/40 px-3 py-1.5 text-sm text-rose-200 hover:bg-rose-500/10 disabled:opacity-50';
export const card = 'rounded-2xl border border-slate-800 bg-dr-card';

export const usd = (n: number) => n < 0.01 ? 'under 1¢' : n < 1 ? `about ${Math.round(n * 100)}¢` : `about $${n.toFixed(2)}`;
export const when = (d: string | null | undefined) => d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) : '';
export const mmss = (s: number | null | undefined) => s == null ? '' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export const plural = (n: number, w: string, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;
export const words = (s: string) => (s.match(/[\p{L}\p{N}'’-]+/gu) ?? []).length;
export const WPS = 2.6;   // words a second (lib/video/manifest.ts)
// A scene's estimated length: its lines plus the gaps the timeline adds (engine/timeline.mjs)
export const sceneSeconds = (s: Scene) => s.hidden ? 0 : Math.max(3, 0.5 + 0.7 + s.lines.reduce((n, l, i) => n + words(l.text) / WPS + (i ? 0.3 : 0), 0) + (['close', 'outro'].includes(s.onScreen.template) ? 3 : 0));

export function sceneLabel(s: Scene) {
  const o = s.onScreen;
  switch (o.template) {
    case 'intro': return 'Introduction';
    case 'opening': return 'The question';
    case 'context': return 'Why it matters';
    case 'overview': return 'All the arguments';
    case 'argument': return `${o.side === 'for' ? 'For' : 'Against'}: ${o.claim}`;
    case 'clash': return 'Exchanges';
    case 'voting': return 'Votes';
    case 'standing': return 'Where it stands';
    case 'close': return 'Close';
    case 'outro': return 'Finish';
    default: return s.id;
  }
}

export const KIND_LABEL: Record<string, string> = { claim: 'Claim', framework: 'Framework', warrant: 'Warrant', evidence: 'Evidence', impact: 'Impact', rebuttal: 'Rebuttal', turn: 'Turn', resolution: 'Resolution' };

export function StatusChip({ s, pct }: { s: Status; pct?: number | null }) {
  const st = STATUS[s] ?? { label: s, cls: 'bg-slate-800 text-slate-300' };
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>
    {BUSY.includes(s) && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" aria-hidden />}
    {st.label}{pct != null && BUSY.includes(s) ? ` · ${pct}%` : ''}
  </span>;
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'bad' | 'good'; children: React.ReactNode }) {
  const cls = { info: 'border-slate-700 bg-slate-900/60 text-slate-300', warn: 'border-amber-500/30 bg-amber-500/5 text-amber-100',
    bad: 'border-rose-500/30 bg-rose-500/5 text-rose-100', good: 'border-emerald-500/30 bg-emerald-500/5 text-emerald-100' }[tone];
  return <div className={`rounded-xl border px-3 py-2 text-sm ${cls}`}>{children}</div>;
}

export function Progress({ pct, step }: { pct: number; step?: string }) {
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-blue-500 transition-all duration-700" style={{ width: `${Math.max(3, pct)}%` }} />
      </div>
      {step && <p className="mt-1.5 text-xs text-slate-400">{step}{pct ? ` · ${pct}%` : ''}</p>}
    </div>
  );
}

export function CostLine({ cost, what }: { cost: Cost; what: 'new' | 'review' | 'scene' }) {
  if (!cost) return null;
  if (cost.mode === 'off') return <p className="text-xs text-slate-400">AI is switched off for this Society, so the script uses the debate’s own words. No AI cost.</p>;
  const amount = what === 'new' ? cost.script + cost.review : what === 'review' ? cost.review : cost.scene;
  return (
    <p className="text-xs text-slate-400">
      AI: {usd(amount)}{cost.mode === 'own' ? ' on your own AI account' : ''}.
      {cost.left != null && <> Credit left this month: ${cost.left.toFixed(2)}{cost.limit != null ? ` of $${cost.limit.toFixed(2)}` : ''}{cost.shared > 1 ? ` (shared by ${cost.shared} Societies)` : ''}.</>}
      {cost.left == null && cost.mode === 'platform' && <> {cost.exempt ? 'Not counted against the plan (Sys Admin).' : 'No monthly limit at the moment.'}</>}
    </p>
  );
}
