'use client';

import { useState } from 'react';
import { fmtDay, overdue, subNo, TASK_STATUS } from './shared';
import DateField from './DateField';
import { looksLikeRows, parsePasted } from './pasteSubtasks';
import { subtaskProgress } from '@/lib/taskRollup';

/** A sub-task being edited: id for one already saved. */
export type SubtaskDraft = { key: string; id?: string; number?: number; name: string; status: string; dueDate: string };

let n = 0;
export const draftKey = () => `s${++n}`;
const STATUSES = ['new', 'in_progress', 'paused', 'complete', 'cancelled'];
const cell = 'w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none';
const EXAMPLE = 'Book the hall, 15/01/2027\nSend the invitations, 22/01/2027, In progress\nOrder the food';

// The sub-tasks table in the task editor. Pasting several lines (or
// "Title, date, status") into any title box, or into "Paste lines", adds one
// sub-task per line. limited: the member the task is given to changes statuses only.
export default function Subtasks({ rows, onChange, limited, taskNumber, max = 100 }: {
  rows: SubtaskDraft[]; onChange: (rows: SubtaskDraft[]) => void; limited: boolean;
  taskNumber: number | null;   // for the sub-tasks' references (T-0011.3); null for a task not yet saved
  max?: number;
}) {
  const [adding, setAdding] = useState('');
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');
  const [note, setNote] = useState('');
  // The last sort applied (for its arrow); any other change to the order clears it
  const [sorted, setSorted] = useState<{ key: 'name' | 'due'; dir: 1 | -1 } | null>(null);
  const label = 'text-[11px] font-semibold uppercase tracking-wider text-slate-500';
  const { done, total } = subtaskProgress(rows.filter(r => r.name.trim()).map(r => r.status));
  const preview = pasting ? parsePasted(pasted) : [];

  const edit = (key: string, p: Partial<SubtaskDraft>) => onChange(rows.map(r => r.key === key ? { ...r, ...p } : r));
  /** Put parsed lines in at `at` (replacing the row `replace` there, if given). */
  function insert(text: string, at: number, replace?: SubtaskDraft) {
    const got = parsePasted(text);
    if (!got.length) return false;
    const room = max - rows.length + (replace ? 1 : 0);
    const add = got.slice(0, Math.max(0, room)).map((g, i): SubtaskDraft => i === 0 && replace?.id
      ? { ...replace, name: g.name, status: g.status, dueDate: g.dueDate || replace.dueDate }
      : { key: draftKey(), name: g.name, status: g.status, dueDate: g.dueDate });
    const next = [...rows];
    next.splice(at, replace ? 1 : 0, ...add);
    onChange(next);
    setSorted(null);
    setNote(got.length > add.length ? `Only ${add.length} of ${got.length} added: a task can have up to ${max} sub-tasks.`
      : add.length > 1 ? `Added ${add.length} sub-tasks.` : '');
    return true;
  }
  function onPasteInto(e: React.ClipboardEvent<HTMLInputElement>, at: number, replace?: SubtaskDraft) {
    const text = e.clipboardData.getData('text/plain');
    if (!looksLikeRows(text)) return;
    e.preventDefault();
    // Pasting over a title that already has words: the pasted lines go after it
    if (replace && replace.name.trim()) insert(text, at + 1); else insert(text, at, replace);
    if (!replace) setAdding('');
  }
  function addTyped() {
    const v = adding.trim();
    if (!v || rows.length >= max) return;
    if (!insert(v, rows.length)) { onChange([...rows, { key: draftKey(), name: v, status: 'new', dueDate: '' }]); setSorted(null); }
    setAdding('');
  }
  /** Put the sub-tasks in title or due-date order (a second click reverses it). Saved as their order. Undated ones go last. */
  function sortBy(key: 'name' | 'due') {
    const dir: 1 | -1 = sorted?.key === key && sorted.dir === 1 ? -1 : 1;
    const next = [...rows].sort((a, b) => {
      if (key === 'name') return a.name.trim().localeCompare(b.name.trim(), 'en', { sensitivity: 'base', numeric: true }) * dir;
      if (a.dueDate === b.dueDate) return 0;
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return (a.dueDate < b.dueDate ? -1 : 1) * dir;
    });
    onChange(next);
    setSorted({ key, dir });
  }
  const sortHead = (key: 'name' | 'due', text: string) => {
    const on = sorted?.key === key;
    if (rows.length < 2) return text;
    return (
      <button type="button" onClick={() => sortBy(key)} title={`Sort the sub-tasks by ${key === 'name' ? 'title' : 'due date'}${on ? ' (click again to reverse)' : ''}`}
        className={`inline-flex items-center gap-1 uppercase tracking-wider hover:text-slate-200 ${on ? 'text-slate-200' : ''}`}>
        {text}<span aria-hidden className="text-[9px]">{on ? (sorted!.dir === 1 ? '▲' : '▼') : '↕'}</span>
      </button>
    );
  };
  function move(i: number, d: -1 | 1) {
    setSorted(null);
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-baseline gap-2">
        <span className={label}>Sub-tasks</span>
        {total > 0 && <span className="text-[11px] text-slate-400">{done} of {total} done</span>}
        <span className="flex-1" />
        {!limited && (
          <button type="button" onClick={() => setPasting(p => !p)} aria-expanded={pasting}
            className="text-[11px] text-blue-300 hover:text-blue-200">{pasting ? 'Close paste box' : 'Paste lines…'}</button>
        )}
      </div>

      {pasting && !limited && (
        <div className="mb-2 rounded-lg border border-blue-500/30 bg-blue-500/5 p-2">
          <p className="mb-1 text-[11px] text-slate-400">One sub-task per line: <span className="text-slate-300">Title, due date, status</span>. The date and status are optional.
            Lines copied from a spreadsheet (title, date and status columns) work too.</p>
          <textarea value={pasted} onChange={e => setPasted(e.target.value)} rows={5} placeholder={EXAMPLE} aria-label="Paste sub-tasks, one per line"
            className={`${cell} font-mono`} />
          <div className="mt-1.5 flex items-center gap-2">
            <button type="button" disabled={!preview.length}
              onClick={() => { if (insert(pasted, rows.length)) { setPasted(''); setPasting(false); } }}
              className="rounded-md bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40">
              Add {preview.length || ''} sub-task{preview.length === 1 ? '' : 's'}
            </button>
            {preview.length > 0 && (
              <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500">
                {preview.slice(0, 3).map(p => [p.name, p.dueDate && fmtDay(p.dueDate), p.status !== 'new' && TASK_STATUS[p.status].label].filter(Boolean).join(' · ')).join('  |  ')}
                {preview.length > 3 ? '  …' : ''}
              </span>
            )}
          </div>
        </div>
      )}

      {(rows.length > 0 || !limited) && (
        <div className="overflow-hidden rounded-lg border border-slate-800">
          <table className="w-full text-xs">
            {rows.length > 0 && (
              <thead className="bg-slate-900/60 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th scope="col" className="w-20 px-2 py-1 text-left font-semibold" title="Each sub-task’s reference, for mentioning it in the description">Ref</th>
                  <th scope="col" className="px-2 py-1 text-left font-semibold" aria-sort={sorted?.key === 'name' ? (sorted.dir === 1 ? 'ascending' : 'descending') : undefined}>{sortHead('name', 'Title')}</th>
                  <th scope="col" className="w-32 px-1 py-1 text-left font-semibold">Status</th>
                  <th scope="col" className="w-36 px-1 py-1 text-left font-semibold" aria-sort={sorted?.key === 'due' ? (sorted.dir === 1 ? 'ascending' : 'descending') : undefined}>{sortHead('due', 'Due')}</th>
                  {!limited && <th scope="col" className="w-16"><span className="sr-only">Order and delete</span></th>}
                </tr>
              </thead>
            )}
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key} className="border-t border-slate-800/70 first:border-0">
                  <td className="whitespace-nowrap px-2 py-1 font-mono text-[11px] text-slate-500" title={r.number && taskNumber ? 'Use this to refer to it in the description' : 'Given a reference when the task is saved'}>
                    {r.number && taskNumber ? subNo(taskNumber, r.number) : <span className="italic text-slate-600">new</span>}
                  </td>
                  <td className="px-2 py-1">
                    {limited ? <span className={r.status === 'complete' || r.status === 'cancelled' ? 'text-slate-500 line-through' : 'text-slate-200'}>{r.name}</span> : (
                      <input value={r.name} onChange={e => edit(r.key, { name: e.target.value })} onPaste={e => onPasteInto(e, i, r)}
                        maxLength={300} aria-label={`Sub-task ${i + 1} title`} placeholder="Title" className={cell} />
                    )}
                  </td>
                  <td className="px-1 py-1">
                    <select value={r.status} onChange={e => edit(r.key, { status: e.target.value })} aria-label={`Sub-task ${i + 1} status`}
                      className={`${cell} ${TASK_STATUS[r.status]?.cls ?? ''}`}>
                      {STATUSES.map(s => <option key={s} value={s} className="bg-slate-900 text-slate-200">{TASK_STATUS[s].label}</option>)}
                    </select>
                  </td>
                  <td className="px-1 py-1">
                    {limited ? <span className={overdue(r.dueDate || null, r.status) ? 'font-semibold text-rose-400' : 'text-slate-300'}>{fmtDay(r.dueDate || null) || '—'}</span> : (
                      <DateField value={r.dueDate} onChange={v => edit(r.key, { dueDate: v })} label={`Sub-task ${i + 1} due date`}
                        className={`${cell} ${overdue(r.dueDate || null, r.status) ? 'text-rose-300' : ''}`} />
                    )}
                  </td>
                  {!limited && (
                    <td className="whitespace-nowrap px-1 py-1 text-right">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move sub-task ${i + 1} up`} className="px-0.5 text-slate-500 hover:text-slate-200 disabled:opacity-20">↑</button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Move sub-task ${i + 1} down`} className="px-0.5 text-slate-500 hover:text-slate-200 disabled:opacity-20">↓</button>
                      <button type="button" onClick={() => onChange(rows.filter(x => x.key !== r.key))} aria-label={`Delete sub-task ${i + 1}`} title="Delete this sub-task"
                        className="px-1 text-rose-400 hover:text-rose-300">×</button>
                    </td>
                  )}
                </tr>
              ))}
              {!limited && rows.length < max && (
                <tr className="border-t border-slate-800/70 first:border-0">
                  <td colSpan={5} className="px-2 py-1">
                    <input value={adding} onChange={e => setAdding(e.target.value)} onPaste={e => onPasteInto(e, rows.length)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } }} onBlur={addTyped}
                      maxLength={300} aria-label="Add a sub-task" placeholder="+ Add a sub-task (Enter), or paste several lines: Title, due date, status"
                      className={`${cell} border-dashed`} />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {note && <p className="mt-1 text-[11px] text-emerald-300">{note}</p>}
      {rows.length > 0 && <p className="mt-1 text-[11px] text-slate-500">The task’s status comes from its sub-tasks: it’s complete when they all are. Everything else (who sees it, who it’s given to, priority, categories) follows the task.</p>}
    </div>
  );
}
