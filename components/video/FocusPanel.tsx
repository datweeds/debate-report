'use client';

// "Arguments in focus": the script writer's plan, which a Society Admin can change. Every claim
// is listed with its activity (votes, chat messages, replies, statements under it); ticking a
// different set and saving makes a new version, with new scenes written for new claims.
import { useState } from 'react';
import { btn, btnGhost, card, plural, CostLine, type Cost } from './shared';

export type ClaimActivity = { ref: string; side: 'for' | 'against'; title: string; votes: number; chat: number; replies: number; beneath: number; score: number };

export default function FocusPanel({ activity, current, suggested, locked, busy, dirty, cost, onSave }: {
  activity: ClaimActivity[]; current: string[]; suggested: number; locked: boolean; busy: boolean; dirty: boolean; cost: Cost;
  onSave: (refs: string[]) => void;
}) {
  const [pick, setPick] = useState<string[]>(current);
  const [open, setOpen] = useState(false);
  const changed = pick.slice().sort().join() !== current.slice().sort().join();
  const fresh = pick.filter(r => !current.includes(r)).length;
  const toggle = (r: string) => setPick(p => p.includes(r) ? p.filter(x => x !== r) : [...p, r]);
  const col = (side: 'for' | 'against') => {
    const list = activity.filter(a => a.side === side);
    return (
      <div>
        <h4 className={`text-xs font-semibold uppercase tracking-wide ${side === 'for' ? 'text-blue-300' : 'text-rose-300'}`}>
          {side === 'for' ? 'For' : 'Against'} · {plural(list.length, 'argument')}
        </h4>
        <ul className="mt-1.5 space-y-1">
          {list.map(a => (
            <li key={a.ref}>
              <label className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2 text-sm ${pick.includes(a.ref) ? 'border-blue-500/50 bg-blue-500/10' : 'border-slate-800 hover:border-slate-700'}`}>
                <input type="checkbox" className="mt-1" checked={pick.includes(a.ref)} disabled={locked} onChange={() => toggle(a.ref)} />
                <span className="min-w-0 flex-1">
                  <span className="mr-1.5 text-[11px] font-semibold text-slate-500">{a.ref}</span>
                  <span className="text-slate-200">{a.title}</span>
                  <span className="mt-0.5 block text-[11px] text-slate-500">
                    Activity {a.score}: {plural(a.votes, 'vote')}, {plural(a.chat, 'chat message')}, {plural(a.replies, 'reply', 'replies')}, {a.beneath} more under it
                  </span>
                </span>
              </label>
            </li>
          ))}
          {!list.length && <li className="text-xs text-slate-500">None yet.</li>}
        </ul>
      </div>
    );
  };
  return (
    <section className={`${card} p-3`} aria-label="Arguments in focus">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-slate-100">Arguments in focus</h3>
        <span className="text-xs text-slate-400">{current.join(', ') || 'none'} · the video opens with a quick look at all {activity.length}, then looks closely at these</span>
        <button type="button" className="ml-auto text-xs text-blue-300 hover:underline" onClick={() => setOpen(o => !o)}>{open ? 'Hide' : locked ? 'See why' : 'Change'}</button>
      </div>
      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-slate-400">
            Chosen by activity: each vote and chat message counts 1, each rebuttal or turn 3, and each other statement under the claim 1, across its whole branch.
            Each side gets at least its most active argument. A video of this length usually focuses on {suggested}; more makes it longer.
          </p>
          <div className="grid gap-4 md:grid-cols-2">{col('for')}{col('against')}</div>
          {!locked && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
              <button type="button" className={btn} disabled={busy || dirty || !changed || !pick.length} title={dirty ? 'Save or discard your other changes first' : undefined}
                onClick={() => onSave(pick)}>{busy ? 'Writing the new scenes…' : `Focus on ${plural(pick.length, 'argument')}`}</button>
              {changed && <button type="button" className={btnGhost} disabled={busy} onClick={() => setPick(current)}>Undo</button>}
              <span className="text-xs text-slate-500">{changed ? `${fresh ? `${plural(fresh, 'new scene')} will be written; ` : ''}scenes for arguments you keep stay as they are. A new version is saved.` : ''}</span>
              {changed && fresh > 0 && <CostLine cost={cost} what="scene" />}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
