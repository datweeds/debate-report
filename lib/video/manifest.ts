// Video Studio: the scene manifest, the single source of truth for a video's script, voice,
// captions and pictures (design §7.2). Versioned and validated on every read and write.
//
// The AI only ever fills `lines[].text` and `lines[].sources`. Everything shown on screen comes
// from the snapshot by statement reference, so a card always shows the debate's own words.
// Templates and actions are chosen by the application from fixed lists: no code, HTML, paths or
// URLs ever come from AI text.

export const MANIFEST_VERSION = 1;

export const TEMPLATES = ['intro', 'opening', 'context', 'overview', 'argument', 'clash', 'voting', 'standing', 'close', 'outro', 'app'] as const;
export type Template = typeof TEMPLATES[number];
export type Side = 'for' | 'against';

// One narrated line: voiced on its own, so its measured length gives the next line's start (the cue)
export type Line = { id: string; text: string; sources: string[] };

// What a scene shows, by reference into the snapshot (never free text from the AI)
export type OnScreen =
  | { template: 'intro'; points: string[] }                     // new.vote, contact details, and what the video covers
  | { template: 'opening' }
  | { template: 'context'; framework?: string }                 // a framework ref, if any
  | { template: 'overview'; for: string[]; against: string[] }  // the sweep through every argument: claims shown for each side
  | { template: 'argument'; side: Side; claim: string; parts: string[] }   // warrant / evidence / impact refs
  | { template: 'clash'; pairs: { claim: string; answer: string }[] }      // rebuttal or turn answering a claim
  | { template: 'voting' }
  | { template: 'standing' }                                      // where the debate stands, by code
  | { template: 'close' }
  | { template: 'outro'; link: 'debate' | 'site' }                  // the finishing sequence and its link
  | { template: 'app'; view: 'map' };                              // an approved app view

// A tutorial action, named from a reviewed list; it runs when its cue line starts
export type Action = { cue: string; run: string; args?: Record<string, string> };

export type Scene = { id: string; onScreen: OnScreen; lines: Line[]; actions?: Action[]; hidden?: boolean };

// A pronunciation fix: the voice says `say` wherever `word` appears (captions keep `word`)
export type Pronounce = { word: string; say: string };

// Who narrates: the generated voice, or a person's own recordings (one take per scene)
export type Narration = 'voice' | 'recorded';
export const PRESENTER_MAX = 60;

export type Manifest = {
  schemaVersion: typeof MANIFEST_VERSION;
  videoType: 'debate' | 'tutorial';
  locale: 'en-GB';
  snapshotId: string | null;
  snapshotHash: string | null;
  settings: { voice: string; speed: number; firstSide: Side; targetSeconds: number; scriptBy: 'ai' | 'template'; pronounce?: Pronounce[];
    narration?: Narration; presenter?: string };   // narration: 'voice' when left out; presenter: the name shown with a recording
  scenes: Scene[];
};

// The voices offered (Kokoro, run on new.vote's own server)
export const VOICES = [
  { id: 'bf_isabella', label: 'Isabella: British, female (the default)' },
  { id: 'bf_emma', label: 'Emma: British, female' },
  { id: 'bm_george', label: 'George: British, male' },
  { id: 'bm_lewis', label: 'Lewis: British, male' },
] as const;
export const VOICE_IDS: readonly string[] = VOICES.map(v => v.id);

export class ManifestError extends Error {}

/** The statements a scene shows, by ref (the resolution, R, is always allowed as a source). */
export function sceneRefs(o: OnScreen): string[] {
  return ['R', ...(o.template === 'argument' ? [o.claim, ...o.parts]
    : o.template === 'clash' ? o.pairs.flatMap(p => [p.claim, p.answer])
    : o.template === 'overview' ? [...o.for, ...o.against]
    : o.template === 'context' && o.framework ? [o.framework] : [])];
}

const isStr = (v: unknown): v is string => typeof v === 'string';
const REF = /^[A-Z]{1,3}\d{0,3}$/;          // CF1, CA2, E27, RB1, FW1, R
const ID = /^[a-z][a-z0-9_-]{0,40}$/;

