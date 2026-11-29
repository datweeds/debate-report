'use client';

import { useState } from 'react';
import PlaceSearch from './PlaceSearch';
import { addMyArea, removeMyArea, useMyAreas, LEVEL_LABEL, MAX_AREAS } from './myArea';

// Profile: my areas (adults only): up to 5 places you're interested in, such as
// where you live and where you work. Kept only on this device; new.vote never learns them.
export default function MyAreaCard() {
  const mine = useMyAreas();
  const [adding, setAdding] = useState(false);
  const full = mine.length >= MAX_AREAS;
  return (
    <div className="space-y-3" id="my-area">
      <p className="text-xs text-slate-400">
        Optional. Up to {MAX_AREAS} places you&apos;re interested in, such as where you live and where you work, used only to suggest
        Societies near them. They&apos;re stored <strong className="text-slate-200">only on this device</strong>: new.vote never sees them,
        so you&apos;ll need to set them on each device you use.
      </p>
      {mine.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {mine.map(a => (
            <li key={a.id} className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200">
              {a.label} <span className="text-xs text-slate-500">({LEVEL_LABEL[a.level] ?? a.level})</span>
              <button type="button" onClick={() => removeMyArea(a.id)} aria-label={`Remove ${a.label}`} className="text-slate-500 hover:text-slate-200">×</button>
            </li>
          ))}
        </ul>
      )}
      {!mine.length || adding ? (
        <PlaceSearch precision autoFocus={adding} placeholder="Type a town, city or county…" onPick={a => { addMyArea(a); setAdding(false); }} />
      ) : !full ? (
        <button type="button" onClick={() => setAdding(true)} className="text-xs text-blue-400 hover:text-blue-300">+ Add another area</button>
      ) : <p className="text-xs text-slate-500">That&apos;s the most areas you can keep. Remove one to add another.</p>}
    </div>
  );
}
