// ISBNs: tidy, check and convert (shared by server and browser).

/** Digits (and a final X) only. */
const bare = (raw: string) => raw.toUpperCase().replace(/[^0-9X]/g, '');

function valid10(s: string) {
  if (!/^\d{9}[\dX]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (s[i] === 'X' ? 10 : Number(s[i])) * (10 - i);
  return sum % 11 === 0;
}
function valid13(s: string) {
  if (!/^\d{13}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(s[i]) * (i % 2 ? 3 : 1);
  return sum % 10 === 0;
}

export function to13(isbn10: string): string | null {
  const s = bare(isbn10);
  if (!valid10(s)) return null;
  const core = `978${s.slice(0, 9)}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 ? 3 : 1);
  return core + ((10 - (sum % 10)) % 10);
}

export function to10(isbn13: string): string | null {
  const s = bare(isbn13);
  if (!valid13(s) || !s.startsWith('978')) return null;
  const core = s.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(core[i]) * (10 - i);
  const c = (11 - (sum % 11)) % 11;
  return core + (c === 10 ? 'X' : String(c));
}

/** An ISBN as typed or scanned: both forms, or null if it isn't a valid ISBN. */
export function readIsbn(raw: unknown): { isbn13: string; isbn10: string | null } | null {
  if (typeof raw !== 'string') return null;
  const s = bare(raw);
  if (s.length === 10 && valid10(s)) return { isbn13: to13(s)!, isbn10: s };
  if (s.length === 13 && valid13(s)) return { isbn13: s, isbn10: to10(s) };
  return null;
}

/** Shown as 978-0-00-000000-0 style would need the ranges; plain digits are clearer. */
export const showIsbn = (t: { isbn13?: string | null; isbn10?: string | null }) => t.isbn13 ?? t.isbn10 ?? '';