/** Check a manifest's shape (throws ManifestError naming the first problem). */
export function validateManifest(m: unknown): Manifest {
  const fail = (msg: string): never => { throw new ManifestError(msg); };
  if (!m || typeof m !== 'object') fail('Not an object');
  const x = m as Manifest;
  if (x.schemaVersion !== MANIFEST_VERSION) fail(`Unknown schema version ${String(x.schemaVersion)}`);
  if (x.videoType !== 'debate' && x.videoType !== 'tutorial') fail('Bad videoType');
  if (!x.settings || !isStr(x.settings.voice) || typeof x.settings.speed !== 'number') fail('Bad settings');
  if (x.settings.speed < 0.8 || x.settings.speed > 1.2) fail('Speed must be 0.8–1.2 (never speed speech up to hide a mismatch)');
  const pr = x.settings.pronounce;
  if (pr !== undefined && (!Array.isArray(pr) || pr.length > 40 || pr.some(f => !f || !isStr(f.word) || !isStr(f.say) || !f.word.trim() || !f.say.trim()
    || f.word.length > 40 || f.say.length > 60 || /[<>{}`]/.test(f.word + f.say)))) fail('Up to 40 pronunciation fixes: a word of up to 40 characters, said as up to 60');
  if (x.settings.narration !== undefined && x.settings.narration !== 'voice' && x.settings.narration !== 'recorded') fail('Narration must be voice or recorded');
  const pn = x.settings.presenter;
  if (pn !== undefined && (!isStr(pn) || pn.length > PRESENTER_MAX || /[<>{}`]/.test(pn))) fail(`The presenter’s name: up to ${PRESENTER_MAX} characters, no markup`);
  if (!Array.isArray(x.scenes) || !x.scenes.length || x.scenes.length > 40) fail('1–40 scenes');
  const ids = new Set<string>(), lineIds = new Set<string>();
  for (const s of x.scenes) {
    if (!isStr(s.id) || !ID.test(s.id) || ids.has(s.id)) fail(`Bad or repeated scene id ${String(s.id)}`);
    ids.add(s.id);
    if (!s.onScreen || !(TEMPLATES as readonly string[]).includes(s.onScreen.template)) fail(`Scene ${s.id}: unknown template`);
    const o = s.onScreen;
    if (o.template === 'overview' && (!Array.isArray(o.for) || !Array.isArray(o.against) || o.for.length > 8 || o.against.length > 8)) fail(`Scene ${s.id}: up to 8 claims a side in the overview`);
    const refs = sceneRefs(o).slice(1);
    for (const r of refs) if (!isStr(r) || !REF.test(r)) fail(`Scene ${s.id}: bad statement reference ${String(r)}`);
    if (o.template === 'intro' && (!Array.isArray(o.points) || o.points.length > 4 || o.points.some(p => !isStr(p) || !p.trim() || p.length > 90 || /[<>{}`]/.test(p)))) fail(`Scene ${s.id}: up to 4 plain points of 90 characters`);
    if (o.template === 'outro' && o.link !== 'debate' && o.link !== 'site') fail(`Scene ${s.id}: outro link must be debate or site`);
    if (!Array.isArray(s.lines) || s.lines.length > 20) fail(`Scene ${s.id}: up to 20 lines`);
    for (const l of s.lines) {
      if (!isStr(l.id) || !ID.test(l.id) || lineIds.has(l.id)) fail(`Scene ${s.id}: bad or repeated line id ${String(l.id)}`);
      lineIds.add(l.id);
      if (!isStr(l.text) || !l.text.trim() || l.text.length > 600) fail(`Line ${l.id}: text must be 1–600 characters`);
      if (/[<>{}`]/.test(l.text)) fail(`Line ${l.id}: no markup in narration`);
      if (!Array.isArray(l.sources) || l.sources.some(r => !isStr(r) || !REF.test(r))) fail(`Line ${l.id}: bad sources`);
    }
    for (const a of s.actions ?? []) {
      if (!isStr(a.cue) || !s.lines.some(l => l.id === a.cue)) fail(`Scene ${s.id}: action cue ${String(a.cue)} has no line`);
      if (!isStr(a.run) || !/^[a-z][a-zA-Z.]{1,60}$/.test(a.run)) fail(`Scene ${s.id}: bad action name`);
    }
  }
  return x;
}

/** Narration words, for timing estimates (about 150 a minute for the default voice; tuned in Phase 1). */
export const wordCount = (s: string) => (s.match(/[\p{L}\p{N}'’-]+/gu) ?? []).length;
export const WORDS_PER_SECOND = 2.6;
