'use client';

// Script review (design §4.2–4.4): scenes on the left, the scene being edited in the middle,
// the read-through and "Needs attention" on the right. Nothing is voiced until the script is
// approved; every save is a new version, and the checks run again on it.
import { useMemo, useState } from 'react';
import { VOICES, PRESENTER_MAX, sceneRefs, type Line } from '@/lib/video/manifest';
import Recordings from './Recordings';
import FocusPanel, { type ClaimActivity } from './FocusPanel';
import {
  send, btn, btnGhost, card, inputCls, sceneLabel, sceneSeconds, mmss, words, WPS, plural, KIND_LABEL, Notice, CostLine,
  type Manifest, type Scene, type Snapshot, type Item, type Cost,
} from './shared';

type Swaps = { for: { ref: string; title: string }[]; against: { ref: string; title: string }[] };
type Approval = { stage: string; by: string | null; by_id: string; revoked_at: string | null; content_hash: string };

const AI_SCENES = ['context', 'argument', 'clash'];
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const sceneRefsOf = (s: Scene): string[] => sceneRefs(s.onScreen);

export default function ScriptEditor({ base, version, latest, manifest, hash, snapshot, items, approvals, approversNeeded, me, swaps, cost, readOnly, onSaved, onViewVersion, activity, suggested }: {
  base: string; version: number; latest: number; manifest: Manifest; hash: string; snapshot: Snapshot; items: Item[]; approvals: Approval[];
  approversNeeded: number; me: string; swaps: Swaps; cost: Cost; readOnly?: boolean; activity: ClaimActivity[]; suggested: number;
  onSaved: () => void; onViewVersion: (n: number | null) => void;
}) {
  const [draft, setDraft] = useState<Manifest>(() => clone(manifest));
  const [sel, setSel] = useState<string>(manifest.scenes.find(s => !s.hidden)?.id ?? manifest.scenes[0].id);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState<{ id: string; reason: string } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [takesWhy, setTakesWhy] = useState<string | null>(null);
  const recorded = manifest.settings.narration === 'recorded';
  // A new version remounts the editor (ProjectView keys it by version and hash), so the draft starts afresh

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(manifest), [draft, manifest]);
  const get = (ref: string) => ref === 'R' ? { ref: 'R', type: 'resolution', title: snapshot.resolution.title } as const : snapshot.statements.find(s => s.ref === ref);
  const scene = draft.scenes.find(s => s.id === sel) ?? draft.scenes[0];
  const total = draft.scenes.reduce((n, s) => n + sceneSeconds(s), 0);
  // Each shown scene with its rough start time
  const readThrough = draft.scenes.filter(s => !s.hidden).reduce<{ s: Scene; at: number }[]>((out, s) => {
    const prev = out[out.length - 1];
    return [...out, { s, at: prev ? prev.at + sceneSeconds(prev.s) : 0 }];
  }, []);
  const isOld = version !== latest;
  const locked = readOnly || isOld;

  const blocking = items.filter(i => i.severity === 'blocking' && i.origin !== 'render');
  const open = items.filter(i => i.severity === 'advisory' && !i.accepted_at && i.origin !== 'render');
  const mine = approvals.find(a => a.stage === 'script' && !a.revoked_at && a.by_id === me && a.content_hash === hash);
  const scriptApprovals = approvals.filter(a => a.stage === 'script' && !a.revoked_at && a.content_hash === hash);
  const approveWhy = dirty ? 'Save or discard your changes first' : blocking.length ? `Fix ${plural(blocking.length, 'blocking item')} first`
    : open.length ? `Accept or fix ${plural(open.length, 'advisory item')} first` : recorded && takesWhy ? takesWhy
    : mine ? 'You’ve approved it; waiting for another Society Admin' : null;

  const edit = (f: (m: Manifest) => void) => setDraft(d => { const n = clone(d); f(n); return n; });
  const editScene = (f: (s: Scene) => void) => edit(m => { const s = m.scenes.find(x => x.id === scene.id)!; f(s); });
  const move = (id: string, by: number) => edit(m => { const i = m.scenes.findIndex(s => s.id === id), j = i + by; if (j < 0 || j >= m.scenes.length) return; [m.scenes[i], m.scenes[j]] = [m.scenes[j], m.scenes[i]]; });

  async function act(label: string, url: string, body: unknown, method = 'POST') {
    setBusy(label); setError(null);
    const r = await send(url, method, body);
    setBusy(null);
    if (!r.ok) { setError(String(r.data.error ?? 'That didn’t work')); return false; }
    onSaved();
    return true;
  }
  const save = () => act('save', `${base}/script`, { base: version, manifest: draft });
  const rewrite = (id: string) => act('rewrite', `${base}/script`, { base: version, rewrite: id });
  const refocus = (refs: string[]) => act('focus', `${base}/script`, { base: version, focus: refs });
  const focus = manifest.scenes.filter(s => s.onScreen.template === 'argument').map(s => s.onScreen.template === 'argument' ? s.onScreen.claim : '');
  const restore = () => act('restore', `${base}/script`, { base: latest, restore: version }).then(ok => ok && onViewVersion(null));
  const approve = () => act('approve', base, { action: 'approve_script', version, hash }, 'PATCH');
  const review = () => act('review', `${base}/review`, { version });
  const accept = () => accepting && act('accept', base, { action: 'accept', item: accepting.id, reason: accepting.reason }, 'PATCH').then(ok => ok && setAccepting(null));

  const itemsFor = (sceneId: string) => items.filter(i => i.scene === sceneId && !(i.severity === 'advisory' && i.accepted_at));

  return (
    <div className="space-y-3">
      {/* Bar: version, save, approve */}
      <div className={`${card} flex flex-wrap items-center gap-2 p-3`}>
        <label className="text-xs text-slate-400">Version
          <select className="ml-1.5 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-100" value={version}
            onChange={e => onViewVersion(Number(e.target.value) === latest ? null : Number(e.target.value))} disabled={dirty}>
            {Array.from({ length: latest }, (_, i) => latest - i).map(n => <option key={n} value={n}>{n}{n === latest ? ' (latest)' : ''}</option>)}
          </select>
        </label>
        <span className="text-xs text-slate-400">About {mmss(total)} · aiming for {mmss(draft.settings.targetSeconds)}</span>
        {!locked && <button type="button" className="text-xs text-blue-300 hover:underline" onClick={() => setShowSettings(v => !v)}>Voice and narration</button>}
        {recorded && <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[11px] font-semibold text-blue-200">Your own recording</span>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {isOld && !readOnly && <button type="button" className={btnGhost} disabled={!!busy} onClick={restore}>Make this the latest version</button>}
          {dirty && <button type="button" className={btnGhost} disabled={!!busy} onClick={() => setDraft(clone(manifest))}>Discard changes</button>}
          {dirty && <button type="button" className={btn} disabled={!!busy} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save as a new version'}</button>}
          {!locked && !dirty && (
            <button type="button" className={btn} disabled={!!busy || !!approveWhy} title={approveWhy ?? undefined} onClick={approve}>
              {busy === 'approve' ? 'Approving…' : approversNeeded > 1 ? `Approve script (${scriptApprovals.length} of ${approversNeeded})` : 'Approve script and make the video'}
            </button>
          )}
        </div>
        {!locked && !dirty && approveWhy && <p className="w-full text-right text-xs text-slate-500">{approveWhy}</p>}
      </div>

      {error && <Notice tone="bad">{error}</Notice>}
      {isOld && <Notice>You’re looking at version {version}. It can’t be changed; make it the latest version to edit it.</Notice>}
      {readOnly && !isOld && <Notice>The script can’t be edited at this step.</Notice>}

      {showSettings && !locked && (
        <div className={`${card} grid gap-4 p-4 sm:grid-cols-2`}>
          <fieldset className="space-y-2 sm:col-span-2">
            <legend className="text-sm text-slate-300">Who narrates it</legend>
            <label className="flex items-start gap-2 text-sm text-slate-300"><input type="radio" className="mt-1" checked={(draft.settings.narration ?? 'voice') === 'voice'}
              onChange={() => edit(m => { m.settings.narration = undefined; })} />
              <span>The generated voice<span className="block text-xs text-slate-500">Made on new.vote’s own server from the script, and labelled as an AI voice.</span></span></label>
            <label className="flex items-start gap-2 text-sm text-slate-300"><input type="radio" className="mt-1" checked={draft.settings.narration === 'recorded'}
              onChange={() => edit(m => { m.settings.narration = 'recorded'; })} />
              <span>My own recording<span className="block text-xs text-slate-500">Record each scene yourself, on camera or voice only, here or by uploading files. On camera you open the video full screen, then appear in a circle in the corner.</span></span></label>
            {draft.settings.narration === 'recorded' && (
              <label className="block max-w-sm text-sm text-slate-300">Presenter’s name (optional)
                <input className={`${inputCls} mt-1`} maxLength={PRESENTER_MAX} value={draft.settings.presenter ?? ''} placeholder="Shown with you in the introduction"
                  onChange={e => edit(m => { m.settings.presenter = e.target.value; })} />
                <span className="text-xs text-slate-500">Without one, the video says it’s narrated by a member of the Society.</span>
              </label>
            )}
          </fieldset>
          <div className="space-y-3">
            {draft.settings.narration === 'recorded' && <p className="text-xs text-slate-500">The voice below is used only if you go back to the generated voice.</p>}
            <label className="block text-sm text-slate-300">Voice
              <select className={`${inputCls} mt-1`} value={draft.settings.voice} onChange={e => edit(m => { m.settings.voice = e.target.value; })}>
                {VOICES.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
            </label>
            <label className="block text-sm text-slate-300">Pace: {Math.round(draft.settings.speed * 100)}%
              <input type="range" min={0.9} max={1.1} step={0.05} value={draft.settings.speed} className="mt-1 w-full"
                onChange={e => edit(m => { m.settings.speed = Number(e.target.value); })} />
              <span className="text-xs text-slate-500">Speech is never sped up to make things fit; change the pace only if the voice sounds rushed or slow.</span>
            </label>
          </div>
          <div>
            <p className="text-sm text-slate-300">Pronunciation</p>
            <p className="text-xs text-slate-500">How the voice should say a word. Captions keep the written word.</p>
            <div className="mt-2 space-y-1.5">
              {(draft.settings.pronounce ?? []).map((f, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <input className={inputCls} value={f.word} placeholder="Word" aria-label="Word" onChange={e => edit(m => { m.settings.pronounce![i].word = e.target.value; })} />
                  <span className="text-slate-500">→</span>
                  <input className={inputCls} value={f.say} placeholder="Say it as" aria-label="Say it as" onChange={e => edit(m => { m.settings.pronounce![i].say = e.target.value; })} />
                  <button type="button" className="px-1 text-slate-500 hover:text-rose-300" aria-label="Remove" onClick={() => edit(m => { m.settings.pronounce!.splice(i, 1); })}>×</button>
                </div>
              ))}
              <button type="button" className="text-xs text-blue-300 hover:underline" onClick={() => edit(m => { m.settings.pronounce = [...(m.settings.pronounce ?? []), { word: '', say: '' }]; })}>+ Add a word</button>
            </div>
          </div>
        </div>
      )}

      {activity.length > 0 && <FocusPanel key={hash} activity={activity} current={focus} suggested={suggested} locked={locked} busy={busy === 'focus'} dirty={dirty} cost={cost} onSave={refocus} />}

      {recorded && <Recordings base={base} manifest={manifest} hash={hash} locked={locked} onStatus={setTakesWhy} />}

      <div className="grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)_340px]">
        {/* Scenes */}
        <nav className={`${card} h-fit p-2`} aria-label="Scenes">
          <ol className="space-y-0.5">
            {draft.scenes.map((s, i) => {
              const its = itemsFor(s.id);
              return (
                <li key={s.id} className={`group flex items-center gap-1 rounded-lg ${s.id === scene.id ? 'bg-slate-800' : 'hover:bg-slate-800/50'}`}>
                  <button type="button" onClick={() => setSel(s.id)} className={`min-w-0 flex-1 px-2 py-1.5 text-left text-sm ${s.hidden ? 'text-slate-500 line-through' : 'text-slate-200'}`}>
                    <span className="mr-1 text-xs text-slate-500">{i + 1}</span>{sceneLabel(s)}
                    <span className="ml-1 text-[10px] text-slate-500">{s.hidden ? 'hidden' : mmss(sceneSeconds(s))}</span>
                    {its.some(x => x.severity === 'blocking') ? <span className="ml-1 rounded bg-rose-500/20 px-1 text-[10px] text-rose-200">{its.length}</span>
                      : its.length ? <span className="ml-1 rounded bg-amber-500/20 px-1 text-[10px] text-amber-200">{its.length}</span> : null}
                  </button>
                  {!locked && (
                    <span className="flex flex-shrink-0 opacity-60 group-hover:opacity-100">
                      <button type="button" className="px-1 text-xs text-slate-400 hover:text-slate-100" aria-label={`Move ${sceneLabel(s)} up`} onClick={() => move(s.id, -1)}>↑</button>
                      <button type="button" className="px-1 text-xs text-slate-400 hover:text-slate-100" aria-label={`Move ${sceneLabel(s)} down`} onClick={() => move(s.id, 1)}>↓</button>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>

        {/* The scene */}
        <section className={`${card} space-y-4 p-4`} aria-label={`Scene: ${sceneLabel(scene)}`}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-100">{sceneLabel(scene)}</h3>
            <span className="text-xs text-slate-500">{scene.hidden ? 'Hidden: not in the video' : `About ${mmss(sceneSeconds(scene))}`}</span>
            {!locked && (
              <div className="ml-auto flex gap-2">
                {AI_SCENES.includes(scene.onScreen.template) && !scene.hidden && (
                  <button type="button" className={btnGhost} disabled={!!busy || dirty} title={dirty ? 'Save or discard your changes first' : undefined} onClick={() => rewrite(scene.id)}>
                    {busy === 'rewrite' ? 'Rewriting…' : 'Rewrite with AI'}
                  </button>
                )}
                <button type="button" className={btnGhost} onClick={() => editScene(s => { s.hidden = !s.hidden; })}>{scene.hidden ? 'Restore scene' : 'Hide scene'}</button>
              </div>
            )}
          </div>
          {AI_SCENES.includes(scene.onScreen.template) && !locked && !scene.hidden && <CostLine cost={cost} what="scene" />}

          <OnScreen scene={scene} snapshot={snapshot} swaps={swaps} locked={locked} get={get} editScene={editScene} />

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Narration</h4>
            <p className="text-xs text-slate-500">{recorded ? 'You read the scene’s lines in one take; they’re also the captions.' : 'Each line is voiced on its own.'} Tick the statements a line draws on: every factual line must cite one.</p>
            <ol className="mt-2 space-y-3">
              {scene.lines.map((l, i) => {
                const its = items.filter(x => x.scene === scene.id && x.line === l.id && !(x.severity === 'advisory' && x.accepted_at));
                return (
                  <li key={i} className="rounded-xl border border-slate-800 bg-slate-950/40 p-2.5">
                    <textarea className={`${inputCls} resize-y`} rows={Math.max(2, Math.ceil(l.text.length / 80))} value={l.text} disabled={locked}
                      aria-label={`Line ${i + 1}`} onChange={e => editScene(s => { s.lines[i].text = e.target.value; })} />
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">{words(l.text)} words · {(words(l.text) / WPS).toFixed(1)} s</span>
                      {sceneRefsOf(scene).map(r => {
                        const on = l.sources.includes(r), st = get(r);
                        return (
                          <button key={r} type="button" disabled={locked} title={st?.title}
                            onClick={() => editScene(s => { const src = s.lines[i].sources; s.lines[i].sources = on ? src.filter(x => x !== r) : [...src, r]; })}
                            className={`rounded-full border px-1.5 py-px text-[10px] font-semibold ${on ? 'border-blue-400/60 bg-blue-500/15 text-blue-200' : 'border-slate-700 text-slate-500'}`}>
                            {on ? '✓ ' : ''}{r}
                          </button>
                        );
                      })}
                      {!locked && <button type="button" className="ml-auto text-xs text-slate-500 hover:text-rose-300" onClick={() => editScene(s => { s.lines.splice(i, 1); })}>Remove line</button>}
                    </div>
                    {its.map(x => <p key={x.id} className={`mt-1.5 text-xs ${x.severity === 'blocking' ? 'text-rose-200' : 'text-amber-200'}`}>{x.severity === 'blocking' ? '⛔' : '⚠'} {x.reason}{x.fix ? ` ${x.fix}` : ''}</p>)}
                  </li>
                );
              })}
            </ol>
            {!locked && <button type="button" className="mt-2 text-sm text-blue-300 hover:underline"
              onClick={() => editScene(s => { s.lines.push({ id: `${s.id}_${s.lines.length + 1}`, text: '', sources: [] } as Line); })}>+ Add a line</button>}
          </div>
        </section>

        {/* Read-through and Needs attention */}
        <aside className="space-y-3">
          <section className={`${card} p-3`} aria-label="Needs attention">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-100">Needs attention</h3>
              <span className="text-xs text-slate-500">{blocking.length} blocking · {open.length} advisory</span>
            </div>
            {!blocking.length && !open.length && <p className="mt-2 text-xs text-emerald-300">Nothing to fix. Read it through, then approve.</p>}
            <ul className="mt-2 space-y-2">
              {[...blocking, ...open].map(x => {
                const st = x.source ? get(x.source) : null;
                return (
                  <li key={x.id} className={`rounded-lg border p-2 text-xs ${x.severity === 'blocking' ? 'border-rose-500/30 bg-rose-500/5' : 'border-amber-500/30 bg-amber-500/5'}`}>
                    <button type="button" className="text-left" onClick={() => x.scene && setSel(x.scene)}>
                      <span className={`font-semibold ${x.severity === 'blocking' ? 'text-rose-200' : 'text-amber-200'}`}>{x.severity === 'blocking' ? 'Blocking' : 'Advisory'}</span>
                      {x.origin === 'ai' && <span className="ml-1 text-slate-500">(AI suggestion)</span>}
                      {x.scene && <span className="ml-1 text-slate-400">· {sceneLabel(draft.scenes.find(s => s.id === x.scene) ?? { id: x.scene, onScreen: { template: 'opening' }, lines: [] })}</span>}
                      <span className="mt-0.5 block text-slate-200">{x.reason}</span>
                    </button>
                    {st && <span className="mt-0.5 block text-slate-500">{x.source}: {st.title}</span>}
                    {x.fix && <span className="mt-0.5 block text-slate-400">Suggested: {x.fix}</span>}
                    {x.severity === 'advisory' && !locked && !dirty && (accepting?.id === x.id ? (
                      <div className="mt-1.5 flex gap-1.5">
                        <input className={`${inputCls} py-1 text-xs`} autoFocus placeholder="Why it’s acceptable" value={accepting.reason} onChange={e => setAccepting({ id: x.id, reason: e.target.value })} />
                        <button type="button" className={`${btn} py-1 text-xs`} disabled={!!busy || accepting.reason.trim().length < 3} onClick={accept}>Accept</button>
                      </div>
                    ) : <button type="button" className="mt-1 text-blue-300 hover:underline" onClick={() => setAccepting({ id: x.id, reason: '' })}>Accept with a reason…</button>)}
                  </li>
                );
              })}
            </ul>
            {items.filter(i => i.accepted_at).length > 0 && (
              <details className="mt-2 text-xs text-slate-400">
                <summary className="cursor-pointer">{plural(items.filter(i => i.accepted_at).length, 'accepted item')}</summary>
                <ul className="mt-1 space-y-1">{items.filter(i => i.accepted_at).map(i => <li key={i.id}>{i.reason} <span className="text-slate-500">Accepted by {i.accepted_by ?? 'someone'}: “{i.accepted_reason}”</span></li>)}</ul>
              </details>
            )}
            {!locked && (
              <div className="mt-3 border-t border-slate-800 pt-2">
                <button type="button" className="text-xs text-blue-300 hover:underline disabled:opacity-50" disabled={!!busy || dirty} onClick={review}>
                  {busy === 'review' ? 'The AI is reading it…' : 'Ask the AI to check the meaning against the debate'}
                </button>
                <CostLine cost={cost} what="review" />
              </div>
            )}
          </section>

          <section className={`${card} p-3`} aria-label="Read-through">
            <h3 className="text-sm font-semibold text-slate-100">Read-through</h3>
            <p className="text-xs text-slate-500">The whole narration in order, with rough times. Hidden scenes are left out.</p>
            <div className="mt-2 max-h-[60vh] space-y-2 overflow-y-auto pr-1 text-sm leading-relaxed text-slate-300">
              {readThrough.map(({ s, at }) => (
                <div key={s.id}>
                  <button type="button" className="text-[11px] font-semibold text-slate-500 hover:text-slate-300" onClick={() => setSel(s.id)}>{mmss(at)} · {sceneLabel(s)}</button>
                  {s.lines.map((l, i) => <p key={i} className={s.id === scene.id ? 'text-slate-100' : ''}>{l.text}</p>)}
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

// What the scene shows: always the debate's own words, from the snapshot
function OnScreen({ scene, snapshot, swaps, locked, get, editScene }: {
  scene: Scene; snapshot: Snapshot; swaps: Swaps; locked: boolean;
  get: (r: string) => { ref: string; type: string; title: string } | undefined; editScene: (f: (s: Scene) => void) => void;
}) {
  const o = scene.onScreen;
  const box = 'rounded-xl border border-slate-800 bg-slate-950/40 p-3 text-sm';
  const stmt = (r: string) => { const s = get(r); return <p key={r} className="text-slate-200"><span className="mr-1.5 text-[11px] font-semibold text-slate-500">{s ? KIND_LABEL[s.type] ?? s.type : ''} {r}</span>{s?.title ?? 'Not in the snapshot'}</p>; };
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">On screen</h4>
      <div className={`mt-1 ${box} space-y-1.5`}>
        {o.template === 'intro' && (
          <>
            <p className="text-slate-400">The new.vote logo, contact details, and “In this video”:</p>
            {o.points.map((p, i) => (
              <div key={i} className="flex gap-1.5">
                <input className={`${inputCls} py-1`} value={p} maxLength={90} disabled={locked} aria-label={`Point ${i + 1}`}
                  onChange={e => editScene(s => { if (s.onScreen.template === 'intro') s.onScreen.points[i] = e.target.value; })} />
                {!locked && <button type="button" className="px-1 text-slate-500 hover:text-rose-300" aria-label="Remove point" onClick={() => editScene(s => { if (s.onScreen.template === 'intro') s.onScreen.points.splice(i, 1); })}>×</button>}
              </div>
            ))}
            {!locked && o.points.length < 4 && <button type="button" className="text-xs text-blue-300 hover:underline" onClick={() => editScene(s => { if (s.onScreen.template === 'intro') s.onScreen.points.push(''); })}>+ Add a point</button>}
          </>
        )}
        {o.template === 'opening' && <><p className="text-slate-400">The Society’s name and the question:</p><p className="text-slate-200">{snapshot.resolution.title}</p></>}
        {o.template === 'overview' && (
          <>
            <p className="text-slate-400">Every argument at a glance, two columns, with the ones in focus highlighted (change them under Arguments in focus):</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div><p className="text-[11px] font-semibold uppercase text-blue-300">For</p>{o.for.map(stmt)}</div>
              <div><p className="text-[11px] font-semibold uppercase text-rose-300">Against</p>{o.against.map(stmt)}</div>
            </div>
          </>
        )}
        {o.template === 'context' && (o.framework ? stmt(o.framework) : <><p className="text-slate-400">The argument map, with the debate’s description:</p><p className="text-slate-300">{snapshot.resolution.description || '(none)'}</p></>)}
        {o.template === 'argument' && (
          <>
            {stmt(o.claim)}
            {o.parts.map(r => <div key={r} className="ml-4">{stmt(r)}</div>)}
            {!o.parts.length && <p className="ml-4 text-xs text-slate-500">No warrant, evidence or impact to show.</p>}
            {!locked && (
              <label className="mt-2 block text-xs text-slate-400">Feature a different claim
                <select className="ml-1.5 max-w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-100" value={o.claim}
                  onChange={e => editScene(s => { if (s.onScreen.template === 'argument') { s.onScreen.claim = e.target.value; s.onScreen.parts = []; } })}>
                  {swaps[o.side].map(c => <option key={c.ref} value={c.ref}>{c.ref}: {c.title.slice(0, 70)}</option>)}
                </select>
                <span className="mt-0.5 block text-slate-500">Its warrant, evidence and impact are chosen again, and the narration starts from the debate’s own words: rewrite it with AI after saving if you like.</span>
              </label>
            )}
          </>
        )}
        {o.template === 'clash' && o.pairs.map((p, i) => (
          <div key={i} className="flex gap-2 border-b border-slate-800 pb-1.5 last:border-0">
            <div className="min-w-0 flex-1">{stmt(p.claim)}<div className="ml-4">{stmt(p.answer)}</div></div>
            {!locked && o.pairs.length > 1 && <button type="button" className="self-start text-xs text-slate-500 hover:text-rose-300" onClick={() => editScene(s => { if (s.onScreen.template === 'clash') { s.onScreen.pairs.splice(i, 1); } })}>Drop</button>}
          </div>
        ))}
        {o.template === 'voting' && <p className="text-slate-300">Vote bars: {snapshot.votes.resolution.agree} agree and {snapshot.votes.resolution.disagree} disagree on the resolution; {snapshot.votes.rolledUp.agree} for and {snapshot.votes.rolledUp.disagree} against across the arguments; {snapshot.votes.debateVoters} members in all.</p>}
        {o.template === 'standing' && <p className="text-slate-300">Three bars (votes, argument completeness, overall), worked out by new.vote from the snapshot, with how it’s calculated.</p>}
        {o.template === 'outro' && <p className="text-slate-300">{o.link === 'debate' ? '“Join the debate”, with its address and a QR code' : '“Find out more” and new.vote'}, the contact details and who narrates it.</p>}
      </div>
    </div>
  );
}
