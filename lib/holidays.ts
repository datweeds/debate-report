import Holidays from 'date-holidays';

// Public holidays for the calendar, worked out on the server from the open-source date-holidays
// rules (code ISC; data CC BY-SA 4.0, from Wikipedia, so the calendar credits it). Nothing is
// fetched from anywhere: the rules ship in the package.

export type Holiday = { date: string; name: string; kind: 'public' | 'observance' };
export type HolidayCountry = { code: string; name: string; regions: { code: string; name: string }[] };

let countries: HolidayCountry[] | null = null;
export function holidayCountries(): HolidayCountry[] {
  if (countries) return countries;
  const h = new Holidays();
  const all = h.getCountries('en') as Record<string, string>;
  countries = Object.entries(all)
    .map(([code, name]) => ({
      code, name,
      regions: Object.entries((h.getStates(code, 'en') ?? {}) as Record<string, string>)
        .map(([c, n]) => ({ code: c, name: n })).sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return countries;
}

// "GB" or "GB-SCT"
export function parseRegion(v: string | null): { country: string; region?: string } | null {
  const m = /^([A-Z]{2})(?:-([A-Z0-9]{1,6}))?$/.exec(v ?? '');
  if (!m) return null;
  const c = holidayCountries().find(x => x.code === m[1]);
  if (!c) return null;
  if (m[2] && !c.regions.some(r => r.code === m[2])) return null;
  return { country: m[1], region: m[2] };
}

// Easter Sunday is an "observance" in the data, but people expect it alongside the bank holidays
const ALWAYS = (rule: string) => rule === 'easter' || rule === 'orthodox';

// Holidays on the dates from..to (YYYY-MM-DD, inclusive). Observances only when asked for.
export function holidaysBetween(where: { country: string; region?: string }, from: string, to: string, observances: boolean): Holiday[] {
  const h = where.region ? new Holidays(where.country, where.region) : new Holidays(where.country);
  const out: Holiday[] = [];
  const seen = new Set<string>();
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    for (const x of h.getHolidays(y, 'en')) {
      const date = x.date.slice(0, 10);
      if (date < from || date > to) continue;
      const obs = x.type === 'observance' || x.type === 'school';
      if (x.type === 'school' || (obs && !observances && !ALWAYS(x.rule))) continue;
      const key = date + x.name;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ date, name: x.name, kind: obs ? 'observance' : 'public' });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
