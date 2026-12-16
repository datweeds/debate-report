'use client';

// System Admin → Top tips: create, edit, reorder, switch off and delete the tips
// members see on Home. Each is about a Society tool, a menu option or a feature.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { TipCard } from '@/components/tips/TopTips';
import { KIND_LABEL, paragraphs, targetLabel, TIP_TARGETS, type Tip, type TipKind } from '@/lib/tipTargets';

type Draft = Omit<Tip, 'id'> & { id?: number };

const blank = (sort: number): Draft => ({
  kind: 'item', target: TIP_TARGETS.item[0].key, audience: 'all', title: '', body: '',
  guide_href: '', guide_label: '', sort_order: sort, active: true,
});

const GUIDES = [
  ['/guides/member', 'Member guide'], ['/guides/admin', 'Admin guide'], ['/guides/debate', 'Debate guide'],
  ['/guides/projects', 'Project Manager’s guide'], ['/guides/guest', 'Guest guide'],
];

export default function TipsTab() {
  const [tips, setTips] = useState<Tip[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<'' | TipKind>('');

  const load = useCallback(() => fetch('/api/admin/tips')
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(d => setTips(d.tips))
    .catch(() => setError('Couldn’t load the tips')), []);
  useEffect(() => {
    fetch('/api/admin/tips')
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(d => setTips(d.tips))
      .catch(() => setError('Couldn’t load the tips'));
  }, []);

  const nextSort = useMemo(() => (tips?.reduce((m, t) => Math.max(m, t.sort_order), 0) ?? 0) + 10, [tips]);

  async function save() {
    if (!editing) return;
    setSaving(true); setError('');
    const r = await fetch(editing.id ? `/api/admin/tips/${editing.id}` : '/api/admin/tips', {
      method: editing.id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(editing),
    });
    const d = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) { setError(d.error ?? 'Couldn’t save the tip'); return; }
    setEditing(null);
    load();
  }

  async function remove(t: Tip) {
    if (!confirm(`Delete the tip “${t.title}”? This can’t be undone.`)) return;
    const r = await fetch(`/api/admin/tips/${t.id}`, { method: 'DELETE' });
    if (r.ok) { if (editing?.id === t.id) setEditing(null); load(); } else setError('Couldn’t delete the tip');
  }

  async function quick(t: Tip, patch: Partial<Tip>) {
    const r = await fetch(`/api/admin/tips/${t.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...t, ...patch }) });
    if (r.ok) load(); else setError((await r.json().catch(() => ({}))).error ?? 'Couldn’t save the tip');
  }

  // Swap places with the tip above or below
  async function move(i: number, by: -1 | 1) {
    if (!tips) return;
    const a = tips[i], b = tips[i + by];
    if (!a || !b) return;
    const sa = a.sort_order === b.sort_order ? a.sort_order + by : b.sort_order;
    await Promise.all([quick(a, { sort_order: sa }), quick(b, { sort_order: a.sort_order })]);
  }

  if (!tips) return error ? <p className="text-sm text-rose-400">{error}</p> : <div className="h-40 animate-pulse rounded-2xl bg-slate-800/40" />;

  const input = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none';
  const label = 'block text-xs font-medium text-slate-400';
  const shown = tips.filter(t => !filter || t.kind === filter);
  const active = tips.filter(t => t.active);
  const paraCount = editing ? paragraphs(editing.body).length : 0;

  return (
    <div className="space-y-6">
      {editing ? (
        <div className="grid gap-6 rounded-2xl border border-slate-800 bg-dr-card p-5 lg:grid-cols-2">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">{editing.id ? 'Edit tip' : 'New tip'}</h3>
            <div className="grid grid-cols-2 gap-3">
              <label className={label}>About a
                <select value={editing.kind} className={`${input} mt-1`}
                  onChange={e => { const kind = e.target.value as TipKind; setEditing({ ...editing, kind, target: TIP_TARGETS[kind][0].key }); }}>
                  {(Object.keys(TIP_TARGETS) as TipKind[]).map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                </select>
              </label>
              <label className={label}>Which
                <select value={editing.target} onChange={e => setEditing({ ...editing, target: e.target.value })} className={`${input} mt-1`}>
                  {TIP_TARGETS[editing.kind].map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
                </select>
              </label>
            </div>
            <label className={label}>Title
              <input value={editing.title} maxLength={120} onChange={e => setEditing({ ...editing, title: e.target.value })} className={`${input} mt-1`} />
            </label>
            <label className={label}>
              Tip: up to 2 paragraphs, separated by a blank line. Describe an example of when it helps, then how to do it.
              <textarea value={editing.body} rows={10} maxLength={1500} onChange={e => setEditing({ ...editing, body: e.target.value })} className={`${input} mt-1`} />
              <span className={`mt-1 block ${paraCount > 2 || editing.body.length > 1500 ? 'text-rose-400' : 'text-slate-500'}`}>
                {paraCount} paragraph{paraCount === 1 ? '' : 's'} · {editing.body.length}/1500 characters
              </span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className={label}>Guide link (page and section)
                <input value={editing.guide_href ?? ''} placeholder="/guides/member#talk" list="tip-guides"
                  onChange={e => setEditing({ ...editing, guide_href: e.target.value })} className={`${input} mt-1`} />
                <datalist id="tip-guides">{GUIDES.map(([h, l]) => <option key={h} value={h}>{l}</option>)}</datalist>
              </label>
              <label className={label}>Link text (“For more, read the …”)
                <input value={editing.guide_label ?? ''} placeholder="Member guide" maxLength={80}
                  onChange={e => setEditing({ ...editing, guide_label: e.target.value })} className={`${input} mt-1`} />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className={label}>Shown to
                <select value={editing.audience} onChange={e => setEditing({ ...editing, audience: e.target.value as Tip['audience'] })} className={`${input} mt-1`}>
                  <option value="all">Everyone</option>
                  <option value="admin">Society Admins</option>
                </select>
              </label>
              <label className={label}>Order
                <input type="number" value={editing.sort_order} onChange={e => setEditing({ ...editing, sort_order: Number(e.target.value) })} className={`${input} mt-1`} />
              </label>
              <label className="mt-6 flex items-center gap-2 text-sm text-slate-300">
                <input type="checkbox" checked={editing.active} onChange={e => setEditing({ ...editing, active: e.target.checked })} className="accent-blue-500" />
                Shown
              </label>
            </div>
            {error && <p className="text-sm text-rose-400">{error}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={save} disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">{saving ? 'Saving…' : 'Save tip'}</button>
              <button type="button" onClick={() => { setEditing(null); setError(''); }}
                className="rounded-lg border border-slate-700 px-4 py-1.5 text-sm text-slate-300 hover:text-slate-100">Cancel</button>
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-slate-400">Preview</p>
            <TipCard tip={{ ...editing, title: editing.title || 'Title', body: editing.body || 'The tip…' }}
              n={editing.id ? Math.max(1, active.findIndex(t => t.id === editing.id) + 1) : active.length + 1}
              total={editing.id ? active.length : active.length + 1} />
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(['', 'item', 'menu', 'feature'] as const).map(k => (
              <button key={k} type="button" onClick={() => setFilter(k)}
                className={`rounded-full border px-3 py-1 text-xs ${filter === k ? 'border-blue-500 bg-blue-500/15 text-blue-200' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}>
                {k ? KIND_LABEL[k] : 'All'} ({k ? tips.filter(t => t.kind === k).length : tips.length})
              </button>
            ))}
          </div>
          <button type="button" onClick={() => { setError(''); setEditing(blank(nextSort)); }}
            className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-500">+ New tip</button>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-dr-card">
        <p className="border-b border-slate-800 px-4 py-2 text-xs text-slate-500">
          {active.length} of {tips.length} tips shown to members, in this order. Society Admins see every tip; other members don’t see those marked Society Admins.
        </p>
        <ul className="divide-y divide-slate-800">
          {shown.map(t => {
            const i = tips.indexOf(t);
            return (
              <li key={t.id} className={`flex items-start gap-3 px-4 py-3 ${t.active ? '' : 'opacity-50'}`}>
                <div className="flex flex-col">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="px-1 text-xs text-slate-500 hover:text-slate-200 disabled:opacity-30">▲</button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === tips.length - 1} aria-label="Move down" className="px-1 text-xs text-slate-500 hover:text-slate-200 disabled:opacity-30">▼</button>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-100">{t.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {KIND_LABEL[t.kind]}: {targetLabel(t.kind, t.target)}
                    {t.audience === 'admin' && <span className="ml-2 rounded bg-violet-500/15 px-1.5 py-px text-violet-300">Society Admins</span>}
                    {!t.active && <span className="ml-2 rounded bg-slate-700/50 px-1.5 py-px text-slate-300">Hidden</span>}
                    {t.guide_href && <span className="ml-2">→ {t.guide_href}</span>}
                  </p>
                </div>
                <div className="flex flex-shrink-0 items-center gap-3 text-xs">
                  <button type="button" onClick={() => quick(t, { active: !t.active })} className="text-slate-400 hover:text-slate-200">{t.active ? 'Hide' : 'Show'}</button>
                  <button type="button" onClick={() => { setError(''); setEditing({ ...t }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="text-blue-400 hover:text-blue-300">Edit</button>
                  <button type="button" onClick={() => remove(t)} className="text-rose-400 hover:text-rose-300">Delete</button>
                </div>
              </li>
            );
          })}
          {!shown.length && <li className="px-4 py-6 text-center text-sm text-slate-500">No tips here yet.</li>}
        </ul>
      </div>
    </div>
  );
}
