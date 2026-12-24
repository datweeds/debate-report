'use client';

// Recorded narration: one take per scene, uploaded or recorded here with the scene's words shown
// as a teleprompter. The take's sound replaces the generated voice; on camera, the presenter
// fills the screen for the introduction and sits in a corner circle after that.
import { useCallback, useEffect, useRef, useState } from 'react';
import { btn, btnGhost, card, mmss, words, WPS, sceneLabel, Notice, Modal, type Manifest, type Scene } from './shared';

type TakeRow = { scene: string; current: boolean; seconds: number; bytes: number; hasVideo: boolean; width: number | null; height: number | null; by: string | null; at: string; checksum: string };
type TakesData = { takes: TakeRow[]; status: { missing: string[]; stale: string[]; needed: number }; limits: { bytes: number; seconds: number } };

const narrated = (m: Manifest) => m.scenes.filter(s => !s.hidden && s.lines.length);
const estimate = (s: Scene) => s.lines.reduce((n, l) => n + words(l.text), 0) / WPS;

/** Upload a take with progress (fetch can't report upload progress). */
function upload(url: string, body: Blob, onProgress: (pct: number) => void) {
  return new Promise<{ ok: boolean; error?: string }>(resolve => {
    const x = new XMLHttpRequest();
    x.open('POST', url);
    x.setRequestHeader('Content-Type', body.type || 'application/octet-stream');
    x.upload.onprogress = e => { if (e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100)); };
    x.onload = () => {
      let j: { error?: string } = {};
      try { j = JSON.parse(x.responseText); } catch { /* not JSON */ }
      resolve(x.status < 300 ? { ok: true } : { ok: false, error: j.error ?? (x.status === 413 ? 'That file is too big (100 MB at most).' : 'The upload didn’t work') });
    };
    x.onerror = () => resolve({ ok: false, error: 'The upload stopped. Check your connection and try again.' });
    x.send(body);
  });
}

