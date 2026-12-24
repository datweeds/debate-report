// Video Studio: what the script editor may change (design §4.3), checked on the server.
//
// The browser sends the whole edited manifest; this keeps only the permitted changes and
// rebuilds the rest from the version it was based on and the snapshot:
//   - scenes: reorder, hide or restore (no new scenes, no new templates)
//   - narration: edit, add or remove lines, and which of the scene's statements each one cites
//   - argument scenes: swap the featured claim for another of the same side (its support
//     is chosen again by the selection rule, never by the browser)
//   - clash scenes: drop an exchange
//   - the intro's "In this video" points
//   - voice, pace and pronunciation fixes
//   - narration: the generated voice or the presenter's own recordings, and the presenter's name
// Anything shown on screen still comes from the snapshot by reference.
import { validateManifest, VOICE_IDS, PRESENTER_MAX, type Line, type Manifest, type OnScreen, type Pronounce, type Scene } from './manifest';
import { featurable, type Snapshot } from './snapshot';
import { partsFor } from './select';
import { templateScene } from './script';

export { VOICES, VOICE_IDS } from './manifest';

export class EditError extends Error {}

/** The statements a scene shows, by ref (the resolution, R, is always allowed as a source). */
export function sceneRefs(o: OnScreen): string[] {
  return ['R', ...(o.template === 'argument' ? [o.claim, ...o.parts]
    : o.template === 'clash' ? o.pairs.flatMap(p => [p.claim, p.answer])
    : o.template === 'context' && o.framework ? [o.framework] : [])];
}

