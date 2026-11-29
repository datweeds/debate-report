'use client';

import { useEffect, useState } from 'react';

// My areas: up to 5 places a member is interested in, kept only in this browser
// and never sent to new.vote. Matching against Societies' Areas happens here,
// using the public list of Societies' Areas.
export type Area = { id: string; label: string; level: string; path: string };
// mine: Societies for any of my areas (or just one of them, `only`); in: Societies in a chosen area
export type AreaFilter = { mode: 'any' } | { mode: 'mine'; only?: string } | { mode: 'in'; area: Area };
const KEY = 'nv_my_areas';
const OLD_KEY = 'nv_my_area';   // a single area, before several were allowed
const EVENT = 'nv:my-area';
export const MAX_AREAS = 5;
export const LEVELS = ['town', 'city', 'state_county', 'country'];   // most local first
export const LEVEL_LABEL: Record<string, string> = { town: 'Town', city: 'City', state_county: 'State / county', country: 'Country' };
export const shortName = (a: Area) => a.label.split(', ')[0];

export function getMyAreas(): Area[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (Array.isArray(v)) return v.filter(a => a && typeof a.path === 'string').slice(0, MAX_AREAS);
    const old = JSON.parse(localStorage.getItem(OLD_KEY) ?? 'null');
    return old && typeof old.path === 'string' ? [old] : [];
  } catch { return []; }
}
export function setMyAreas(list: Area[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_AREAS))); else localStorage.removeItem(KEY);
    localStorage.removeItem(OLD_KEY);
  } catch { /* storage blocked */ }
  window.dispatchEvent(new Event(EVENT));
}
export const addMyArea = (a: Area) => {
  const list = getMyAreas().filter(x => x.id !== a.id);
  setMyAreas([...list, a].slice(-MAX_AREAS));
};
export const removeMyArea = (id: string) => setMyAreas(getMyAreas().filter(x => x.id !== id));

export function useMyAreas(): Area[] {
  const [a, setA] = useState<Area[]>([]);
  useEffect(() => {
    const read = () => setA(getMyAreas());
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener('storage', read);
    return () => { window.removeEventListener(EVENT, read); window.removeEventListener('storage', read); };
  }, []);
  return a;
}

type Index = { adult: boolean; societies: { id: number; path: string; level: string }[] };
/** Whether this account may use area features (18+), and the Societies' Areas. Forgets my areas if not. */
export function useAreaIndex(key?: unknown): Index | null {
  const [idx, setIdx] = useState<Index | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/api/areas/societies').then(r => r.ok ? r.json() : { adult: false, societies: [] })
      .then((d: Index) => { if (!live) return; if (!d.adult && getMyAreas().length) setMyAreas([]); setIdx(d); })
      .catch(() => { if (live) setIdx({ adult: false, societies: [] }); });
    return () => { live = false; };
  }, [key]);
  return idx;
}

/**
 * The Society ids an area filter allows, most local first.
 *   mine: Societies for my areas: each place, or anywhere it's inside (Fakenham → Norfolk, England, UK)
 *   in:   Societies in an area: that area or anywhere inside it (Norfolk → every town in Norfolk)
 */
export function matchIds(idx: Index | null, f: AreaFilter, mine: Area[]): number[] | null {
  if (f.mode === 'any' || !idx) return null;
  if (f.mode === 'mine') {
    const at = (f.only ? mine.filter(a => a.id === f.only) : mine).map(a => a.path);
    if (!at.length) return [];
    const hit = idx.societies.filter(s => at.some(p => p === s.path || p.startsWith(s.path + '/')));
    return hit.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)).map(s => s.id);
  }
  const at = f.area.path;
  const hit = idx.societies.filter(s => s.path === at || s.path.startsWith(at + '/'));
  return hit.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)).map(s => s.id);
}
