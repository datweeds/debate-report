'use client';

import { useEffect, useState } from 'react';

// Public holidays on the calendar: off by default. Whether they show, and for which country and
// region, is the viewer's own choice, kept in this browser (it's about where they are, not the Society).

export type Holiday = { date: string; name: string; kind: 'public' | 'observance' };
type Country = { code: string; name: string; regions: { code: string; name: string }[] };
type Prefs = { on: boolean; region: string; observances: boolean };

const KEY = 'nv.calendarHolidays';
// A first guess at the country, from the browser's language (en-GB -> GB)
const guess = () => (typeof navigator !== 'undefined' && /-([A-Z]{2})\b/.exec(navigator.language)?.[1]) || 'GB';
function readPrefs(): Prefs {
  const base = { on: false, region: guess(), observances: false };
  if (typeof window === 'undefined') return base;
  try { return { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return base; }
}

let countriesCache: Promise<Country[]> | null = null;
const loadCountries = () => (countriesCache ??= fetch('/api/holidays?countries=1').then(r => (r.ok ? r.json() : { countries: [] })).then(d => d.countries as Country[]));

export function useHolidays(from: string, to: string) {
  const [prefs, setPrefsState] = useState<Prefs>(readPrefs);
  const [list, setList] = useState<{ q: string; holidays: Holiday[] }>({ q: '', holidays: [] });
  const q = `region=${prefs.region}&from=${from}&to=${to}${prefs.observances ? '&observances=1' : ''}`;
  useEffect(() => {
    if (!prefs.on) return;
    let live = true;
    fetch(`/api/holidays?${q}`).then(r => (r.ok ? r.json() : { holidays: [] }))
      .then(d => { if (live) setList({ q, holidays: d.holidays ?? [] }); }).catch(() => {});
    return () => { live = false; };
  }, [prefs.on, q]);
  const setPrefs = (p: Partial<Prefs>) => setPrefsState(old => {
    const next = { ...old, ...p };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  });
  const holidays = prefs.on && list.q === q ? list.holidays : [];
  return { prefs, setPrefs, holidays, on: (key: string) => holidays.filter(h => h.date === key) };
}

export function HolidayControls({ prefs, setPrefs }: { prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void }) {
  const [countries, setCountries] = useState<Country[]>([]);
  useEffect(() => { if (prefs.on) loadCountries().then(setCountries).catch(() => {}); }, [prefs.on]);
  const [cc, rc] = prefs.region.split('-');
  const country = countries.find(c => c.code === cc);
  const region = country?.regions.find(r => r.code === rc);
  const sel = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none';
  return (
    <span className="flex items-center gap-1">
      <label className="flex items-center gap-1.5 text-xs text-slate-400" title="Public and bank holidays where you are">
        <input type="checkbox" checked={prefs.on} onChange={e => setPrefs({ on: e.target.checked })} className="accent-rose-500" /> Holidays
      </label>
      {prefs.on && (
        <details className="relative">
          <summary className="cursor-pointer list-none rounded-lg border border-slate-700 px-2 py-1 text-xs text-rose-200 hover:border-slate-500" title="Choose the country for holidays">
            {country ? (region ? `${country.code} · ${region.name}` : country.name) : cc} ▾
          </summary>
          <div className="absolute right-0 z-30 mt-1 w-64 space-y-2 rounded-xl border border-slate-700 bg-dr-card p-3 shadow-2xl">
            <label className="block text-xs text-slate-400">Country
              <select value={cc} onChange={e => setPrefs({ region: e.target.value })} className={`${sel} mt-1`}>
                {!country && <option value={cc}>{cc}</option>}
                {countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </label>
            {country && country.regions.length > 0 && (
              <label className="block text-xs text-slate-400">Region
                <select value={rc ?? ''} onChange={e => setPrefs({ region: e.target.value ? `${cc}-${e.target.value}` : cc })} className={`${sel} mt-1`}>
                  <option value="">Nationwide holidays only</option>
                  {country.regions.map(r => <option key={r.code} value={r.code}>{r.name}</option>)}
                </select>
              </label>
            )}
            <label className="flex items-start gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={prefs.observances} onChange={e => setPrefs({ observances: e.target.checked })} className="mt-0.5 accent-rose-500" />
              <span>Also show observances: days marked but not a holiday, like Mother’s Day</span>
            </label>
            <p className="text-[10px] leading-snug text-slate-500">
              Only you see these, on this device. Holiday data from <a href="https://github.com/commenthol/date-holidays" target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-300">date-holidays</a>, based on Wikipedia, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-300">CC BY-SA 4.0</a>.
            </p>
          </div>
        </details>
      )}
    </span>
  );
}
