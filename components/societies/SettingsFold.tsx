'use client';

import { useState } from 'react';

// Collapsible settings for the Manage Society page. Which sub-sections are open is remembered
// on this device. Closed sub-sections stay mounted, so nothing typed is lost by closing one.
const KEY = 'dr:society-settings-open';
const DEFAULT_OPEN = ['details'];

function stored(): string[] {
  if (typeof window === 'undefined') return DEFAULT_OPEN;
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : DEFAULT_OPEN;
  } catch { return DEFAULT_OPEN; }
}

function remember(id: string, open: boolean) {
  try {
    const set = new Set(stored());
    if (open) set.add(id); else set.delete(id);
    window.localStorage.setItem(KEY, JSON.stringify([...set]));
  } catch { /* private mode: just don't remember */ }
}

export function SettingsGroup({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="px-1 pt-2">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-slate-300">{title}</h2>
        <p className="text-xs text-slate-500">{hint}</p>
      </div>
      {children}
    </section>
  );
}

export function SettingsFold({ id, title, hint, badge, forceOpen, danger, children }: {
  id: string; title: string; hint?: string; badge?: React.ReactNode; forceOpen?: boolean; danger?: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(() => !!forceOpen || stored().includes(id));
  function toggle() {
    setOpen(o => { remember(id, !o); return !o; });
  }
  return (
    <div className={`rounded-2xl border bg-dr-card ${danger ? 'border-rose-500/30' : 'border-slate-800'}`}>
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls={`fold-${id}`}
        className={`flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-slate-800/40 ${open ? 'rounded-t-2xl' : 'rounded-2xl'}`}>
        <span aria-hidden className={`text-xs text-slate-500 transition-transform ${open ? 'rotate-90' : ''}`}>▸</span>
        <span className="min-w-0 flex-1">
          <span className={`text-sm font-semibold ${danger ? 'text-rose-200' : 'text-slate-200'}`}>{title}</span>
          {badge && <span className="ml-2 align-middle">{badge}</span>}
          {hint && <span className="block truncate text-xs text-slate-500">{hint}</span>}
        </span>
      </button>
      <div id={`fold-${id}`} hidden={!open} className="settings-fold-body border-t border-slate-800 px-5 pb-5 pt-4">
        {children}
      </div>
    </div>
  );
}
