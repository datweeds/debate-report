'use client';

// One video, through its steps: script review, making it, final review, publishing, and after.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import ScriptEditor from './ScriptEditor';
import EmbedCode from './EmbedCode';
import type { ClaimActivity } from './FocusPanel';
import {
  send, btn, btnGhost, btnDanger, card, inputCls, when, mmss, plural, Notice, Progress, StatusChip, BUSY, NEXT_STEP,
  type Status, type Manifest, type Snapshot, type Item, type Cost,
} from './shared';

type Detail = {
  project: { id: string; title: string; debate_id: string; status: Status; failure: string | null; visibility: 'public' | 'members' | null; share_token: string | null;
    published_version: string | null; published_at: string | null; out_of_date_at: string | null; alerts: { ref: string; what: string; at: string }[]; settings: { visibility: 'public' | 'members' } };
  version: { id: string; number: number; manifest: Manifest; hash: string; reason: string; notes: string[]; ai: { model?: string } | null; created_at: string } | null;
  snapshot: Snapshot | null; latest: number;
  versions: { number: number; reason: string; created_at: string; by: string | null }[];
  items: Item[]; approvals: { stage: string; by: string | null; by_id: string; revoked_at: string | null; content_hash: string; created_at: string }[];
  assets: { kind: string; checksum: string; bytes: number; seconds: number | null }[];
  jobs: { id: string; kind: string; status: string; progress: { pct?: number; step?: string }; error: string | null; created_at: string; version: number | null }[];
  history: { action: string; detail: string | null; version_number: number | null; at: string; by: string | null }[];
  approversNeeded: number; swaps: { for: { ref: string; title: string }[]; against: { ref: string; title: string }[] }; cost: Cost; me: string;
  activity: ClaimActivity[]; suggested: number;
  report: { seconds: number; steps: Record<string, number>; voice: { engine?: string; voiced?: number; cached?: number; takes?: number; withPicture?: number } } | null;
};

const WHAT: Record<string, string> = { deleted: 'was deleted', retracted: 'was retracted', hidden: 'was hidden by moderation', flagged: 'was flagged and is awaiting moderation' };
const BASE_URL = typeof window !== 'undefined' ? window.location.origin : '';

