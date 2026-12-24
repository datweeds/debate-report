// Video Studio: choose which statements a debate video features (design §5.2), by a documented,
// repeatable rule, before any AI writing. Same snapshot and options, same choice.
//
// The video sweeps through every argument, then focuses on the most contested ones: the claims
// that have drawn the most activity (owner decision, 24 Dec 2026). A claim's activity counts
// everything in its branch of the debate (the claim and the statements under it):
//   1 for each vote, agree and disagree alike      → engagement, not popularity
//   1 for each chat message (a count only)
//   3 for each rebuttal or turn                     → the sides answering each other
//   1 for each other statement under it (warrant, evidence, impact)
// Each side with any claim gets at least its most active claim, so a quiet side is never left
// out; the rest of the places go to the most active claims on either side. Ties go to the more
// complete argument (support, sourced evidence), then the lower reference (CF1 before CF2).
// A Society Admin can change the focus in the script editor.
import { featurable, type SnapStatement, type Snapshot } from './snapshot';
import type { Side } from './manifest';

export type Activity = { votes: number; chat: number; replies: number; beneath: number; score: number };
export type Selection = {
  firstSide: Side;
  framework: string | null;
  arguments: { side: Side; claim: string; parts: string[] }[];   // in speaking order
  clash: { claim: string; answer: string }[];
  overview: { for: string[]; against: string[] };              // the claims shown in the opening sweep
  included: string[];
  omitted: { ref: string; reason: string }[];
  oneSided: Side | null;      // the only side with any featurable claim, if so
  scores: Record<string, number>;
};

const SUPPORT = ['warrant', 'evidence', 'impact'] as const;
const REPLY = ['rebuttal', 'turn'];
const votesOn = (s: SnapStatement) => s.votes.agree + s.votes.disagree;
const byRef = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

/** How many claims a video focuses on, and how many exchanges it shows, by its length. */
export const focusCount = (targetSeconds: number) => targetSeconds <= 150 ? 2 : targetSeconds < 300 ? 4 : targetSeconds < 450 ? 6 : 8;
export const clashCount = (targetSeconds: number) => targetSeconds <= 150 ? 1 : targetSeconds < 300 ? 2 : targetSeconds < 450 ? 3 : 4;
export const FOCUS_MAX = 10;
export const OVERVIEW_PER_SIDE = 6;

// Everything under a statement (its branch), not counting itself
function branch(all: SnapStatement[], ref: string) {
  const kids = new Map<string, SnapStatement[]>();
  for (const s of all) if (s.parent) kids.set(s.parent, [...(kids.get(s.parent) ?? []), s]);
  const out: SnapStatement[] = [];
  const walk = (r: string, d: number) => { for (const k of kids.get(r) ?? []) { out.push(k); if (d < 6) walk(k.ref, d + 1); } };
  walk(ref, 0);
  return out;
}

/** Each claim's activity (the rule above), by ref. */
export function claimActivity(snap: Snapshot): Record<string, Activity> {
  const out: Record<string, Activity> = {};
  for (const c of snap.statements.filter(s => s.type === 'claim')) {
    const under = branch(snap.statements, c.ref).filter(s => !s.hidden && !s.retracted);
    const votes = votesOn(c) + under.reduce((n, s) => n + votesOn(s), 0);
    const chat = (c.chat ?? 0) + under.reduce((n, s) => n + (s.chat ?? 0), 0);
    const replies = under.filter(s => REPLY.includes(s.type)).length;
    const beneath = under.length - replies;
    out[c.ref] = { votes, chat, replies, beneath, score: votes + chat + 3 * replies + beneath };
  }
  return out;
}

// A claim's support: warrants, evidence and impacts under it, or under its warrants
function supportUnder(all: SnapStatement[], ref: string) {
  const out: SnapStatement[] = [];
  const walk = (r: string, depth: number) => {
    for (const k of all.filter(s => s.parent === r)) {
      if (!(SUPPORT as readonly string[]).includes(k.type)) continue;
      if (featurable(k)) out.push(k);
      if (depth < 2) walk(k.ref, depth + 1);
    }
  };
  walk(ref, 0);
  return out;
}

// Each claim's best warrant, evidence and impact (sourced evidence first, then votes)
const best = (list: SnapStatement[]) => [...list].sort((a, b) =>
  Number(b.hasSource) - Number(a.hasSource) || votesOn(b) - votesOn(a) || byRef(a.ref, b.ref))[0];

/** In-depth videos (7½ minutes or more) show a second piece of evidence where there is one. */
export const isDeep = (targetSeconds: number) => targetSeconds >= 450;

/** The support a claim's scene shows: its best warrant, evidence and impact, in that order
 *  (in depth, the next best evidence too, after the first). */
export function partsFor(snap: Snapshot, claimRef: string, deep = false): string[] {
  const sup = supportUnder(snap.statements, claimRef);
  const ev = [...sup.filter(s => s.type === 'evidence')].sort((a, b) => Number(b.hasSource) - Number(a.hasSource) || votesOn(b) - votesOn(a) || byRef(a.ref, b.ref));
  const out = SUPPORT.flatMap(k => k === 'evidence' && deep ? ev.slice(0, 2) : [best(sup.filter(s => s.type === k))]).filter(Boolean).map(s => s.ref);
  return out;
}

