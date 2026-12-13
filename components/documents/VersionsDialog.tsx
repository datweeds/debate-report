'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import CloseButton from '@/components/ui/CloseButton';
import DocViewer from './DocViewer';
import NoteViewer from './NoteViewer';

type Current = {
  id: string; kind: 'file' | 'note'; title: string; file_name: string | null; mime_type: string | null; size_bytes: number | null;
  version: number; version_note: string | null; created_at: string; updated_at: string | null;
  uploaded_by: string | null; updated_by: string | null;
  checked_out_handle: string | null; checked_out_at: string | null; checked_in_by: string | null; checked_in_at: string | null;
  mine: boolean;
};
type Version = {
  id: string; version: number; kind: 'file' | 'note'; title: string; file_name: string | null; archived_name: string;
  mime_type: string | null; size_bytes: number | null; note: string | null;
  created_by: string | null; created_at: string; archived_by: string | null; archived_at: string;
};
type Data = { document: Current; versions: Version[]; unavailable: string | null; canCheckOut: boolean; canRestore: boolean; canDelete: boolean };

const when = (d: string) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const who = (h: string | null) => (h ? `@${h}` : 'a former member');
function bytes(n: number | null) {
  if (n == null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`;
}
const inputCls = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none';

// One document's details and its archive of earlier versions, with check-out and check-in.
// A file's new version is uploaded here; a note's is written in the note editor (onEditNote).
export default function VersionsDialog({ base, docId, canModerate, startCheckIn, onEditNote, onClose, onChanged }: {
  base: string; docId: string; canModerate: boolean; startCheckIn?: boolean;
  onEditNote: () => void; onClose: () => void; onChanged: () => void;
}) {
  const url = `${base}/documents/${docId}`;
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkIn, setCheckIn] = useState(!!startCheckIn);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState('');
  const [viewing, setViewing] = useState<Version | null>(null);
  const [reading, setReading] = useState<{ title: string; body: string; byline: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const r = await fetch(`${url}/versions`);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(d.error ?? 'Couldn’t load this document’s versions'); return; }
    setData(d);
  }, [url]);
  useEffect(() => {
    let live = true;
    (async () => {
      const r = await fetch(`${url}/versions`);
      const d = await r.json().catch(() => ({}));
      if (!live) return;
      if (r.ok) setData(d); else setError(d.error ?? 'Couldn’t load this document’s versions');
    })();
    return () => { live = false; };
  }, [url]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !viewing && !reading) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, viewing, reading]);

  async function act(fn: () => Promise<Response>, done?: () => void) {
    setBusy(true); setError('');
    try {
      const r = await fn();
      if (!r.ok) { setError((await r.json().catch(() => ({}))).error ?? 'That didn’t work'); return; }
      done?.(); await load(); onChanged();
    } finally { setBusy(false); }
  }
  const checkOut = () => act(() => fetch(`${url}/checkout`, { method: 'POST' }));
  const cancel = (other: boolean) => {
    if (other && !confirm('Release this check-out? Any changes they haven’t checked in yet stay with them, not here.')) return;
    void act(() => fetch(`${url}/checkout`, { method: 'DELETE' }));
  };
  async function submitCheckIn(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    if (data.document.kind === 'file') {
      if (!file) return;
      const fd = new FormData(); fd.append('file', file); fd.append('note', note);
      await act(() => fetch(`${url}/checkin`, { method: 'POST', body: fd }), () => { setCheckIn(false); setFile(null); setNote(''); });
    } else {
      await act(() => fetch(`${url}/checkin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ release: true, note }) }),
        () => { setCheckIn(false); setNote(''); });
    }
  }
  const restore = (v: Version) => {
    if (!confirm(`Make version ${v.version} the current version?\n\nThe current version is archived first, so nothing is lost.`)) return;
    void act(() => fetch(`${url}/versions/${v.id}/restore`, { method: 'POST' }));
  };
  const remove = (v: Version) => {
    if (!confirm(`Delete version ${v.version} for good? Its file can’t be recovered.`)) return;
    void act(() => fetch(`${url}/versions/${v.id}`, { method: 'DELETE' }));
  };
  async function read(v: Version) {
    setError('');
    const r = await fetch(`${url}/versions/${v.id}`);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(d.error ?? 'Couldn’t open that version'); return; }
    setReading({ title: `${d.version.title} (version ${v.version})`, body: d.version.body ?? '', byline: `${who(v.created_by)} · ${when(v.created_at)} · archived ${when(v.archived_at)}` });
  }

  const d = data?.document;
  const name = d ? (d.kind === 'file' ? d.file_name || d.title : d.title) : '';
  const heldByOther = !!d?.checked_out_handle && !d.mine;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 px-4 py-10" onClick={onClose}>
      {viewing && (
        <DocViewer title={viewing.archived_name} fileName={viewing.archived_name} mime={viewing.mime_type}
          src={`${url}/versions/${viewing.id}/file`} onClose={() => setViewing(null)} />
      )}
      {reading && <NoteViewer title={reading.title} html={reading.body} byline={reading.byline} onClose={() => setReading(null)} />}
      <div className="w-full max-w-2xl space-y-4 rounded-2xl border border-slate-700 bg-dr-card p-5" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Document details and versions</p>
            <h2 className="truncate text-lg font-semibold text-slate-100">{d?.title ?? '…'}</h2>
          </div>
          <CloseButton onClick={onClose} />
        </div>
        {error && <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>}
        {!data ? <div className="h-32 animate-pulse rounded-xl bg-slate-800/40" /> : (
          <>
            {/* Metadata */}
            <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-xl border border-slate-800 bg-slate-900/40 p-3 text-sm">
              <dt className="text-slate-500">Name</dt><dd className="truncate text-slate-200">{name}</dd>
              <dt className="text-slate-500">Uploaded</dt><dd className="text-slate-300">{when(d!.created_at)} by {who(d!.uploaded_by)}</dd>
              <dt className="text-slate-500">Updated</dt>
              <dd className="text-slate-300">{d!.updated_at ? <>{when(d!.updated_at)} by {who(d!.updated_by ?? d!.uploaded_by)}</> : 'Not since it was uploaded'}</dd>
              <dt className="text-slate-500">Version</dt>
              <dd className="text-slate-300">{d!.version}{d!.kind === 'file' && d!.size_bytes != null ? ` · ${bytes(d!.size_bytes)}` : ''}{d!.version_note ? ` · “${d!.version_note}”` : ''}</dd>
              <dt className="text-slate-500">Status</dt>
              <dd>
                {d!.checked_out_handle
                  ? <span className="text-amber-300">🔒 Checked out by {d!.mine ? 'you' : `@${d!.checked_out_handle}`} since {when(d!.checked_out_at!)}</span>
                  : d!.checked_in_by
                    ? <span className="text-emerald-300">Checked in by @{d!.checked_in_by} · {when(d!.checked_in_at!)}</span>
                    : <span className="text-slate-400">Available to check out</span>}
              </dd>
            </dl>

            {/* Check out / check in */}
            {data.unavailable ? <p className="text-xs text-slate-500">{data.unavailable}.</p> : data.canCheckOut && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {!d!.checked_out_handle && (
                    <button onClick={() => void checkOut()} disabled={busy} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50">Check out</button>
                  )}
                  {d!.mine && (
                    <>
                      {d!.kind === 'note' && <button onClick={onEditNote} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500">Edit the note</button>}
                      <button onClick={() => setCheckIn(v => !v)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">Check in…</button>
                      <button onClick={() => cancel(false)} disabled={busy} className="px-2 text-xs text-slate-400 hover:text-slate-200">Cancel check-out</button>
                    </>
                  )}
                  {heldByOther && canModerate && (
                    <button onClick={() => cancel(true)} disabled={busy} className="rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs text-amber-200 hover:border-amber-400">Release check-out</button>
                  )}
                </div>
                {!d!.checked_out_handle && <p className="text-[11px] text-slate-500">Checking it out registers you as working on it, so nobody else can change it until you check it in.</p>}
                {d!.mine && checkIn && (
                  <form onSubmit={submitCheckIn} className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                    {d!.kind === 'file' ? (
                      <input ref={fileRef} type="file" onChange={e => setFile(e.target.files?.[0] ?? null)}
                        className="block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-1.5 file:text-sm file:text-slate-100" />
                    ) : <p className="text-xs text-slate-400">Each time you save the note, the text it replaces goes to the archive. Checking in lets others work on it again.</p>}
                    <input value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="What changed? (optional)" className={inputCls} />
                    <p className="text-[11px] text-slate-500">The current version moves to the archive below, named with today’s date and time.</p>
                    <div className="flex gap-2">
                      <button type="submit" disabled={busy || (d!.kind === 'file' && !file)} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
                        {busy ? 'Checking in…' : 'Check in'}
                      </button>
                      <button type="button" onClick={() => setCheckIn(false)} className="px-2 text-sm text-slate-500 hover:text-slate-300">Not yet</button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* The archive */}
            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-200">Archive <span className="font-normal text-slate-500">· {data.versions.length} earlier version{data.versions.length === 1 ? '' : 's'}</span></h3>
              {data.versions.length === 0 ? (
                <p className="rounded-xl border border-slate-800 p-4 text-center text-xs text-slate-500">No earlier versions yet. When a new version is checked in, the one it replaces is kept here.</p>
              ) : (
                <ul className="divide-y divide-slate-800/60 rounded-xl border border-slate-800">
                  {data.versions.map(v => (
                    <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-slate-300">v{v.version}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-slate-100">{v.kind === 'file' ? v.archived_name : `${v.title} (${when(v.archived_at)})`}</p>
                        <p className="text-[11px] text-slate-500">
                          Made by {who(v.created_by)} · {when(v.created_at)} · archived by {who(v.archived_by)} · {when(v.archived_at)}
                          {v.kind === 'file' && v.size_bytes != null ? ` · ${bytes(v.size_bytes)}` : ''}{v.note ? ` · “${v.note}”` : ''}
                        </p>
                      </div>
                      <span className="flex gap-3 text-xs">
                        {v.kind === 'file'
                          ? <><button onClick={() => setViewing(v)} className="text-blue-400 hover:text-blue-300">View</button>
                              <a href={`${url}/versions/${v.id}/file?download=1`} className="text-blue-400 hover:text-blue-300">Download</a></>
                          : <button onClick={() => void read(v)} className="text-blue-400 hover:text-blue-300">Read</button>}
                        {data.canRestore && <button onClick={() => restore(v)} disabled={busy} className="text-emerald-300 hover:text-emerald-200">Restore</button>}
                        {data.canDelete && <button onClick={() => remove(v)} disabled={busy} className="text-rose-400 hover:text-rose-300">Delete</button>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {!data.canRestore && !data.unavailable && heldByOther && <p className="mt-2 text-[11px] text-slate-500">Versions can be restored once @{d!.checked_out_handle} checks it in.</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