export default function ProjectView({ sid, pid, onBack, onChanged }: { sid: number; pid: string; onBack: () => void; onChanged: () => void }) {
  const base = `/api/societies/${sid}/videos/${pid}`;
  const [d, setD] = useState<Detail | null>(null);
  const [viewVersion, setViewVersion] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);

  useEffect(() => {
    let live = true;
    void fetch(`${base}${viewVersion ? `?version=${viewVersion}` : ''}`).then(async r => {
      const j = await r.json().catch(() => ({}));
      if (!live) return;
      if (!r.ok) setError(j.error ?? 'This video couldn’t be loaded'); else { setD(j); setError(null); }
    });
    return () => { live = false; };
  }, [base, viewVersion, tick]);

  // While a step runs, check back every few seconds
  const status = d?.project.status;
  useEffect(() => {
    if (!status || !BUSY.includes(status)) return;
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
  }, [status, reload]);

  async function act(label: string, body: Record<string, unknown>, confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return false;
    setBusy(label); setError(null);
    const r = await send(base, 'PATCH', body);
    setBusy(null);
    if (!r.ok) { setError(String(r.data.error ?? 'That didn’t work')); return false; }
    reload(); onChanged();
    return true;
  }
  async function remove() {
    if (!confirm('Delete this video, all its versions and files? This can’t be undone.')) return;
    const r = await send(base, 'DELETE');
    if (!r.ok) { setError(String(r.data.error ?? 'That didn’t work')); return; }
    onChanged(); onBack();
  }

  if (!d) return <div className="py-10 text-center text-sm text-slate-400">{error ?? 'Loading…'}</div>;
  const p = d.project, v = d.version, job = d.jobs.find(j => j.status === 'queued' || j.status === 'running');
  const videoAsset = d.assets.find(a => a.kind === 'video');
  const fileUrl = (kind: string, extra = '') => `${base}/file/${kind}?version=${v?.number ?? ''}${extra}`;
  const showEditor = v && d.snapshot && (p.status === 'script_review' || editing || viewVersion);
  const finalApprovals = d.approvals.filter(a => a.stage === 'final' && !a.revoked_at && a.content_hash === videoAsset?.checksum);
  const myFinal = finalApprovals.some(a => a.by_id === d.me);
  const renderItems = d.items.filter(i => i.origin === 'render');

  return (
    <div className="space-y-4">
      <div>
        <button type="button" onClick={onBack} className="text-sm text-slate-400 hover:text-slate-200">← All videos</button>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold text-slate-100">{p.title}</h2>
          <StatusChip s={p.status} pct={job?.progress?.pct} />
          {p.published_version && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">Live · {p.visibility === 'public' ? 'anyone with the link' : 'members'}</span>}
          {v && <span className="text-xs text-slate-500">Version {v.number}</span>}
        </div>
        <p className="mt-0.5 text-sm text-slate-400">
          <Link href={`/chamber?resolution=${p.debate_id}`} className="text-blue-300 hover:underline">Open the debate</Link>
          {d.snapshot && <> · Snapshot {when(d.snapshot.capturedAt)}</>} · Next: {NEXT_STEP[p.status]}
        </p>
      </div>

      {error && <Notice tone="bad">{error}</Notice>}

      {p.alerts?.length > 0 && (
        <Notice tone="bad">
          <strong>A statement in this video has changed.</strong>{' '}
          {p.alerts.map(a => `${a.ref} ${WHAT[a.what] ?? a.what} (${when(a.at)})`).join('; ')}.{' '}
          {p.published_version ? 'Consider unpublishing it, or make a new version.' : 'Make a new version from the debate as it stands.'}
        </Notice>
      )}
      {p.out_of_date_at && (
        <Notice tone="warn">
          The debate has changed since this video’s snapshot ({when(p.out_of_date_at)}).{' '}
          {!BUSY.includes(p.status) && <button type="button" className="font-semibold text-amber-200 underline" disabled={!!busy}
            onClick={() => act('refresh', { action: 'refresh' }, 'Take a new snapshot and write a new script? Your edits stay in the earlier versions. A published video stays up until you publish the new one.')}>Make a new version from the debate as it is now</button>}
        </Notice>
      )}

      {/* Working */}
      {BUSY.includes(p.status) && (
        <div className={`${card} space-y-3 p-4`}>
          <Progress pct={job?.progress?.pct ?? 0} step={job?.progress?.step ?? (job?.status === 'queued' ? 'Waiting to start' : 'Starting')} />
          <p className="text-xs text-slate-500">
            {p.status === 'rendering' ? (v?.manifest.settings.narration === 'recorded'
                ? 'Fitting your recordings to the scenes, drawing them and putting them together: usually 10 to 15 minutes, longer if another video is being made.'
                : 'Voicing every line, drawing the scenes and putting them together: usually 5 to 10 minutes, longer if another video is being made. Lines voiced before come from the cache.')
              : 'Choosing the most debated arguments (by votes, chat and replies), writing the narration and checking it: usually under a minute.'} You can leave this page.
          </p>
          <button type="button" className={btnGhost} disabled={!!busy} onClick={() => act('stop', { action: 'stop' }, p.status === 'rendering' ? 'Stop making the video? It goes back to script review.' : 'Stop writing the script?')}>Stop</button>
        </div>
      )}

      {p.status === 'failed' && (
        <div className={`${card} space-y-3 p-4`}>
          <Notice tone="bad">{p.failure ?? 'Something went wrong.'}</Notice>
          <button type="button" className={btn} disabled={!!busy} onClick={() => act('retry', { action: 'retry' })}>Retry</button>
        </div>
      )}

      {/* Script review (or editing after) */}
      {showEditor && (
        <ScriptEditor key={`${v!.number}-${v!.hash}`} base={base} version={v!.number} latest={d.latest} manifest={v!.manifest} hash={v!.hash} snapshot={d.snapshot!}
          items={d.items} approvals={d.approvals} approversNeeded={d.approversNeeded} me={d.me} swaps={d.swaps} cost={d.cost} activity={d.activity ?? []} suggested={d.suggested ?? 4}
          readOnly={!(p.status === 'script_review' || editing)}
          onSaved={() => { setEditing(false); reload(); onChanged(); }} onViewVersion={n => setViewVersion(n)} />
      )}
      {v?.notes?.length && p.status === 'script_review' ? <Notice>{v.notes.join(' ')}</Notice> : null}

      {/* Final review */}
      {!viewVersion && !editing && v && videoAsset && ['final_review', 'approved', 'published', 'unpublished'].includes(p.status) && (
        <div className={`${card} space-y-4 p-4`}>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div>
              <video key={videoAsset.checksum} controls preload="metadata" poster={fileUrl('poster')} className="w-full rounded-lg border border-slate-800 bg-black">
                <source src={fileUrl('video')} type="video/mp4" />
                <track kind="captions" src={fileUrl('captions')} srcLang="en" label="English" default />
              </video>
              <p className="mt-1.5 text-xs text-slate-500">
                {mmss(videoAsset.seconds)} · {(videoAsset.bytes / 1048576).toFixed(0)} MB · captions and transcript included ·{' '}
                <a href={fileUrl('video', '&download=1')} className="text-blue-300 hover:underline">Download</a>
              </p>
              <Transcript url={fileUrl('transcript')} />
            </div>
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-100">Checks on the finished video</h3>
              {!renderItems.length ? <p className="text-xs text-emerald-300">Length, audio, captions and pauses all passed.</p> : (
                <ul className="space-y-1.5 text-xs">{renderItems.map(i => <li key={i.id} className={i.severity === 'blocking' ? 'text-rose-200' : 'text-amber-200'}>{i.severity === 'blocking' ? '⛔' : '⚠'} {i.reason}</li>)}</ul>
              )}
              {d.report && (d.report.voice.engine === 'recorded'
                ? <p className="text-xs text-slate-500">Narrated from {plural(d.report.voice.takes ?? 0, 'recording')}{d.report.voice.withPicture ? `, ${d.report.voice.withPicture} on camera` : ''}.</p>
                : <p className="text-xs text-slate-500">{plural(d.report.voice.voiced ?? 0, 'line')} voiced, {d.report.voice.cached ?? 0} from the cache.</p>)}
              {d.items.filter(i => i.origin !== 'render' && i.accepted_at).length > 0 && (
                <p className="text-xs text-slate-400">{plural(d.items.filter(i => i.origin !== 'render' && i.accepted_at).length, 'advisory item')} accepted at script review.</p>
              )}

              {p.status === 'final_review' && (
                <FinalActions busy={busy} need={d.approversNeeded} count={finalApprovals.length} mine={myFinal}
                  blocked={renderItems.some(i => i.severity === 'blocking')}
                  onApprove={() => act('approve', { action: 'approve_video', version: v.number, hash: videoAsset.checksum })}
                  onChanges={reason => act('changes', { action: 'request_changes', reason })} />
              )}
              {p.status === 'approved' && <PublishBox busy={busy} defaultVis={p.settings.visibility ?? 'members'} onPublish={vis => act('publish', { action: 'publish', visibility: vis })}
                onChanges={() => act('changes', { action: 'request_changes', reason: 'Changed after approval' })} />}
            </div>
          </div>
        </div>
      )}

      {/* Published */}
      {p.published_version && p.share_token && !viewVersion && (
        <div className={`${card} space-y-3 p-4`}>
          <h3 className="text-sm font-semibold text-slate-100">Published {when(p.published_at)}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input readOnly className={`${inputCls} max-w-md`} value={`${BASE_URL}/v/${p.share_token}`} onFocus={e => e.currentTarget.select()} aria-label="Link" />
            <button type="button" className={btnGhost} onClick={() => navigator.clipboard?.writeText(`${BASE_URL}/v/${p.share_token}`)}>Copy link</button>
            <a href={`/v/${p.share_token}`} target="_blank" rel="noopener" className={btnGhost}>Open</a>
          </div>
          {p.visibility === 'public' ? <EmbedCode url={`${BASE_URL}/v/${p.share_token}`} /> : <p className="text-xs text-slate-500">Members of the Society can watch it after logging in. Embedding is for public links only.</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" className={btnDanger} disabled={!!busy}
              onClick={() => act('unpublish', { action: 'unpublish' }, 'Unpublish it? The link and any embeds stop working at once. Copies people have downloaded can’t be recalled.')}>Unpublish</button>
            {!editing && p.status !== 'script_review' && !BUSY.includes(p.status) && <button type="button" className={btnGhost} onClick={() => setEditing(true)}>Edit the script</button>}
          </div>
          {editing && <p className="text-xs text-slate-500">The published version stays up while you work on a new one; publish the new one to replace it.</p>}
        </div>
      )}

      {p.status === 'unpublished' && !p.published_version && (
        <div className={`${card} flex flex-wrap items-center gap-2 p-4`}>
          <p className="text-sm text-slate-300">Unpublished: the link doesn’t work.</p>
          <button type="button" className={btn} disabled={!!busy} onClick={() => act('reopen', { action: 'reopen' })}>Publish again…</button>
        </div>
      )}

      {/* Versions and history */}
      <div className="grid gap-3 md:grid-cols-2">
        <details className={`${card} p-3`}>
          <summary className="cursor-pointer text-sm font-semibold text-slate-200">Versions ({d.versions.length})</summary>
          <ul className="mt-2 space-y-1 text-xs text-slate-400">
            {d.versions.map(x => (
              <li key={x.number}>
                <button type="button" className="text-blue-300 hover:underline" onClick={() => setViewVersion(x.number === d.latest ? null : x.number)}>Version {x.number}</button>
                {' '}· {x.reason} · {x.by ?? 'new.vote'} · {when(x.created_at)}
              </li>
            ))}
          </ul>
        </details>
        <details className={`${card} p-3`}>
          <summary className="cursor-pointer text-sm font-semibold text-slate-200">History</summary>
          <ul className="mt-2 space-y-1 text-xs text-slate-400">
            {d.history.map((h, i) => <li key={i}><span className="text-slate-500">{when(h.at)}</span> · {h.action}{h.version_number ? ` (v${h.version_number})` : ''}{h.by ? ` · ${h.by}` : ''}{h.detail ? `: ${h.detail}` : ''}</li>)}
          </ul>
        </details>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-3">
        {!p.published_version && !['cancelled'].includes(p.status) && <button type="button" className={btnGhost} disabled={!!busy} onClick={() => act('cancel', { action: 'cancel' }, 'Cancel this video? You can still delete it afterwards.')}>Cancel video</button>}
        {!p.published_version && !BUSY.includes(p.status) && <button type="button" className={btnDanger} onClick={remove}>Delete video</button>}
      </div>
    </div>
  );
}

function Transcript({ url }: { url: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <details className="mt-3 rounded-lg border border-slate-800 p-3" onToggle={e => { if ((e.target as HTMLDetailsElement).open && text == null) void fetch(url).then(r => r.text()).then(setText); }}>
      <summary className="cursor-pointer text-sm text-slate-200">Transcript</summary>
      <div className="mt-2 space-y-1.5 text-sm leading-relaxed text-slate-300">{text == null ? 'Loading…' : text.split('\n').filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}</div>
    </details>
  );
}

function FinalActions({ busy, need, count, mine, blocked, onApprove, onChanges }: {
  busy: string | null; need: number; count: number; mine: boolean; blocked: boolean; onApprove: () => void; onChanges: (reason: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <div className="space-y-2 border-t border-slate-800 pt-3">
      <p className="text-xs text-slate-400">Watch it all the way through, with the captions. Approving records exactly this file.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} disabled={!!busy || mine || blocked} onClick={onApprove} title={blocked ? 'A blocking check must be fixed first' : mine ? 'You’ve approved it' : undefined}>
          {need > 1 ? `Approve video (${count} of ${need})` : 'Approve video'}
        </button>
        <button type="button" className={btnGhost} disabled={!!busy} onClick={() => setAsking(a => !a)}>Request changes</button>
      </div>
      {asking && (
        <div className="space-y-1.5">
          <textarea className={inputCls} rows={2} placeholder="What needs changing (optional)" value={reason} onChange={e => setReason(e.target.value)} />
          <button type="button" className={btnGhost} disabled={!!busy} onClick={() => onChanges(reason)}>Back to script review</button>
          <p className="text-xs text-slate-500">Only the lines you change are voiced again. With your own recording, record the scenes again at script review.</p>
        </div>
      )}
    </div>
  );
}

function PublishBox({ busy, defaultVis, onPublish, onChanges }: { busy: string | null; defaultVis: 'public' | 'members'; onPublish: (v: 'public' | 'members') => void; onChanges: () => void }) {
  const [vis, setVis] = useState<'public' | 'members'>(defaultVis);
  return (
    <div className="space-y-2 border-t border-slate-800 pt-3">
      <h3 className="text-sm font-semibold text-slate-100">Publish</h3>
      <label className="flex items-start gap-2 text-sm text-slate-300"><input type="radio" className="mt-1" checked={vis === 'members'} onChange={() => setVis('members')} />
        <span>Members only<span className="block text-xs text-slate-500">Members watch it in the Society’s Videos tab, or by the link after logging in.</span></span></label>
      <label className="flex items-start gap-2 text-sm text-slate-300"><input type="radio" className="mt-1" checked={vis === 'public'} onChange={() => setVis('public')} />
        <span>Anyone with the link<span className="block text-xs text-slate-500">Only for debates anyone can read. Can be embedded on other websites.</span></span></label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} disabled={!!busy} onClick={() => onPublish(vis)}>Publish</button>
        <button type="button" className={btnGhost} disabled={!!busy} onClick={onChanges}>Change something first</button>
      </div>
      <p className="text-xs text-slate-500">Nothing is published until you press Publish. You can unpublish at any time.</p>
    </div>
  );
}