const clean = (t: unknown) => String(t ?? '').replace(/[<>{}`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 600);

export function cleanPronounce(v: unknown): Pronounce[] {
  if (!Array.isArray(v)) return [];
  const out: Pronounce[] = [];
  for (const f of v.slice(0, 40)) {
    const word = clean((f as Pronounce)?.word).slice(0, 40), say = clean((f as Pronounce)?.say).slice(0, 60);
    if (word && say && !out.some(o => o.word.toLowerCase() === word.toLowerCase())) out.push({ word, say });
  }
  return out;
}

/** Apply an edited manifest to its base version. Returns the new manifest and what changed. */
export function applyEdits(base: Manifest, proposed: unknown, snap: Snapshot): { manifest: Manifest; changed: string[] } {
  const p = proposed as Partial<Manifest> | null;
  if (!p || typeof p !== 'object' || !Array.isArray(p.scenes)) throw new EditError('That isn’t a script');
  const changed: string[] = [];
  const byId = new Map(base.scenes.map(s => [s.id, s]));
  const get = (r: string) => snap.statements.find(s => s.ref === r);

  // Scene order: the proposed order of known scenes; any left out keep their place at the end
  const order = [...new Set(p.scenes.map(s => s?.id).filter((id): id is string => typeof id === 'string' && byId.has(id)))];
  for (const s of base.scenes) if (!order.includes(s.id)) order.push(s.id);
  if (order.join() !== base.scenes.map(s => s.id).join()) changed.push('scene order');

  const scenes: Scene[] = order.map(id => {
    const b = byId.get(id)!;
    const e = p.scenes!.find(s => s?.id === id) as Partial<Scene> | undefined;
    let onScreen: OnScreen = b.onScreen;
    let swapped = false;
    const eo = e?.onScreen as OnScreen | undefined;

    if (b.onScreen.template === 'argument' && eo?.template === 'argument' && eo.claim !== b.onScreen.claim) {
      const c = get(eo.claim);
      if (!c || c.type !== 'claim' || c.side !== b.onScreen.side || !featurable(c)) throw new EditError(`Scene ${id}: ${String(eo.claim)} can’t be featured here`);
      onScreen = { ...b.onScreen, claim: c.ref, parts: partsFor(snap, c.ref) };
      swapped = true; changed.push(`${id}: featured ${c.ref} instead of ${b.onScreen.claim}`);
    }
    if (b.onScreen.template === 'clash' && eo?.template === 'clash' && Array.isArray(eo.pairs)) {
      const keep = b.onScreen.pairs.filter(bp => eo.pairs.some(ep => ep?.claim === bp.claim && ep?.answer === bp.answer));
      if (!keep.length) throw new EditError('Keep at least one exchange, or hide the scene');
      if (keep.length !== b.onScreen.pairs.length) { onScreen = { ...b.onScreen, pairs: keep }; changed.push(`${id}: exchanges`); }
    }
    if (b.onScreen.template === 'intro' && eo?.template === 'intro' && Array.isArray(eo.points)) {
      const points = eo.points.map(clean).filter(Boolean).map(x => x.slice(0, 90)).slice(0, 4);
      if (points.join('|') !== b.onScreen.points.join('|')) { onScreen = { ...b.onScreen, points }; changed.push(`${id}: points`); }
    }

    // Narration: after a swap, the debate's own words for the new claim (rewrite with AI if wanted)
    let lines: Line[];
    if (swapped) lines = templateScene({ ...b, onScreen }, snap);
    else {
      const allowed = new Set(sceneRefs(onScreen));
      const src = Array.isArray(e?.lines) ? e!.lines : b.lines;
      lines = src.map(l => ({ text: clean(l?.text), sources: Array.isArray(l?.sources) ? [...new Set(l.sources.filter(r => typeof r === 'string' && allowed.has(r)))] : [] }))
        .filter(l => l.text).slice(0, 20).map((l, i) => ({ id: `${id}_${i + 1}`, ...l }));
      const before = JSON.stringify(b.lines.map(l => [l.text, l.sources])), after = JSON.stringify(lines.map(l => [l.text, l.sources]));
      if (before !== after) changed.push(`${id}: narration`);
    }
    const hidden = typeof e?.hidden === 'boolean' ? e.hidden : !!b.hidden;
    if (hidden !== !!b.hidden) changed.push(`${id}: ${hidden ? 'hidden' : 'restored'}`);
    if (!lines.length && !hidden) throw new EditError(`Scene ${id} needs at least one line of narration, or hide it`);
    if (!lines.length) lines = b.lines;      // a hidden scene keeps its old lines
    return { ...b, onScreen, lines, ...(hidden ? { hidden: true } : { hidden: undefined }) };
  });
  if (!scenes.some(s => !s.hidden)) throw new EditError('At least one scene must be shown');

  const ps = (p.settings ?? {}) as Partial<Manifest['settings']>;
  const voice = typeof ps.voice === 'string' && VOICE_IDS.includes(ps.voice) ? ps.voice : base.settings.voice;
  const speed = typeof ps.speed === 'number' && ps.speed >= 0.85 && ps.speed <= 1.15 ? Math.round(ps.speed * 100) / 100 : base.settings.speed;
  const pronounce = ps.pronounce !== undefined ? cleanPronounce(ps.pronounce) : base.settings.pronounce ?? [];
  if (voice !== base.settings.voice) changed.push('voice');
  if (speed !== base.settings.speed) changed.push('pace');
  if (JSON.stringify(pronounce) !== JSON.stringify(base.settings.pronounce ?? [])) changed.push('pronunciation');
  const narration = ps.narration === 'recorded' || ps.narration === 'voice' ? ps.narration : base.settings.narration ?? 'voice';
  const presenter = ps.presenter !== undefined ? clean(ps.presenter).slice(0, PRESENTER_MAX) : base.settings.presenter ?? '';
  if (narration !== (base.settings.narration ?? 'voice')) changed.push(narration === 'recorded' ? 'narration: recorded' : 'narration: generated voice');
  if (presenter !== (base.settings.presenter ?? '')) changed.push('presenter’s name');

  const settings = { ...base.settings, voice, speed, pronounce, narration: narration === 'recorded' ? narration : undefined, presenter: presenter || undefined };
  const manifest = validateManifest(JSON.parse(JSON.stringify({ ...base, settings, scenes })));
  return { manifest, changed };
}
