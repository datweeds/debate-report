'use client';

// A Society's Videos tab (the Video Studio extension). Society Admins: the Video Workflow (videos,
// new video, published, settings). Members: the Society's published videos.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import ProjectView from './ProjectView';
import {
  send, btn, card, inputCls, when, mmss, Notice, StatusChip, CostLine, NEXT_STEP, plural,
  type Status, type Cost, type Voice,
} from './shared';

type Row = {
  id: string; title: string; debate_id: string; status: Status; visibility: 'public' | 'members' | null; share_token: string | null; live: boolean;
  out_of_date_at: string | null; alerts: number; version: number | null; seconds: number | null; published_seconds: number | null; published_number: number | null;
  published_at: string | null; updated_at: string; progress: { pct?: number } | null;
};
type Debate = { id: string; title: string; status: string; claims: number; open_to_all: boolean };
type Settings = { voice: string; target_seconds: number; visibility: 'public' | 'members'; approvers: 1 | 2; pronounce: { word: string; say: string }[] };
type Data = { admin: boolean; videos: Row[]; debates?: Debate[]; settings?: Settings; cost?: Cost; voices?: Voice[]; lengths?: { seconds: number; label: string }[] };
type Tab = 'videos' | 'new' | 'published' | 'settings';

export default function VideoStudio({ sid }: { sid: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const open = sp.get('p');
  const preDebate = sp.get('new');
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);
  const tab: Tab = (sp.get('tab') as Tab) || (preDebate ? 'new' : 'videos');

  const go = useCallback((next: { tab?: Tab; p?: string | null }) => {
    const q = new URLSearchParams(sp.toString());
    q.delete('new');
    if (next.tab !== undefined) { if (next.tab === 'videos') q.delete('tab'); else q.set('tab', next.tab); }
    if (next.p !== undefined) { if (next.p) q.set('p', next.p); else q.delete('p'); }
    const s = q.toString();
    router.replace(`${pathname}${s ? `?${s}` : ''}`, { scroll: false });
  }, [pathname, router, sp]);

  useEffect(() => {
    void fetch(`/api/societies/${sid}/videos`).then(async r => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(j.error ?? 'Videos couldn’t be loaded'); else setData(j);
    });
  }, [sid, tick]);
  // The list refreshes while anything is being made
  const anyBusy = data?.videos.some(v => ['snapshotting', 'scripting', 'rendering'].includes(v.status));
  useEffect(() => { if (!anyBusy || open) return; const t = setInterval(reload, 5000); return () => clearInterval(t); }, [anyBusy, open, reload]);

  if (error) return <div className="pt-6"><Notice tone="bad">{error}</Notice></div>;
  if (!data) return <div className="py-10 text-center text-sm text-slate-400">Loading…</div>;

  if (!data.admin) return <div className="pt-4"><PublishedList sid={sid} rows={data.videos} admin={false} /></div>;
  if (open) return <div className="pt-4"><ProjectView sid={sid} pid={open} onBack={() => go({ p: null })} onChanged={reload} /></div>;

  const tabs: [Tab, string][] = [['videos', 'Videos'], ['new', 'New video'], ['published', 'Published'], ['settings', 'Settings']];
  return (
    <div className="space-y-4 pt-4">
      <div className="sticky top-16 z-30 -mx-1 flex h-12 items-center gap-1 overflow-x-auto border-b border-slate-800 bg-dr-base px-1 [scrollbar-width:none]">
        {tabs.map(([k, l]) => (
          <button key={k} type="button" onClick={() => go({ tab: k })} aria-current={tab === k ? 'page' : undefined}
            className={`flex-shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm ${tab === k ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>{l}</button>
        ))}
        <Link href="/guides/videos" className="ml-auto flex-shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm text-blue-300 hover:text-blue-200">Guide</Link>
        <span className="hidden flex-shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 sm:inline">Beta</span>
      </div>
      {tab === 'videos' && <VideoList rows={data.videos} onOpen={id => go({ p: id })} onNew={() => go({ tab: 'new' })} />}
      {tab === 'new' && <NewVideo sid={sid} data={data} preDebate={preDebate} onCreated={id => { reload(); go({ tab: 'videos', p: id }); }} />}
      {tab === 'published' && <PublishedList sid={sid} rows={data.videos.filter(v => v.live)} admin onOpen={id => go({ p: id })} />}
      {tab === 'settings' && data.settings && <SettingsPanel sid={sid} settings={data.settings} voices={data.voices ?? []} lengths={data.lengths ?? []} onSaved={reload} />}
    </div>
  );
}

function VideoList({ rows, onOpen, onNew }: { rows: Row[]; onOpen: (id: string) => void; onNew: () => void }) {
  if (!rows.length) return (
    <div className={`${card} p-6 text-center`}>
      <p className="text-slate-200">No videos yet.</p>
      <p className="mt-1 text-sm text-slate-400">Turn a debate into a short narrated video: the question, the main arguments on each side, how members have voted and where it stands. You review the script before anything is voiced, and the finished video before anyone sees it.</p>
      <button type="button" className={`${btn} mt-4`} onClick={onNew}>Make a video</button>
    </div>
  );
  return (
    <div className={`${card} divide-y divide-slate-800`}>
      {rows.map(r => (
        <button key={r.id} type="button" onClick={() => onOpen(r.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-slate-800/40">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-slate-100">{r.title}</span>
            <span className="block text-xs text-slate-500">
              {r.version ? `Version ${r.version}` : 'No script yet'}{r.seconds ? ` · ${mmss(r.seconds)}` : ''} · Next: {NEXT_STEP[r.status]} · {when(r.updated_at)}
            </span>
          </span>
          {r.alerts > 0 && <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-200">Statement changed</span>}
          {r.out_of_date_at && <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-200">Debate has changed</span>}
          {r.live && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">Live{r.published_number && r.published_number !== r.version ? ` (v${r.published_number})` : ''}</span>}
          <StatusChip s={r.status} pct={r.progress?.pct ?? null} />
        </button>
      ))}
    </div>
  );
}

function NewVideo({ sid, data, preDebate, onCreated }: { sid: number; data: Data; preDebate: string | null; onCreated: (id: string) => void }) {
  const s = data.settings!;
  const debates = data.debates ?? [];
  const [debate, setDebate] = useState(preDebate && debates.some(d => d.id === preDebate) ? preDebate : '');
  const [length, setLength] = useState(s.target_seconds);
  const [voice, setVoice] = useState(s.voice);
  const [vis, setVis] = useState<'public' | 'members'>(s.visibility);
  const [first, setFirst] = useState<'auto' | 'for' | 'against'>('auto');
  const [narration, setNarration] = useState<'voice' | 'recorded'>('voice');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = debates.find(x => x.id === debate);
  async function start() {
    setBusy(true); setError(null);
    const r = await send(`/api/societies/${sid}/videos`, 'POST', { debateId: debate, targetSeconds: length, voice, visibility: d && !d.open_to_all ? 'members' : vis, narration, ...(first !== 'auto' ? { firstSide: first } : {}) });
    setBusy(false);
    if (!r.ok) { setError(String(r.data.error ?? 'That didn’t work')); return; }
    onCreated(String(r.data.id));
  }
  return (
    <div className={`${card} max-w-2xl space-y-5 p-5`}>
      <div>
        <h2 className="text-lg font-semibold text-slate-100">New video</h2>
        <p className="text-sm text-slate-400">new.vote takes a snapshot of the debate, proposes the most debated arguments to focus on, and writes a script for you to review. Nothing is voiced or shown to anyone until you approve it. <Link href="/guides/videos" className="text-blue-300 hover:underline">Read the guide</Link></p>
      </div>
      <label className="block text-sm text-slate-300">Debate
        <select className={`${inputCls} mt-1`} value={debate} onChange={e => setDebate(e.target.value)}>
          <option value="">Choose a debate…</option>
          {debates.map(x => <option key={x.id} value={x.id} disabled={!x.claims}>{x.title.slice(0, 90)}{x.status === 'closed' ? ' (closed)' : ''} · {plural(x.claims, 'claim')}</option>)}
        </select>
        {d && !d.open_to_all && <span className="mt-1 block text-xs text-amber-200">This debate isn’t open to everyone, so its video can be published to members only. Sealed debates can’t be made into videos.</span>}
      </label>
      <fieldset>
        <legend className="text-sm text-slate-300">Length</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {(data.lengths ?? []).map(l => (
            <label key={l.seconds} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${length === l.seconds ? 'border-blue-500 bg-blue-500/10 text-blue-100' : 'border-slate-700 text-slate-300'}`}>
              <input type="radio" className="sr-only" checked={length === l.seconds} onChange={() => setLength(l.seconds)} />{l.label}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">Every video opens with a quick look at all the arguments, then focuses on the most debated (by votes, chat and replies): 2, 4, 6 or 8 of them, by length. You can change which at script review.</p>
      </fieldset>
      <fieldset>
        <legend className="text-sm text-slate-300">Who narrates it</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {([['voice', 'The generated voice'], ['recorded', 'My own recording']] as const).map(([k, label]) => (
            <label key={k} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${narration === k ? 'border-blue-500 bg-blue-500/10 text-blue-100' : 'border-slate-700 text-slate-300'}`}>
              <input type="radio" className="sr-only" checked={narration === k} onChange={() => setNarration(k)} />{label}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">{narration === 'recorded'
          ? 'After the script is written, you record each scene (on camera or voice only, here or by uploading files) before approving it. On camera, you open the video full screen, then appear in a corner circle.'
          : 'Made on new.vote’s own server from the script. You can switch to your own recording at script review.'}</p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {narration === 'voice' && <label className="block text-sm text-slate-300">Voice
          <select className={`${inputCls} mt-1`} value={voice} onChange={e => setVoice(e.target.value)}>
            {(data.voices ?? []).map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
        </label>}
        <label className="block text-sm text-slate-300">Which side speaks first
          <select className={`${inputCls} mt-1`} value={first} onChange={e => setFirst(e.target.value as 'auto' | 'for' | 'against')}>
            <option value="auto">Take turns, video by video</option><option value="for">For</option><option value="against">Against</option>
          </select>
        </label>
      </div>
      <fieldset>
        <legend className="text-sm text-slate-300">Who it’s for (you choose again when you publish)</legend>
        <div className="mt-1 flex flex-wrap gap-4 text-sm text-slate-300">
          <label className="flex items-center gap-1.5"><input type="radio" checked={vis === 'members'} onChange={() => setVis('members')} /> Members</label>
          <label className="flex items-center gap-1.5"><input type="radio" checked={vis === 'public'} disabled={!!d && !d.open_to_all} onChange={() => setVis('public')} /> Anyone with the link</label>
        </div>
      </fieldset>
      <ul className="space-y-1 text-xs text-slate-400">
        <li>✓ Captions and a full transcript are always included.</li>
        <li>✓ Members’ names are never shown or spoken, and nobody’s individual vote is used: only totals.</li>
        <li>✓ The video says who narrates it (an AI voice, or you), and gives the date of the snapshot.</li>
      </ul>
      <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
        <p className="text-sm text-slate-200">Cost</p>
        <CostLine cost={data.cost ?? null} what="new" />
        <p className="text-xs text-slate-400">Voice and pictures are made on new.vote’s own servers: no charge during the beta.</p>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      <button type="button" className={btn} disabled={busy || !debate} onClick={start}>{busy ? 'Taking the snapshot…' : 'Write the script'}</button>
    </div>
  );
}

function PublishedList({ sid, rows, admin, onOpen }: { sid: number; rows: Row[]; admin: boolean; onOpen?: (id: string) => void }) {
  if (!rows.length) return <div className={`${card} p-6 text-center text-sm text-slate-400`}>{admin ? 'No videos are published yet.' : 'This Society hasn’t published any videos yet.'}</div>;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(r => (
        <div key={r.id} className={`${card} overflow-hidden`}>
          <Link href={`/v/${r.share_token}`} className="block aspect-video bg-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/societies/${sid}/videos/${r.id}/file/poster${admin && r.published_number ? `?version=${r.published_number}` : ''}`} alt="" className="h-full w-full object-cover" loading="lazy" />
          </Link>
          <div className="space-y-1 p-3">
            <Link href={`/v/${r.share_token}`} className="block text-sm font-medium text-slate-100 hover:underline">{r.title}</Link>
            <p className="text-xs text-slate-500">{mmss(r.published_seconds)} · {r.visibility === 'public' ? 'Anyone with the link' : 'Members'} · {when(r.published_at)}</p>
            {admin && onOpen && <button type="button" className="text-xs text-blue-300 hover:underline" onClick={() => onOpen(r.id)}>Manage</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

function SettingsPanel({ sid, settings, voices, lengths, onSaved }: { sid: number; settings: Settings; voices: Voice[]; lengths: { seconds: number; label: string }[]; onSaved: () => void }) {
  const [s, setS] = useState<Settings>(settings);
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  async function save() {
    const r = await send(`/api/societies/${sid}/videos/settings`, 'PATCH', { ...s, pronounce: s.pronounce.filter(f => f.word.trim() && f.say.trim()) });
    setMsg(r.ok ? { tone: 'good', text: 'Saved.' } : { tone: 'bad', text: String(r.data.error ?? 'That didn’t work') });
    if (r.ok) onSaved();
  }
  return (
    <div className={`${card} max-w-2xl space-y-5 p-5`}>
      <h2 className="text-lg font-semibold text-slate-100">Settings</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm text-slate-300">Default voice
          <select className={`${inputCls} mt-1`} value={s.voice} onChange={e => setS({ ...s, voice: e.target.value })}>{voices.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}</select>
        </label>
        <label className="block text-sm text-slate-300">Default length
          <select className={`${inputCls} mt-1`} value={s.target_seconds} onChange={e => setS({ ...s, target_seconds: Number(e.target.value) })}>{lengths.map(l => <option key={l.seconds} value={l.seconds}>{l.label}</option>)}</select>
        </label>
        <label className="block text-sm text-slate-300">Usually for
          <select className={`${inputCls} mt-1`} value={s.visibility} onChange={e => setS({ ...s, visibility: e.target.value as Settings['visibility'] })}>
            <option value="members">Members</option><option value="public">Anyone with the link</option>
          </select>
        </label>
        <label className="block text-sm text-slate-300">Approvals needed
          <select className={`${inputCls} mt-1`} value={s.approvers} onChange={e => setS({ ...s, approvers: Number(e.target.value) as 1 | 2 })}>
            <option value={1}>One Society Admin</option><option value={2}>Two different Society Admins</option>
          </select>
          <span className="mt-1 block text-xs text-slate-500">For both the script and the finished video.</span>
        </label>
      </div>
      <div>
        <p className="text-sm text-slate-300">Pronunciation</p>
        <p className="text-xs text-slate-500">Words the voice gets wrong, such as names. New videos start with these; each video can add its own.</p>
        <div className="mt-2 space-y-1.5">
          {s.pronounce.map((f, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input className={inputCls} value={f.word} placeholder="Word" aria-label="Word" onChange={e => setS({ ...s, pronounce: s.pronounce.map((x, j) => j === i ? { ...x, word: e.target.value } : x) })} />
              <span className="text-slate-500">→</span>
              <input className={inputCls} value={f.say} placeholder="Say it as" aria-label="Say it as" onChange={e => setS({ ...s, pronounce: s.pronounce.map((x, j) => j === i ? { ...x, say: e.target.value } : x) })} />
              <button type="button" className="px-1 text-slate-500 hover:text-rose-300" aria-label="Remove" onClick={() => setS({ ...s, pronounce: s.pronounce.filter((_, j) => j !== i) })}>×</button>
            </div>
          ))}
          <button type="button" className="text-xs text-blue-300 hover:underline" onClick={() => setS({ ...s, pronounce: [...s.pronounce, { word: '', say: '' }] })}>+ Add a word</button>
        </div>
      </div>
      <p className="text-xs text-slate-500">Spending: video scripts use the Society’s AI, within its monthly AI allowance or budget (see AI settings). Voice and pictures are free during the beta.</p>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <button type="button" className={btn} onClick={save}>Save settings</button>
    </div>
  );
}
