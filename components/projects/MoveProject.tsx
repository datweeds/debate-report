'use client';

import { useEffect, useState } from 'react';
import { inputCls, Sheet } from './shared';

type Person = { id: string; handle: string | null; name: string | null };
type Impact = { removed: (Person & { tasks: number })[]; manager: Person | null; documentLinks: number };
type Target = { id: number; name: string; projects_on: boolean };

const who = (p: Person) => p.name ? `${p.name}${p.handle ? ` (@${p.handle})` : ''}` : p.handle ? `@${p.handle}` : 'A former member';

// A Society Admin moves a project, with all its tasks, to another Society they run.
// Before moving, it shows who will lose their task allocations (not in the new Society).
export default function MoveProject({ base, name, onClose, onMoved }: {
  base: string; name: string; onClose: () => void; onMoved: (url: string) => void;
}) {
  const [societies, setSocieties] = useState<Target[] | null>(null);
  const [sealed, setSealed] = useState(false);
  const [to, setTo] = useState('');
  const [impact, setImpact] = useState<Impact | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${base}/move`).then(r => r.ok ? r.json() : null)
      .then(d => { setSocieties(d?.societies ?? []); setSealed(!!d?.sealed); }).catch(() => setSocieties([]));
  }, [base]);

  useEffect(() => {
    setImpact(null); setError('');
    if (!to) return;
    let stale = false;
    fetch(`${base}/move?to=${to}`).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (stale) return;
      if (r.ok) setImpact(d.impact); else setError(d.error ?? 'Could not check the move');
    }).catch(() => {});
    return () => { stale = true; };
  }, [base, to]);

  const target = societies?.find(s => String(s.id) === to);
  const losses = !!impact && (impact.removed.length > 0 || !!impact.manager);

  async function move() {
    if (!target || !impact) return;
    if (losses && !confirm(`Move “${name}” to ${target.name}? The task allocations listed will be removed.`)) return;
    setBusy(true); setError('');
    const r = await fetch(`${base}/move`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ targetSocietyId: target.id }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(d.error ?? 'The move failed'); return; }
    onMoved(d.url);
  }

  return (
    <Sheet title="Move project to another Society" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-400">
          “{name}” moves with all its tasks, groups, status reports and RAID items. People keep their tasks if they belong to the
          Society it moves to; anyone who doesn’t loses their allocation.
        </p>
        {sealed ? (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">This project is sealed. Unseal it first (Project settings), then move it.</p>
        ) : societies === null ? (
          <p className="text-xs text-slate-500">Loading…</p>
        ) : !societies.length ? (
          <p className="text-xs text-slate-500">You aren’t a Society Admin of any other Society, so there’s nowhere to move it.</p>
        ) : (
          <label className="block text-xs text-slate-400">Move to
            <select value={to} onChange={e => setTo(e.target.value)} className={`${inputCls} mt-1`}>
              <option value="">Choose a Society…</option>
              {societies.map(s => <option key={s.id} value={s.id}>{s.name}{s.projects_on ? '' : ' (Projects switched off)'}</option>)}
            </select>
          </label>
        )}

        {target && !target.projects_on && (
          <p className="text-xs text-amber-300">{target.name} has Projects switched off. Turn it on in that Society’s Features first.</p>
        )}
        {target && impact && (
          losses ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100 space-y-1">
              <p className="font-semibold">⚠ These people aren’t in {target.name}, so they’ll lose their place in the project:</p>
              <ul className="list-disc pl-5 space-y-0.5">
                {impact.manager && <li>{who(impact.manager)}: no longer Project Manager</li>}
                {impact.removed.map(p => <li key={p.id}>{who(p)}: removed from {p.tasks} task{p.tasks === 1 ? '' : 's'}</li>)}
              </ul>
              <p className="text-amber-200/80">To keep them, add them to {target.name} before moving.</p>
            </div>
          ) : (
            <p className="text-xs text-emerald-300">Everyone allocated to its tasks is in {target.name}: their tasks carry on.</p>
          )
        )}
        {target && impact && impact.documentLinks > 0 && (
          <p className="text-xs text-slate-400">{impact.documentLinks} task{impact.documentLinks === 1 ? ' links' : 's link'} to a document that stays here; {impact.documentLinks === 1 ? 'that link' : 'those links'} will be removed. Move the documents too if you want them.</p>
        )}
        <p className="text-[11px] text-slate-500">Members’ own categories on these tasks are personal to this Society and aren’t carried over.</p>
        {error && <p className="text-xs text-rose-400">{error}</p>}
        <div className="flex items-center gap-2">
          <button onClick={move} disabled={busy || !target || !impact || !target.projects_on || sealed}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">
            {busy ? 'Moving…' : 'Move project'}
          </button>
          <button onClick={onClose} className="px-2 text-sm text-slate-500 hover:text-slate-300">Cancel</button>
        </div>
      </div>
    </Sheet>
  );
}
