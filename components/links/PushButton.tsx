'use client';

import { useEffect, useState } from 'react';

// Push an event, folder or document to the Societies this one sends to (Society Admins).
// A tick shows it's pushed; clicking opens the list of Societies to tick or untick, then a
// note of how many items went where.

export type PushState = 'direct' | 'folder' | null | undefined;
type Kind = 'event' | 'folder' | 'document';
type Target = { linkId: string; name: string; state: 'pushed' | 'folder' | 'no' };

const SEND = 'M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5';
const TICK = 'M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z';

export function PushedTick({ state, className = 'h-4 w-4' }: { state: PushState; className?: string }) {
  if (!state) return null;
  return (
    <svg className={`${className} ${state === 'direct' ? 'text-emerald-400' : 'text-emerald-400/60'}`} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"
      aria-label={state === 'direct' ? 'Pushed' : 'Pushed with its folder'} role="img">
      <title>{state === 'direct' ? 'Pushed to a linked Society' : 'Pushed with its folder'}</title>
      <path strokeLinecap="round" strokeLinejoin="round" d={TICK} />
    </svg>
  );
}

export default function PushButton({ societyId, kind, id, name, state, onChanged, className = '' }: {
  societyId: number; kind: Kind; id: string; name: string; state: PushState; onChanged: () => void; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const label = state === 'direct' ? 'Pushed: change which Societies get it' : state === 'folder' ? 'Pushed with its folder' : 'Push to a linked Society';
  return (
    <>
      <button type="button" onClick={e => { e.stopPropagation(); setOpen(true); }} title={label} aria-label={label}
        className={`inline-flex items-center rounded p-1 transition-colors hover:bg-slate-700/50 ${state ? '' : 'text-sky-300 hover:text-sky-200'} ${className}`}>
        {state ? <PushedTick state={state} /> : (
          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d={SEND} /></svg>
        )}
      </button>
      {open && <PushDialog societyId={societyId} kind={kind} id={id} name={name} onClose={changed => { setOpen(false); if (changed) onChanged(); }} />}
    </>
  );
}

function PushDialog({ societyId, kind, id, name, onClose }: { societyId: number; kind: Kind; id: string; name: string; onClose: (changed: boolean) => void }) {
  const url = `/api/societies/${societyId}/links/push`;
  const [info, setInfo] = useState<{ targets: Target[]; folders: number; documents: number } | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ added: string[]; removed: string[]; count: number; folders: number; documents: number } | null>(null);

  useEffect(() => {
    void fetch(`${url}?kind=${kind}&id=${id}`).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? 'Couldn’t load the linked Societies.'); return; }
      setInfo(d);
      setChosen((d.targets as Target[]).filter(t => t.state !== 'no').map(t => t.linkId));
    });
  }, [url, kind, id]);

  async function save() {
    setBusy(true); setError('');
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, id, linkIds: chosen }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(d.error ?? 'Couldn’t push it.'); return; }
    setDone(d);
  }

  const what = (n: { count: number; folders: number; documents: number }) => kind === 'event' ? '1 event'
    : kind === 'document' ? '1 document'
    : `${n.count} item${n.count === 1 ? '' : 's'} (${n.folders} folder${n.folders === 1 ? '' : 's'}, ${n.documents} document${n.documents === 1 ? '' : 's'})`;
  const list = (names: string[]) => names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const changed = !!info && info.targets.some(t => t.state !== 'folder' && (t.state === 'pushed') !== chosen.includes(t.linkId));

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" onClick={e => e.stopPropagation()}>
      <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px]" onClick={() => onClose(!!done)} />
      <div role="dialog" aria-modal="true" aria-labelledby="push-title" className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-dr-card text-left shadow-2xl">
        <div className="space-y-3 px-5 py-4">
          {done ? (
            <>
              <p id="push-title" className="text-sm font-semibold text-slate-100">{done.added.length ? '✓ Pushed' : 'Done'}</p>
              {done.added.length > 0 && (
                <p className="text-sm text-slate-300">Pushed <span className="font-semibold text-slate-100">{what(done)}</span> to <span className="font-semibold text-emerald-300">{list(done.added)}</span>.
                  {' '}Their members can now read {kind === 'event' ? 'it in their calendar' : 'it in their Documents'}; edits here show there too.</p>
              )}
              {done.removed.length > 0 && <p className="text-sm text-slate-300">Stopped sharing “{name}” with <span className="font-semibold text-slate-100">{list(done.removed)}</span>.</p>}
              {!done.added.length && !done.removed.length && <p className="text-sm text-slate-400">Nothing changed.</p>}
              <div className="pt-1"><button autoFocus onClick={() => onClose(true)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500">OK</button></div>
            </>
          ) : (
            <>
              <p id="push-title" className="text-sm font-semibold text-slate-100">Push “{name}”</p>
              {kind === 'folder' && info && (
                <p className="text-xs text-slate-400">The whole folder goes: {what({ count: info.folders + info.documents, folders: info.folders, documents: info.documents })}, and anything added to it later. Sealed folders inside it stay here.</p>
              )}
              <p className="text-xs text-slate-500">They see it read-only and always up to date. Untick a Society to stop sharing it with them.</p>
              {error && <p className="text-xs text-rose-400">{error}</p>}
              {!info && !error && <div className="h-16 animate-pulse rounded-lg bg-slate-800/40" />}
              {info && !info.targets.length && (
                <p className="text-sm text-slate-300">This Society doesn’t send to any other Society yet. In Society Admin, invite a Society under <span className="text-slate-100">Linked Societies</span>; once they accept, you can push to them.</p>
              )}
              {info && info.targets.length > 0 && (
                <ul className="space-y-1.5">
                  {info.targets.map(t => (
                    <li key={t.linkId}>
                      <label className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm ${t.state === 'folder' ? 'border-slate-800 text-slate-500' : 'border-slate-700 text-slate-200 hover:border-slate-500'}`}>
                        <input type="checkbox" className="accent-emerald-500" disabled={t.state === 'folder'}
                          checked={t.state === 'folder' || chosen.includes(t.linkId)}
                          onChange={e => setChosen(c => e.target.checked ? [...c, t.linkId] : c.filter(x => x !== t.linkId))} />
                        <span className="flex-1">{t.name}</span>
                        {t.state === 'pushed' && <span className="text-[11px] text-emerald-300">pushed</span>}
                        {t.state === 'folder' && <span className="text-[11px]">with its folder</span>}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex items-center gap-2 pt-1">
                {info && info.targets.length > 0 && (
                  <button onClick={() => void save()} disabled={busy || !changed}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
                )}
                <button onClick={() => onClose(false)} className="px-2 text-sm text-slate-500 hover:text-slate-300">Cancel</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
