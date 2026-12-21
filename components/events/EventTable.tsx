'use client';

import { useState } from 'react';
import { Chip, type Swatch } from '@/components/tasks/shared';
import type { Holiday } from './Holidays';
import type { CalEvent, CalTask } from './SocietyCalendar';

// The calendar's List view: one row per item, from today on, and an export of exactly those rows
// to a formatted .xlsx spreadsheet (made in this browser, so sealed calendars export their opened text).

type Row = {
  key: string; kind: 'event' | 'task' | 'project' | 'holiday' | 'observance';
  sort: string;                         // for ordering
  start: { at: Date; allDay: boolean };
  end: { at: Date; allDay: boolean } | null;
  name: string; location: string; tags: Swatch[]; tagText: string;
  going: number | null; notGoing: number | null; undecided: number | null;
  event?: CalEvent; task?: CalTask;
};

const pad = (n: number) => String(n).padStart(2, '0');
const localKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utcKey = (d: Date) => d.toISOString().slice(0, 10);
const dayDate = (key: string) => new Date(`${key}T00:00:00.000Z`);   // a calendar date, read as UTC

function fmt(v: { at: Date; allDay: boolean } | null) {
  if (!v) return '—';
  const o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' };
  if (v.allDay) return v.at.toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
  return `${v.at.toLocaleDateString('en-GB', o)} · ${v.at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

function buildRows(events: CalEvent[], tasks: CalTask[], holidays: Holiday[], tagsOf: (e: CalEvent) => Swatch[], memberCount: number | null): Row[] {
  const today = localKey(new Date());
  const rows: Row[] = [];
  for (const e of events) {
    const s = new Date(e.starts_at), en = e.ends_at ? new Date(e.ends_at) : null;
    const lastDay = e.all_day ? utcKey(en ?? s) : localKey(en ?? s);
    if (lastDay < today) continue;
    const r = e.responses;
    const counts = r && r.visibility !== 'off';
    const going = counts ? r.going : null, notGoing = counts ? r.notGoing : null;
    const tags = tagsOf(e);
    rows.push({
      key: e.id, kind: 'event', sort: e.all_day ? `${utcKey(s)}T00:00` : `${localKey(s)}T${pad(s.getHours())}:${pad(s.getMinutes())}`,
      start: { at: s, allDay: e.all_day },
      // A one-day all-day event has no separate end
      end: en && !(e.all_day && utcKey(en) === utcKey(s)) ? { at: en, allDay: e.all_day } : null,
      name: e.title, location: e.location ?? '', tags, tagText: tags.map(t => t.name).join(', '),
      going, notGoing,
      undecided: going != null && notGoing != null && memberCount != null ? Math.max(0, memberCount - going - notGoing) : null,
      event: e,
    });
  }
  for (const t of tasks) {
    if (t.due_at < today) continue;
    rows.push({
      key: `t-${t.id}`, kind: t.kind === 'task' ? 'task' : 'project', sort: `${t.due_at}T23:59`,
      start: { at: dayDate(t.due_at), allDay: true }, end: null,
      name: `${t.title}${t.done ? ' (complete)' : ''}`, location: t.project, tags: [], tagText: t.kind === 'task' ? 'Task due' : 'Project task due',
      going: null, notGoing: null, undecided: null, task: t,
    });
  }
  for (const h of holidays) {
    if (h.date < today) continue;
    rows.push({
      key: `h-${h.date}-${h.name}`, kind: h.kind === 'public' ? 'holiday' : 'observance', sort: `${h.date}T00:00 0`,
      start: { at: dayDate(h.date), allDay: true }, end: null,
      name: h.name, location: '', tags: [], tagText: h.kind === 'public' ? 'Public holiday' : 'Observance',
      going: null, notGoing: null, undecided: null,
    });
  }
  return rows.sort((a, b) => a.sort.localeCompare(b.sort));
}

const KIND_STYLE: Record<Row['kind'], string> = {
  event: 'text-slate-100', task: 'text-violet-200', project: 'text-amber-200', holiday: 'text-rose-200', observance: 'text-rose-200/70',
};
const KIND_MARK: Partial<Record<Row['kind'], string>> = { task: '☑ ', project: '◆ ' };

export default function EventTable({ events, tasks, holidays, tagsOf, memberCount, societyName, filterNote, onOpen, onTask, pushOf }: {
  events: CalEvent[]; tasks: CalTask[]; holidays: Holiday[]; tagsOf: (e: CalEvent) => Swatch[];
  memberCount: number | null; societyName: string; filterNote: string;
  onOpen: (e: CalEvent) => void; onTask: (t: CalTask) => void;
  pushOf?: (e: CalEvent) => React.ReactNode;   // linked Societies: push it, or show it's pushed
}) {
  const rows = buildRows(events, tasks, holidays, tagsOf, memberCount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function exportXlsx() {
    setBusy(true); setError('');
    try { await downloadXlsx(rows, societyName, filterNote); }
    catch { setError('Couldn’t make the spreadsheet. Please try again.'); }
    finally { setBusy(false); }
  }

  const num = (n: number | null) => (n == null ? <span className="text-slate-600">—</span> : n);
  const th = 'whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400';
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-slate-500">
          {rows.length ? `${rows.length} item${rows.length === 1 ? '' : 's'} from today, for the next four months.` : ''}
          {memberCount != null && rows.some(r => r.kind === 'event') && ' Undecided: members who haven’t responded.'}
        </p>
        <span className="flex-1" />
        <button onClick={exportXlsx} disabled={busy || !rows.length} title="Download these rows as an Excel spreadsheet"
          className="rounded-lg border border-emerald-600/50 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50">
          {busy ? 'Exporting…' : '⬇ Export to Excel'}
        </button>
      </div>
      {error && <p className="text-xs text-rose-400">{error}</p>}
      {!rows.length ? (
        <div className="rounded-2xl border border-slate-800 bg-dr-card p-10 text-center text-sm text-slate-500">Nothing coming up.</div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-dr-card">
          <table className="w-full min-w-[56rem] text-sm">
            <thead className="border-b border-slate-800 bg-slate-800/40">
              <tr>
                <th className={th}>Start</th><th className={th}>End</th><th className={th}>Name</th><th className={th}>Location</th><th className={th}>Tags</th>
                <th className={`${th} text-right`}>Attending</th><th className={`${th} text-right`}>Not attending</th><th className={`${th} text-right`}>Undecided</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const open = () => { if (r.event) onOpen(r.event); else if (r.task) onTask(r.task); };
                const clickable = !!(r.event || r.task);
                return (
                  <tr key={r.key} onClick={clickable ? open : undefined}
                    className={`border-b border-slate-800/60 last:border-0 ${clickable ? 'cursor-pointer hover:bg-slate-800/40' : ''} ${r.kind === 'holiday' || r.kind === 'observance' ? 'bg-rose-500/5' : ''}`}>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-blue-200">{fmt(r.start)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-400">{fmt(r.end)}</td>
                    <td className={`px-3 py-2 ${KIND_STYLE[r.kind]}`}>
                      <span className="flex items-center gap-1">
                      {clickable
                        ? <button onClick={e => { e.stopPropagation(); open(); }} className="text-left hover:underline">{KIND_MARK[r.kind] ?? ''}{r.name}</button>
                        : r.name}
                      {r.event && pushOf?.(r.event)}
                      </span>
                      {r.event?.from && <span className="block text-[11px] text-sky-300">↘ Shared by {r.event.from.name}</span>}
                    </td>
                    <td className="max-w-[14rem] truncate px-3 py-2 text-xs text-slate-400" title={r.location}>{r.location}</td>
                    <td className="px-3 py-2">
                      {r.tags.length
                        ? <span className="flex flex-wrap gap-1">{r.tags.map(t => <Chip key={t.id} s={t} />)}</span>
                        : <span className="text-xs text-slate-500">{r.kind === 'event' ? '' : r.tagText}</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-emerald-300">{r.kind === 'event' ? num(r.going) : ''}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-rose-300">{r.kind === 'event' ? num(r.notGoing) : ''}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-amber-200">{r.kind === 'event' ? num(r.undecided) : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── The spreadsheet ──────────────────────────────────────────────────────────

// Excel dates have no time zone: write the wall-clock time people see (timed: local; all-day: the date)
const excelDate = (v: { at: Date; allDay: boolean }) => v.allDay
  ? new Date(Date.UTC(v.at.getUTCFullYear(), v.at.getUTCMonth(), v.at.getUTCDate()))
  : new Date(Date.UTC(v.at.getFullYear(), v.at.getMonth(), v.at.getDate(), v.at.getHours(), v.at.getMinutes()));

async function downloadXlsx(rows: Row[], societyName: string, filterNote: string) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'new.vote';
  wb.created = new Date();
  const ws = wb.addWorksheet('Events', { views: [{ state: 'frozen', ySplit: 3 }] });

  const COLS = [
    { header: 'Start', min: 18 }, { header: 'End', min: 18 }, { header: 'Name', min: 24 }, { header: 'Location', min: 18 },
    { header: 'Tags', min: 12 }, { header: 'Attending', min: 11 }, { header: 'Not attending', min: 14 }, { header: 'Undecided', min: 11 },
  ];
  const FONT = 'Calibri';
  const navy = 'FF1E3A8A', blue = 'FF2563EB', band = 'FFF1F5F9', rose = 'FFFFF1F2', grid = 'FFCBD5E1';
  const border = { top: { style: 'thin' as const, color: { argb: grid } }, bottom: { style: 'thin' as const, color: { argb: grid } },
    left: { style: 'thin' as const, color: { argb: grid } }, right: { style: 'thin' as const, color: { argb: grid } } };

  // Title and subtitle bands
  const exported = new Date().toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  ws.mergeCells(1, 1, 1, COLS.length);
  const title = ws.getCell(1, 1);
  title.value = `${societyName}: events`;
  title.font = { name: FONT, bold: true, size: 15, color: { argb: 'FFFFFFFF' } };
  title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
  title.alignment = { vertical: 'middle', indent: 1 };
  ws.getRow(1).height = 28;
  ws.mergeCells(2, 1, 2, COLS.length);
  const sub = ws.getCell(2, 1);
  sub.value = `Exported from new.vote on ${exported}${filterNote ? ` · ${filterNote}` : ''} · Undecided = members who haven’t responded`;
  sub.font = { name: FONT, italic: true, size: 10, color: { argb: 'FF1E3A8A' } };
  sub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
  sub.alignment = { vertical: 'middle', indent: 1 };
  ws.getRow(2).height = 20;

  // Column headings
  const head = ws.getRow(3);
  COLS.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.header;
    cell.font = { name: FONT, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: blue } };
    cell.alignment = { vertical: 'middle', horizontal: i >= 5 ? 'center' : 'left', indent: i >= 5 ? 0 : 1 };
    cell.border = border;
  });
  head.height = 22;

  // The rows
  rows.forEach((r, n) => {
    const isEvent = r.kind === 'event';
    const row = ws.addRow([
      excelDate(r.start), r.end ? excelDate(r.end) : null,
      r.name, r.location || null,
      r.tagText,
      isEvent ? r.going : null, isEvent ? r.notGoing : null, isEvent ? r.undecided : null,
    ]);
    const fill = r.kind === 'holiday' || r.kind === 'observance' ? rose : n % 2 ? band : null;
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = border;
      cell.font = { name: FONT, size: 11 };
      if (fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
      cell.alignment = { vertical: 'top', wrapText: col === 3 || col === 4 || col === 5, horizontal: col >= 6 ? 'center' : 'left' };
    });
    row.getCell(1).numFmt = r.start.allDay ? 'ddd d mmm yyyy' : 'ddd d mmm yyyy hh:mm';
    if (r.end) row.getCell(2).numFmt = r.end.allDay ? 'ddd d mmm yyyy' : 'ddd d mmm yyyy hh:mm';
    if (!isEvent) row.getCell(3).font = { name: FONT, size: 11, italic: true, color: { argb: 'FF475569' } };
  });

  // Widths: wide enough for the content, within sensible limits
  const caps = [22, 22, 48, 40, 28, 12, 15, 12];
  COLS.forEach((c, i) => {
    const longest = Math.max(c.header.length, ...rows.map(r => {
      const v = [fmt(r.start), fmt(r.end), r.name, r.location, r.tagText, '', '', ''][i];
      return v.length;
    }));
    ws.getColumn(i + 1).width = Math.min(caps[i], Math.max(c.min, longest + 2));
  });
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + rows.length, column: COLS.length } };
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '3:3' };

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  const safe = societyName.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 50) || 'society';
  a.href = url; a.download = `${safe}-events-${localKey(new Date())}.xlsx`;
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