export default function Recordings({ base, manifest, hash, locked, onStatus }: {
  base: string; manifest: Manifest; hash: string; locked: boolean; onStatus: (why: string | null) => void;
}) {
  const [data, setData] = useState<TakesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ scene: string; pct: number } | null>(null);
  const [recording, setRecording] = useState<Scene | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);
  const scenes = narrated(manifest);

  useEffect(() => {
    let live = true;
    void fetch(`${base}/takes`).then(async r => {
      const j = await r.json().catch(() => ({}));
      if (!live) return;
      if (!r.ok) { setError(j.error ?? 'The recordings couldn’t be loaded'); onStatus('The recordings couldn’t be loaded'); return; }
      setData(j);
      const { missing, stale, needed } = (j as TakesData).status;
      onStatus(missing.length ? `Record every scene first (${needed - missing.length} of ${needed} recorded)`
        : stale.length ? `${stale.length === 1 ? 'A recording was' : `${stale.length} recordings were`} made before the words changed: record again or keep` : null);
    });
    return () => { live = false; };
  }, [base, hash, tick, onStatus]);

  async function send(scene: string, blob: Blob) {
    setError(null); setBusy({ scene, pct: 0 });
    const r = await upload(`${base}/takes?scene=${encodeURIComponent(scene)}`, blob, pct => setBusy({ scene, pct }));
    setBusy(null);
    if (!r.ok) { setError(r.error ?? 'The upload didn’t work'); return false; }
    reload();
    return true;
  }
  async function call(method: 'PATCH' | 'DELETE', scene: string) {
    setError(null);
    const r = method === 'DELETE' ? await fetch(`${base}/takes?scene=${encodeURIComponent(scene)}`, { method })
      : await fetch(`${base}/takes`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scene, action: 'keep' }) });
    if (!r.ok) { setError((await r.json().catch(() => ({}))).error ?? 'That didn’t work'); return; }
    reload();
  }

  const ready = data ? data.status.needed - data.status.missing.length - data.status.stale.length : 0;
  const total = data?.takes.filter(t => scenes.some(s => s.id === t.scene)).reduce((n, t) => n + t.seconds, 0) ?? 0;

  return (
    <section className={`${card} space-y-3 p-4`} aria-label="Your recordings">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-slate-100">Your recordings</h3>
        {data && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${ready === data.status.needed ? 'bg-emerald-500/15 text-emerald-200' : 'bg-amber-500/15 text-amber-200'}`}>
          {ready} of {data.status.needed} scenes ready</span>}
        {total > 0 && <span className="text-xs text-slate-500">{mmss(total)} recorded (silence at each end is trimmed)</span>}
      </div>
      <p className="text-xs text-slate-400">
        One take per scene, in your own voice, read from the script. On camera, you fill the screen for the introduction, then move to a circle in the corner while the debate is shown.
        A sound file works too: then only your voice is used. Captions show the script, so keep to the words.
      </p>
      <details className="rounded-lg border border-slate-800 p-2.5 text-xs text-slate-400">
        <summary className="cursor-pointer text-slate-300">Recording tips</summary>
        <ul className="mt-1.5 list-disc space-y-1 pl-4">
          <li>Record all the scenes in one sitting: same place, light and clothes. Face a window or a lamp; avoid a bright window behind you.</li>
          <li>Camera at eye level, landscape, with your head and shoulders in the middle. Keep the microphone close (a phone or clip-on microphone is better than a laptop’s).</li>
          <li>Leave a second of quiet before you start and after you finish: it’s trimmed off. If you stumble, pause and say the sentence again, or record the take again.</li>
          <li>Files: MP4, MOV, WebM, M4A, MP3 or WAV, up to {data ? data.limits.bytes >> 20 : 99} MB and {data ? data.limits.seconds / 60 : 3} minutes a scene. 1080p or 720p at 30 frames a second is plenty.</li>
        </ul>
      </details>
      {error && <Notice tone="bad">{error}</Notice>}

      <ol className="space-y-2">
        {scenes.map((s, i) => {
          const t = data?.takes.find(x => x.scene === s.id);
          const up = busy?.scene === s.id;
          return (
            <li key={s.id} className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500">{i + 1}</span>
                <span className="text-sm font-semibold text-slate-100">{sceneLabel(s)}</span>
                <span className="text-[11px] text-slate-500">about {mmss(estimate(s))} to read</span>
                {!t ? <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">Not recorded</span>
                  : t.current ? <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">✓ {mmss(t.seconds)} · {t.hasVideo ? 'video' : 'voice only'}</span>
                  : <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">Recorded before the words changed</span>}
                {!locked && (
                  <span className="ml-auto flex flex-wrap gap-1.5">
                    <button type="button" className={btn} disabled={!!busy} onClick={() => setRecording(s)}>{t ? 'Record again' : 'Record'}</button>
                    <label className={`${btnGhost} cursor-pointer ${busy ? 'pointer-events-none opacity-50' : ''}`}>
                      Upload…
                      <input type="file" className="sr-only" accept="video/*,audio/*,.mkv,.webm,.m4a,.mov" disabled={!!busy}
                        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void send(s.id, f); }} />
                    </label>
                  </span>
                )}
              </div>
              <div className="mt-1.5 space-y-1 text-sm leading-relaxed text-slate-300">{s.lines.map((l, k) => <p key={k}>{l.text}</p>)}</div>
              {up && <div className="mt-2"><div className="h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-blue-500 transition-all" style={{ width: `${Math.max(3, busy!.pct)}%` }} /></div>
                <p className="mt-1 text-xs text-slate-400">{busy!.pct < 100 ? `Uploading · ${busy!.pct}%` : 'Checking the recording…'}</p></div>}
              {t && (
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                  <button type="button" className="text-blue-300 hover:underline" onClick={() => setPlaying(p => p === s.id ? null : s.id)}>{playing === s.id ? 'Hide' : 'Play it back'}</button>
                  {!t.current && !locked && <button type="button" className="text-amber-200 hover:underline" onClick={() => call('PATCH', s.id)}>It still fits: keep it</button>}
                  {!locked && <button type="button" className="text-slate-500 hover:text-rose-300" onClick={() => confirm('Remove this recording?') && call('DELETE', s.id)}>Remove</button>}
                  <span className="text-slate-500">{t.by ? `by ${t.by} · ` : ''}{(t.bytes / 1048576).toFixed(1)} MB{t.width ? ` · ${t.width}×${t.height}` : ''}</span>
                </div>
              )}
              {t && playing === s.id && (t.hasVideo
                ? <video key={t.checksum} controls autoPlay src={`${base}/takes?scene=${encodeURIComponent(s.id)}`} className="mt-2 max-h-72 w-full max-w-lg rounded-lg bg-black" />
                : <audio key={t.checksum} controls autoPlay src={`${base}/takes?scene=${encodeURIComponent(s.id)}`} className="mt-2 w-full max-w-lg" />)}
            </li>
          );
        })}
      </ol>
      {recording && <Recorder scene={recording} onClose={() => setRecording(null)} onUse={async blob => { const ok = await send(recording.id, blob); if (ok) setRecording(null); return ok; }} uploading={busy} />}
    </section>
  );
}

// ── Recording in the browser ─────────────────────────────────────────────────

const MIME = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
const AUDIO_MIME = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
const pick = (list: string[]) => typeof MediaRecorder !== 'undefined' ? list.find(t => MediaRecorder.isTypeSupported(t)) ?? '' : '';

function Recorder({ scene, onClose, onUse, uploading }: { scene: Scene; onClose: () => void; onUse: (b: Blob) => Promise<boolean>; uploading: { scene: string; pct: number } | null }) {
  const [camera, setCamera] = useState(true);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<'ready' | 'count' | 'rec' | 'review'>('ready');
  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [take, setTake] = useState<{ blob: Blob; url: string } | null>(null);
  const live = useRef<HTMLVideoElement | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Camera (or microphone) on while the recorder is open
  useEffect(() => {
    let mine: MediaStream | null = null, gone = false;
    if (!navigator.mediaDevices?.getUserMedia) { void Promise.resolve().then(() => setError('This browser can’t record here. Upload a file instead.')); return; }
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: camera ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' } : false,
    }).then(s => { if (gone) { s.getTracks().forEach(t => t.stop()); return; } mine = s; setStream(s); setError(null); })
      .catch(e => setError(e?.name === 'NotAllowedError' ? 'Allow the camera and microphone for this site (in the address bar), then try again.' : `The ${camera ? 'camera' : 'microphone'} couldn’t be started (${e?.message ?? e}).`));
    return () => { gone = true; mine?.getTracks().forEach(t => t.stop()); };
  }, [camera]);
  useEffect(() => { if (live.current) live.current.srcObject = stream; }, [stream, phase]);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); if (take) URL.revokeObjectURL(take.url); }, [take]);

  function start() {
    if (!stream) return;
    setPhase('count'); setCount(3);
    let n = 3;
    timer.current = setInterval(() => {
      n -= 1; setCount(n);
      if (n > 0) return;
      clearInterval(timer.current!);
      const type = pick(camera ? MIME : AUDIO_MIME);
      const r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 128_000 });
      const chunks: Blob[] = [];
      r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      r.onstop = () => { const blob = new Blob(chunks, { type: r.mimeType || type || 'video/webm' }); setTake({ blob, url: URL.createObjectURL(blob) }); setPhase('review'); };
      rec.current = r; r.start(1000);
      const t0 = Date.now(); setElapsed(0); setPhase('rec');
      timer.current = setInterval(() => {
        const s = (Date.now() - t0) / 1000; setElapsed(s);
        if (s >= 175) stop();   // stay under the 3-minute limit
      }, 250);
    }, 1000);
  }
  function stop() { if (timer.current) clearInterval(timer.current); if (rec.current?.state === 'recording') rec.current.stop(); }
  function again() { if (take) URL.revokeObjectURL(take.url); setTake(null); setPhase('ready'); }

  const up = uploading?.scene === scene.id;
  return (
    <Modal label={`Record: ${sceneLabel(scene)}`} onClose={() => { stop(); onClose(); }} keepOpen wide>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <h3 className="text-base font-semibold text-slate-100">Record: {sceneLabel(scene)}</h3>
          <button type="button" className="ml-auto text-sm text-slate-400 hover:text-slate-100" onClick={() => { stop(); onClose(); }}>Close</button>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-300">
          <label className="flex items-center gap-1.5"><input type="radio" checked={camera} disabled={phase !== 'ready'} onChange={() => { setStream(null); setCamera(true); }} /> Camera and microphone</label>
          <label className="flex items-center gap-1.5"><input type="radio" checked={!camera} disabled={phase !== 'ready'} onChange={() => { setStream(null); setCamera(false); }} /> Microphone only</label>
          <span className="ml-auto text-xs text-slate-500">About {mmss(estimate(scene))} to read</span>
        </div>
        {error && <Notice tone="bad">{error}</Notice>}
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
            {phase === 'review' && take ? (camera ? <video src={take.url} controls autoPlay className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center p-4"><audio src={take.url} controls autoPlay className="w-full" /></div>)
              : camera ? <video ref={live} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
              : <div className="flex h-full items-center justify-center text-sm text-slate-400">{stream ? 'Microphone on' : 'Starting the microphone…'}</div>}
            {phase === 'count' && <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-7xl font-bold text-white">{count}</div>}
            {phase === 'rec' && <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-white"><span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" /> {mmss(elapsed)}</div>}
            {camera && phase !== 'review' && <div className="pointer-events-none absolute inset-y-[8%] left-1/2 aspect-square -translate-x-1/2 rounded-full border-2 border-dashed border-white/30" title="Keep your head in the circle" />}
          </div>
          <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-4 text-xl leading-relaxed text-slate-100" aria-label="Script">
            {scene.lines.map((l, i) => <p key={i} className="mb-3">{l.text}</p>)}
          </div>
        </div>
        {camera && phase === 'ready' && <p className="text-xs text-slate-500">Keep your head inside the dotted circle: that’s what shows in the corner of the video. The preview is mirrored; the recording isn’t.</p>}
        <div className="flex flex-wrap items-center gap-2">
          {phase === 'ready' && <button type="button" className={btn} disabled={!stream} onClick={start}>● Start recording</button>}
          {phase === 'rec' && <button type="button" className={btn} onClick={stop}>■ Stop</button>}
          {phase === 'review' && take && (
            <>
              <button type="button" className={btn} disabled={up} onClick={() => void onUse(take.blob)}>{up ? (uploading!.pct < 100 ? `Uploading · ${uploading!.pct}%` : 'Checking…') : 'Use this take'}</button>
              <button type="button" className={btnGhost} disabled={up} onClick={again}>Record again</button>
              <span className="text-xs text-slate-500">{mmss(elapsed)} · {(take.blob.size / 1048576).toFixed(1)} MB</span>
            </>
          )}
          <span className="ml-auto text-xs text-slate-500">{phase === 'ready' ? 'A 3-second countdown, then speak. Leave a breath at each end.' : ''}</span>
        </div>
      </div>
    </Modal>
  );
}
