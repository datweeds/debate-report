// Sub-tasks from pasted lines: one per line, "Title, due date, status" (or
// tab-separated, as copied from a spreadsheet). The date and status are
// optional and in any order after the title; anything else stays part of the
// title, so titles can have commas in them. Dates are read the UK way
// (15/01/2027), or as 15-Jan-27, 2027-01-15 or 15 Jan 2027. A header line is skipped.

export type PastedSubtask = { name: string; status: string; dueDate: string };

const STATUS_WORDS: Record<string, string> = {
  'new': 'new', 'to do': 'new', 'todo': 'new', 'not started': 'new', 'open': 'new',
  'in progress': 'in_progress', 'in_progress': 'in_progress', 'in-progress': 'in_progress', 'started': 'in_progress', 'doing': 'in_progress', 'underway': 'in_progress', 'wip': 'in_progress',
  'paused': 'paused', 'on hold': 'paused', 'hold': 'paused', 'waiting': 'paused',
  'complete': 'complete', 'completed': 'complete', 'done': 'complete', 'finished': 'complete', 'yes': 'complete', 'x': 'complete', '✓': 'complete', '✔': 'complete',
  'cancelled': 'cancelled', 'canceled': 'cancelled', 'dropped': 'cancelled', 'not needed': 'cancelled',
};
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const HEADER = /^(title|name|sub-?task|task|what)$/i;

const pad = (n: number) => String(n).padStart(2, '0');
function ymd(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** A date in a pasted field (YYYY-MM-DD, DD/MM/YYYY, 15 Jan 2027, Jan 15 2027), or null. Without a year: the next one to come. */
export function readPastedDate(s: string, today = new Date()): string | null {
  const year = today.getFullYear();
  const key = `${year}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const next = (y: string | undefined, m: number, d: number) => {
    if (y) return ymd(+y, m, d);
    const v = ymd(year, m, d);
    return v && v < key ? ymd(year + 1, m, d) : v;
  };
  const v = s.trim().replace(/(\d)(st|nd|rd|th)\b/gi, '$1').replace(/,/g, ' ')
    .replace(/(\d)[-/.]([a-z])/gi, '$1 $2').replace(/([a-z])[-/.](\d)/gi, '$1 $2')   // 15-Jan-27
    .replace(/\s+/g, ' ');
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = v.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/);
  if (m) return next(m[3], +m[2], +m[1]);
  const mon = (w: string) => { const i = MONTHS.indexOf(w.slice(0, 3).toLowerCase()); return i < 0 ? 0 : i + 1; };
  m = v.match(/^(?:[a-z]{3,9} )?(\d{1,2}) ([a-z]{3,9})(?: (\d{2}|\d{4}))?$/i);   // (Mon) 15 Jan (2027)
  if (m && mon(m[2])) return next(m[3], mon(m[2]), +m[1]);
  m = v.match(/^([a-z]{3,9}) (\d{1,2})(?: (\d{2}|\d{4}))?$/i);                    // Jan 15 (2027)
  if (m && mon(m[1])) return next(m[3], mon(m[1]), +m[2]);
  return null;
}

export const readPastedStatus = (s: string): string | null => STATUS_WORDS[s.trim().toLowerCase().replace(/\s+/g, ' ')] ?? null;

/** Several lines of pasted text as sub-tasks (blank lines and a header line skipped). */
export function parsePasted(text: string): PastedSubtask[] {
  const out: PastedSubtask[] = [];
  for (const [i, raw] of text.replace(/\r/g, '').split('\n').entries()) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)]|\[[ xX]?\])\s+/, '').trim();   // list bullets and numbers
    if (!line) continue;
    const fields = (line.includes('\t') ? line.split('\t') : line.split(',')).map(f => f.trim().replace(/^"(.*)"$/, '$1'));
    if (i === 0 && HEADER.test(fields[0]) && fields.length > 1) continue;
    const title: string[] = [fields[0]];
    let status = '', dueDate = '';
    for (const f of fields.slice(1)) {
      if (!f) continue;
      const d = !dueDate ? readPastedDate(f) : null;
      const s = !d && !status ? readPastedStatus(f) : null;
      if (d) dueDate = d; else if (s) status = s; else title.push(f);
    }
    const name = title.filter(Boolean).join(', ').trim().slice(0, 300);
    if (name) out.push({ name, status: status || 'new', dueDate });
  }
  return out;
}

/** Should a paste into a title box become several sub-tasks? (more than one line, or fields after the title) */
export function looksLikeRows(text: string): boolean {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
  if (lines.length > 1) return true;
  if (!lines.length) return false;
  const fields = lines[0].split(lines[0].includes('\t') ? '\t' : ',').slice(1).map(f => f.trim());
  return fields.some(f => readPastedDate(f) || readPastedStatus(f));
}