/** Claims that may be featured for a side (for swapping one in the script editor). */
export const featurableClaims = (snap: Snapshot, side: Side) =>
  snap.statements.filter(s => s.type === 'claim' && s.side === side && featurable(s)).sort((a, b) => byRef(a.ref, b.ref));

// How complete a claim's argument is: the tie-break after activity
function completeness(snap: Snapshot, ref: string) {
  const sup = supportUnder(snap.statements, ref), ev = sup.filter(s => s.type === 'evidence');
  return 3 * SUPPORT.filter(k => sup.some(s => s.type === k)).length + 1.5 * Math.min(ev.length, 2) + ev.filter(s => s.hasSource).slice(0, 2).length;
}

/** Every featurable claim, most active first. */
export function rankedClaims(snap: Snapshot) {
  const act = claimActivity(snap);
  return snap.statements.filter(s => s.type === 'claim' && s.side && featurable(s))
    .map(c => ({ c, a: act[c.ref], full: completeness(snap, c.ref) }))
    .sort((x, y) => y.a.score - x.a.score || y.full - x.full || byRef(x.c.ref, y.c.ref));
}

/** The claims to focus on: each side's most active, then the most active on either side. */
export function chooseFocus(snap: Snapshot, n: number): string[] {
  const ranked = rankedClaims(snap);
  const picked: string[] = [];
  for (const side of ['for', 'against'] as Side[]) { const top = ranked.find(r => r.c.side === side); if (top && picked.length < n) picked.push(top.c.ref); }
  for (const r of ranked) { if (picked.length >= n) break; if (!picked.includes(r.c.ref)) picked.push(r.c.ref); }
  return picked;
}

/** Featured claims in speaking order: one side, then the other, each most active first. */
export function argumentOrder(snap: Snapshot, refs: string[], firstSide: Side, deep = false) {
  const ranked = rankedClaims(snap).filter(r => refs.includes(r.c.ref));
  const order: Side[] = firstSide === 'for' ? ['for', 'against'] : ['against', 'for'];
  return order.flatMap(side => ranked.filter(r => r.c.side === side).map(r => ({ side, claim: r.c.ref, parts: partsFor(snap, r.c.ref, deep) })));
}

/** The exchanges: answers to featured claims first, then the most active elsewhere. */
export function clashFor(snap: Snapshot, featured: string[], count: number) {
  const all = snap.statements, f = new Set(featured);
  const activity = (s: SnapStatement) => votesOn(s) + (s.chat ?? 0) + branch(all, s.ref).length;
  const answers = all.filter(s => REPLY.includes(s.type) && featurable(s) && s.parent && all.some(c => c.ref === s.parent && c.type === 'claim' && featurable(c)))
    .sort((a, b) => Number(f.has(b.parent!)) - Number(f.has(a.parent!)) || activity(b) - activity(a) || byRef(a.ref, b.ref));
  // At most one exchange per claim until every answered claim has one
  const out: SnapStatement[] = [];
  for (const s of answers) if (out.length < count && !out.some(o => o.parent === s.parent)) out.push(s);
  for (const s of answers) if (out.length < count && !out.includes(s)) out.push(s);
  return out.map(s => ({ claim: s.parent!, answer: s.ref }));
}

/** The claims the opening sweep shows for each side: the featured ones first, then the most active. */
export function overviewLists(snap: Snapshot, featured: string[]) {
  const ranked = rankedClaims(snap);
  const side = (sd: Side) => [...ranked.filter(r => r.c.side === sd && featured.includes(r.c.ref)), ...ranked.filter(r => r.c.side === sd && !featured.includes(r.c.ref))]
    .slice(0, OVERVIEW_PER_SIDE).map(r => r.c.ref);
  return { for: side('for'), against: side('against') };
}

export function selectStatements(snap: Snapshot, opts: { targetSeconds: number; firstSide: Side }): Selection {
  const all = snap.statements;
  const act = claimActivity(snap);
  const scores = Object.fromEntries(Object.entries(act).map(([k, v]) => [k, v.score]));
  const focus = chooseFocus(snap, focusCount(opts.targetSeconds));
  const args = argumentOrder(snap, focus, opts.firstSide, isDeep(opts.targetSeconds));
  const clash = clashFor(snap, focus, clashCount(opts.targetSeconds));

  const frameworks = all.filter(s => s.type === 'framework' && featurable(s)).sort((a, b) => votesOn(b) - votesOn(a) || byRef(a.ref, b.ref));
  const framework = frameworks[0]?.ref ?? null;

  const included = [...new Set([...(framework ? [framework] : []), ...args.flatMap(a => [a.claim, ...a.parts]), ...clash.flatMap(c => [c.claim, c.answer])])];
  const omitted = all.filter(s => !included.includes(s.ref)).map(s => ({
    ref: s.ref,
    reason: s.retracted ? 'retracted' : s.hidden ? 'hidden by moderation' : s.flagged ? 'flagged, awaiting moderation'
      : s.type === 'claim' ? `less activity than the claims in focus (${scores[s.ref] ?? 0})`
      : s.type === 'framework' ? 'only one framework is shown'
      : s.type === 'rebuttal' || s.type === 'turn' ? 'not one of the main exchanges chosen'
      : 'not the strongest support for a featured claim',
  }));
  const sides = new Set(args.map(a => a.side));
  const oneSided = sides.size === 1 ? [...sides][0] : null;
  return { firstSide: opts.firstSide, framework, arguments: args, clash, overview: overviewLists(snap, focus), included, omitted, oneSided, scores };
}
