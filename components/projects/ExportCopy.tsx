'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { buildTree, flatten, type Task, type TaskGroup } from './TaskTree';
import { addDays } from './deps';
import { inputCls, Sheet, TASK_STATUS } from './shared';

// Made in the browser from what's on screen, so it works for sealed projects too
function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const safeName = (s: string) => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'project';

export function toCsv(projectName: string, tasks: Task[], groups: TaskGroup[]): string {
  const byId = new Map(tasks.map(t => [t.id, t]));
  const group = new Map(groups.map(g => [g.id, g.name]));
  const cell = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s; };
  const areaOf = (t: Task): string => { let x: Task | undefined = t; while (x?.parent_id) x = byId.get(x.parent_id); return x?.group_id ? group.get(x.group_id) ?? '' : ''; };
  const head = ['Project', 'Area', 'Level', 'Task', 'Parent task', 'Status', 'Start', 'End', 'Due', 'Effort (hours)', 'Milestone', 'People', 'Depends on'];
  const rows = flatten(buildTree(tasks)).map(t => [
    projectName, areaOf(t), t.depth + 1, t.name, t.parent_id ? byId.get(t.parent_id)?.name ?? '' : '',
    TASK_STATUS[t.status]?.label ?? t.status, t.start_date, t.end_date, t.due_date, t.effort_hours, t.is_milestone ? 'Yes' : '',
    t.assignees.map(a => a.handle).join(', '),
    (t.dependencies ?? []).map(d => `${byId.get(d.task_id)?.name ?? '?'} (${d.kind === 'start' ? 'start-start' : d.kind === 'finish_finish' ? 'finish-finish' : 'finish-start'}${d.lag ? ` ${d.lag > 0 ? '+' : ''}${d.lag}d` : ''})`).join('; '),
  ]);
  return '\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
}

