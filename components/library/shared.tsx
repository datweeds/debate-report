'use client';

// Shared bits for the Library screens.

export { Chip, Modal, send, type Swatch } from '@/components/tasks/shared';

export type Media = 'book' | 'magazine' | 'ebook' | 'other';
export type Copy = {
  id: string; copy_no: number; owner: string | null; loanable: boolean; status: string; shelf: string | null; note: string | null;
  location: string | null;
  loan: { id: string; borrower: { id: string; handle: string; name: string | null } | null; out_at: string; due_on: string; renewals: number; days_late: number } | null;
};
export type Title = {
  id: string; title: string; subtitle: string | null; authors: string | null; publisher: string | null; year: number | null;
  pages: number | null; language: string | null; media: Media; isbn13: string | null; isbn10: string | null;
  dewey: string | null; lcc: string | null; subjects: string[]; description: string | null; notes: string | null; series: string | null;
  first_edition: boolean; privately_printed: boolean; cover: string | null; tag_ids: string[]; added: string; genres: string[];
  copies: number; loanable: number; available: number; on_loan: number; next_due: string | null; waiting: number;
  mine?: { loan_due: string | null; hold: { id: string; status: string; ready_until: string | null; position: number } | null };
  copy_list?: Copy[]; source?: string | null; ext_ids?: Record<string, string>;
  locations?: string[];   // where its copies are kept (members and librarians)
};
export type Settings = { loan_days: number; max_loans: number; max_renewals: number; hold_days: number; keep_borrower_days: number; reminders: boolean };
export type Me = { userId: string | null; isLibrarian: boolean; isAdmin: boolean; readOnly: boolean };

export const MEDIA_LABEL: Record<Media, string> = { book: 'Book', magazine: 'Magazine', ebook: 'Ebook', other: 'Other' };
export const inputCls = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none';
export const smallInput = 'rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none';
export const btn = 'rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50';
export const btnGhost = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:border-slate-500 disabled:opacity-50';
export const card = 'rounded-2xl border border-slate-800 bg-dr-card';

export const fmtDay = (d: string | null | undefined) => d ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
export const todayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
export const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const plural = (n: number, w: string, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;

/** "Copper, Bob; Gloster, Peter" → "Bob Copper, Peter Gloster" */
export function showAuthors(a: string | null | undefined, max = 3) {
  if (!a) return '';
  const names = a.split(';').map(s => s.trim()).filter(Boolean).map(n => {
    const role = /\(([^)]+)\)$/.exec(n)?.[1];
    const bare = n.replace(/\s*\([^)]+\)$/, '');
    const [last, first] = bare.split(',').map(x => x.trim());
    return `${first ? `${first} ${last}` : last}${role ? ` (${role.toLowerCase()})` : ''}`;
  });
  return names.length > max ? `${names.slice(0, max).join(', ')} and others` : names.join(', ');
}

export function Cover({ t, className = 'h-28 w-20' }: { t: Pick<Title, 'cover' | 'title' | 'media'>; className?: string }) {
  if (t.cover) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={t.cover} alt="" loading="lazy" className={`${className} flex-shrink-0 rounded-md border border-slate-700 object-cover`} />;
  }
  const hue = [...t.title].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  return (
    <div aria-hidden className={`${className} flex flex-shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-700 p-1.5 text-center`}
      style={{ background: `linear-gradient(160deg, hsl(${hue} 35% 26%), hsl(${(hue + 40) % 360} 30% 16%))` }}>
      <span className={`${className.includes('w-full') ? 'line-clamp-6 px-2 text-base' : 'line-clamp-4 text-[10px]'} font-semibold leading-tight text-slate-200`}>{t.media === 'magazine' ? '📰 ' : ''}{t.title}</span>
    </div>
  );
}

/** Whether a book can be had now, in a few words. */
export function Availability({ t }: { t: Title }) {
  const pill = (cls: string, text: string) => <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{text}</span>;
  if (t.media === 'ebook') return pill('bg-sky-500/15 text-sky-300', 'Ebook');
  if (!t.copies) return pill('bg-slate-700/60 text-slate-400', 'No copy at present');
  if (!t.loanable) return pill('bg-violet-500/15 text-violet-300', 'Read in the library');
  if (t.available) return pill('bg-emerald-500/15 text-emerald-300', t.available === 1 ? 'Available' : `${t.available} available`);
  return pill('bg-amber-500/15 text-amber-300', `On loan${t.next_due ? ` · due ${fmtDay(t.next_due)}` : ''}${t.waiting ? ` · ${t.waiting} waiting` : ''}`);
}

export function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex items-start gap-2 text-left">
      <span className={`mt-0.5 flex h-5 w-9 flex-shrink-0 items-center rounded-full p-0.5 transition-colors ${on ? 'bg-blue-600' : 'bg-slate-700'}`}>
        <span className={`h-4 w-4 rounded-full bg-white transition-transform ${on ? 'translate-x-4' : ''}`} />
      </span>
      <span><span className="block text-sm text-slate-200">{label}</span>{hint && <span className="block text-xs text-slate-500">{hint}</span>}</span>
    </button>
  );
}
