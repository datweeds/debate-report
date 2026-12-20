'use client';

// Top tips: a popup on Home with a tip about a Society tool, a menu option or a feature.
// On for every signed-in member until they tick No more tips (or switch tips off in
// the footer), or until they've seen every tip. A tip shows on every third visit to Home
// (never the first; the server counts visits). Each tip shown is marked seen, and the
// next one shown starts at the first not yet seen.
// Events: 'nv:tips-open' opens tips now (the footer switch);
//         'nv:tips-state' { off } tells the footer the popup changed the setting.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { NvMark } from '@/components/NvMark';
import CloseButton from '@/components/ui/CloseButton';
import { KIND_LABEL, paragraphs, targetLabel, type Tip } from '@/lib/tipTargets';

export const TIPS_OPEN = 'nv:tips-open';
export const TIPS_STATE = 'nv:tips-state';

type TipsData = { tips: Tip[]; seen: number[]; off: boolean; enabled: boolean };

export async function loadTips(): Promise<TipsData | null> {
  try {
    const r = await fetch('/api/tips', { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

export function saveTipState(body: { off?: boolean; seen?: number; reset?: boolean }) {
  return fetch('/api/tips', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
}

/** One tip, as it appears in the popup (also the Sys Admin's preview). */
export function TipCard({ tip, n, total, onGuide, children, headerRight }: {
  tip: Pick<Tip, 'kind' | 'target' | 'title' | 'body' | 'guide_href' | 'guide_label'>;
  n: number; total: number; onGuide?: () => void; children?: React.ReactNode; headerRight?: React.ReactNode;
}) {
  const href = tip.guide_href;
  const external = !!href && /^https:/.test(href);
  const linkCls = 'inline-flex items-center gap-1 text-sm font-medium text-blue-400 hover:text-blue-300 hover:underline underline-offset-4';
  return (
    <div className="rounded-2xl border border-blue-500/25 bg-dr-card shadow-2xl shadow-black/50">
      <div className="flex items-center gap-3 border-b border-blue-900/20 px-5 py-3">
        <NvMark className="h-7 w-auto" title="new.vote" />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">💡 Top tip</p>
          <p className="text-xs text-slate-500">Tip {n} of {total} · {KIND_LABEL[tip.kind]}: {targetLabel(tip.kind, tip.target)}</p>
        </div>
        {headerRight}
      </div>
      <div className="space-y-3 px-5 py-4">
        <h2 id="top-tip-title" className="text-lg font-semibold text-slate-100">{tip.title}</h2>
        {paragraphs(tip.body).map((p, i) => <p key={i} className="text-sm leading-relaxed text-slate-300">{p}</p>)}
        {href && (
          <p>
            {external
              ? <a href={href} target="_blank" rel="noopener noreferrer" className={linkCls}>For more, read the {tip.guide_label || 'guide'} ↗</a>
              : <Link href={href} onClick={onGuide} className={linkCls}>For more, read the {tip.guide_label || 'guide'} →</Link>}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

export default function TopTips() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const [data, setData] = useState<TipsData | null>(null);
  const [idx, setIdx] = useState<number | null>(null);
  const [noMore, setNoMore] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const show = useCallback((d: TipsData, i: number) => {
    const t = d.tips[i];
    const fresh = !!t && !d.seen.includes(t.id);
    setData(fresh ? { ...d, seen: [...d.seen, t.id] } : d);
    setIdx(i);
    if (fresh) saveTipState({ seen: t.id });
  }, []);

  // Open at the first tip not yet seen, if tips are on. From Home, only on the visits
  // the server picks (every third).
  const openTips = useCallback(async (homeVisit = false) => {
    const d = await loadTips();
    if (!d?.enabled) return;
    if (homeVisit) {
      const r = await fetch('/api/tips', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visit: true }) })
        .then(x => x.ok ? x.json() : null).catch(() => null);
      if (!r?.show) return;
    }
    const i = d.tips.findIndex(t => !d.seen.includes(t.id));
    if (i >= 0) { setNoMore(false); show(d, i); }
  }, [show]);

  // Every visit to Home
  useEffect(() => {
    if (loading || !user || pathname !== '/') return;
    const t = setTimeout(() => openTips(true), 600);   // let the page settle first
    return () => clearTimeout(t);
  }, [loading, user, pathname, openTips]);

  // Switched on from the footer: show one straight away
  useEffect(() => {
    const on = () => { openTips(); };
    window.addEventListener(TIPS_OPEN, on);
    return () => window.removeEventListener(TIPS_OPEN, on);
  }, [openTips]);

  const close = useCallback(() => setIdx(null), []);
  useEffect(() => {
    if (idx === null) return;
    boxRef.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [idx, close]);

  if (idx === null || !data?.tips[idx]) return null;
  const total = data.tips.length;

  function toggleNoMore(off: boolean) {
    setNoMore(off);
    saveTipState({ off });
    window.dispatchEvent(new CustomEvent(TIPS_STATE, { detail: { off } }));
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-3 backdrop-blur-sm sm:items-center sm:p-6"
      onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div ref={boxRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="top-tip-title"
        className="w-full max-w-lg outline-none">
        <TipCard tip={data.tips[idx]} n={idx + 1} total={total} onGuide={close}
          headerRight={<CloseButton onClick={close} label="Close the tip" />}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-blue-900/20 px-5 py-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-400">
              <input type="checkbox" checked={noMore} onChange={e => toggleNoMore(e.target.checked)} className="accent-blue-500" />
              No more tips
            </label>
            <div className="flex items-center gap-2">
              <button type="button" onClick={close}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:border-slate-500 hover:text-slate-100">Close</button>
              {total > 1 && (
                <button type="button" onClick={() => show(data, (idx + 1) % total)}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-500">
                  {idx + 1 === total ? 'Back to tip 1' : 'Next tip →'}
                </button>
              )}
            </div>
          </div>
        </TipCard>
      </div>
    </div>
  );
}
