'use client';

import { useState } from 'react';
import Link from 'next/link';
import PlaceSearch from './PlaceSearch';
import { shortName, type Area, type AreaFilter } from './myArea';

// Area filter (adults only): any area; Societies for all my areas, or one of them;
// or in another area. Choosing another area never changes my areas.
export default function AreaFilterControl({ value, onChange, mine, compact, onNavigate }: {
  value: AreaFilter; onChange: (f: AreaFilter) => void; mine: Area[]; compact?: boolean; onNavigate?: () => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const cls = compact
    ? 'w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-300 focus:border-blue-500 focus:outline-none'
    : 'w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-300 focus:border-blue-500 focus:outline-none';
  const v = value.mode === 'mine' ? (value.only ? `one:${value.only}` : 'mine') : value.mode;
  const allLabel = mine.length === 1 ? `For my area: ${shortName(mine[0])}` : `For my areas: ${shortName(mine[0] ?? { label: '' } as Area)} + ${mine.length - 1} more`;
  return (
    <div className="space-y-1.5">
      <select value={v} aria-label="Area" className={cls}
        onChange={e => {
          const m = e.target.value;
          setChoosing(false);
          if (m === 'any') onChange({ mode: 'any' });
          else if (m === 'mine') onChange({ mode: 'mine' });
          else if (m.startsWith('one:')) onChange({ mode: 'mine', only: m.slice(4) });
          else if (m === 'choose') setChoosing(true);
        }}>
        <option value="any">Any area</option>
        {mine.length > 0 && <option value="mine">{allLabel}</option>}
        {mine.length > 1 && mine.map(a => <option key={a.id} value={`one:${a.id}`}>Only {shortName(a)}</option>)}
        {value.mode === 'in' && <option value="in">In {shortName(value.area)}</option>}
        <option value="choose">{value.mode === 'in' ? 'Choose another area…' : 'In an area…'}</option>
      </select>
      {choosing && <PlaceSearch autoFocus onPick={a => { onChange({ mode: 'in', area: a }); setChoosing(false); }} />}
      {!mine.length && !choosing && (
        <p className={`${compact ? 'text-[10px]' : 'text-xs'} text-slate-500`}>
          <Link href="/profile#my-area" onClick={onNavigate} className="text-blue-400 hover:text-blue-300">Set your areas</Link> to find local Societies.
        </p>
      )}
    </div>
  );
}