export function toIcs(projectName: string, projectUrl: string, tasks: Task[]): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const fold = (line: string) => line.length <= 74 ? line : line.match(/.{1,73}/g)!.join('\r\n ');
  const d = (s: string) => s.replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const events = tasks.filter(t => t.start_date || t.end_date || t.due_date).flatMap(t => {
    const s = t.is_milestone ? (t.due_date ?? t.end_date ?? t.start_date)! : (t.start_date ?? t.end_date ?? t.due_date)!;
    const e = t.is_milestone ? s : (t.end_date ?? t.due_date ?? t.start_date)!;
    return [
      'BEGIN:VEVENT', `UID:${t.id}@new.vote`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d(s)}`, `DTEND;VALUE=DATE:${d(addDays(e < s ? s : e, 1))}`,
      fold(`SUMMARY:${esc(`${t.is_milestone ? '◆ ' : ''}${t.name} (${projectName})`)}`),
      fold(`DESCRIPTION:${esc(`${TASK_STATUS[t.status]?.label ?? t.status}${t.assignees.length ? ` · ${t.assignees.map(a => '@' + a.handle).join(', ')}` : ''}${t.due_date && !t.is_milestone ? ` · due ${t.due_date}` : ''}\n${projectUrl}`)}`),
      fold(`URL:${projectUrl}`), 'TRANSP:TRANSPARENT', 'END:VEVENT',
    ];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//new.vote//Projects//EN', 'CALSCALE:GREGORIAN', fold(`X-WR-CALNAME:${esc(projectName)}`), ...events, 'END:VCALENDAR'].join('\r\n') + '\r\n';
}

// "Export": a spreadsheet (CSV) of the tasks, or a calendar file (.ics) of their dates
export function ExportMenu({ projectName, tasks, groups }: { projectName: string; tasks: Task[]; groups: TaskGroup[] }) {
  return (
    <details className="relative print:hidden">
      <summary className="cursor-pointer list-none rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500">Export ▾</summary>
      <div className="absolute right-0 z-30 mt-1 w-64 rounded-xl border border-slate-700 bg-dr-card p-1.5 shadow-xl">
        <button onClick={() => download(`${safeName(projectName)}.csv`, 'text/csv;charset=utf-8', toCsv(projectName, tasks, groups))}
          className="block w-full rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800">
          Spreadsheet (CSV)<span className="block text-[11px] text-slate-500">Every task, for Excel, Numbers or Google Sheets</span>
        </button>
        <button onClick={() => download(`${safeName(projectName)}.ics`, 'text/calendar;charset=utf-8', toIcs(projectName, window.location.href.split('?')[0], tasks))}
          className="block w-full rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800">
          Calendar (.ics)<span className="block text-[11px] text-slate-500">Task dates and milestones, to import into Outlook, Google or Apple Calendar. A copy: it won’t update itself.</span>
        </button>
      </div>
    </details>
  );
}

// "Copy project": a new project from this one, as a template
export function CopyProject({ base, societyId, projectName, onClose }: { base: string; societyId: number; projectName: string; onClose: () => void }) {
  const router = useRouter();
  const [societies, setSocieties] = useState<{ id: number; name: string }[] | null>(null);
  const [f, setF] = useState({ name: `${projectName} (copy)`.slice(0, 200), startDate: '', to: societyId, keepPeople: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/manage/projects').then(r => r.ok ? r.json() : null).then(d => setSocieties(d?.societies ?? [])).catch(() => setSocieties([]));
  }, []);
  const choices = societies?.some(s => s.id === societyId) ? societies : [...(societies ?? [])];
  async function copy(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const r = await fetch(`${base}/copy`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: f.name, startDate: f.startDate || undefined, toSocietyId: f.to, keepPeople: f.to === societyId && f.keepPeople }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(d.error ?? 'Couldn’t copy the project'); return; }
    router.push(`/society/${d.societyId}/projects/${d.id}`);
  }
  return (
    <Sheet title="Copy this project" onClose={onClose}>
      <form onSubmit={copy} className="space-y-3">
        <p className="text-sm text-slate-400">
          A new project with the same areas, tasks and sub-tasks, descriptions, effort, milestones and dependencies, all marked New.
          Status reports, comments and the RAID log stay with this one. Use it to run the same kind of project again, like next year’s quiz night.
        </p>
        <label className="block text-xs text-slate-400">Name<input value={f.name} onChange={e => setF(v => ({ ...v, name: e.target.value }))} required maxLength={200} className={`${inputCls} mt-1`} /></label>
        <label className="block text-xs text-slate-400">Starts on
          <input type="date" value={f.startDate} onChange={e => setF(v => ({ ...v, startDate: e.target.value }))} className={`${inputCls} mt-1`} />
          <span className="mt-1 block text-[11px] text-slate-500">Every date moves by the same number of working days, so the first falls on this day. Leave empty to keep the dates.</span>
        </label>
        {choices && choices.length > 1 && (
          <label className="block text-xs text-slate-400">In the Society
            <select value={f.to} onChange={e => setF(v => ({ ...v, to: Number(e.target.value) }))} className={`${inputCls} mt-1`}>
              {choices.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {f.to !== societyId && <span className="mt-1 block text-[11px] text-slate-500">In another Society you’ll be the Project Manager; the team and who’s on each task don’t come across.</span>}
          </label>
        )}
        {f.to === societyId && (
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={f.keepPeople} onChange={e => setF(v => ({ ...v, keepPeople: e.target.checked }))} className="accent-blue-500" />
            Keep the people on each task (they aren’t notified)
          </label>
        )}
        {error && <p className="text-sm text-rose-400">{error}</p>}
        <div className="flex gap-3">
          <button type="submit" disabled={busy} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">{busy ? 'Copying…' : 'Copy project'}</button>
          <button type="button" onClick={onClose} className="text-sm text-slate-400 hover:text-slate-200">Cancel</button>
        </div>
      </form>
    </Sheet>
  );
}
