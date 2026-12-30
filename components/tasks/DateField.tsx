'use client';

import { useRef, useState } from 'react';
import { fmtDay } from './shared';
import { readPastedDate } from './pasteSubtasks';

// A date shown as dd-mmm-yy (15-Jan-27). Type it in any usual way (15/1/27,
// 15 Jan, 2027-01-15, 15-Jan-27) or pick it from the calendar. value: YYYY-MM-DD or ''.
export default function DateField({ value, onChange, className = '', label, disabled }: {
  value: string; onChange: (v: string) => void; className?: string; label: string; disabled?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);   // while typing
  const [bad, setBad] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  function commit() {
    if (text === null) return;
    const t = text.trim();
    const d = t ? readPastedDate(t) : '';
    if (d === null) { setBad(true); return; }
    setBad(false); setText(null);
    if (d !== value) onChange(d);
  }
  return (
    <span className="relative flex items-center">
      <input value={text ?? fmtDay(value || null)} disabled={disabled} aria-label={label} placeholder="dd-mmm-yy" aria-invalid={bad || undefined}
        title={bad ? 'That date wasn’t understood: try 15-Jan-27 or 15/01/2027' : undefined}
        onChange={e => { setText(e.target.value); setBad(false); }} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape' && text !== null) { e.stopPropagation(); setText(null); setBad(false); } }}
        className={`${className} pr-7 ${bad ? '!border-rose-500' : ''}`} />
      {!disabled && <>
        <button type="button" tabIndex={-1} aria-label={`Choose ${label.toLowerCase()} from a calendar`} title="Calendar"
          onClick={() => { const p = picker.current; if (!p) return; try { p.showPicker(); } catch { p.focus(); p.click(); } }}
          className="absolute right-1.5 text-xs text-slate-500 hover:text-slate-200">📅</button>
        <input ref={picker} type="date" tabIndex={-1} aria-hidden value={value} onChange={e => { setText(null); setBad(false); onChange(e.target.value); }}
          className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0" />
      </>}
    </span>
  );
}
