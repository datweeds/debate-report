// Video Studio: choose which statements a debate video features (design §5.2), by a documented,
// repeatable rule, before any AI writing. Same snapshot and options, same choice.
//
// A claim's score:
//   3   for each kind of support it has (warrant, evidence, impact)          → completeness
//   1.5 for each piece of evidence (up to 2), +1 more for each with a source  → evidence
//   2   for each rebuttal or turn aimed at it                                 → clash activity
//   log2(1 + all votes on it, agree and disagree alike)                       → engagement, not popularity
//   impact rating ÷ 5                                                         → rated impact
// Votes never decide alone, and agreeing and disagreeing count the same, so a popular side can't
// crowd out a strong minority argument. Ties go to the lower reference (CF1 before CF2).
import { featurable, type SnapStatement, type Snapshot } from './snapshot';
import type { Side } from './manifest';

export type Selection = {
  firstSide: Side;
  framework: string | null;
  arguments: { side: Side; claim: string; parts: string[] }[];   // in speaking order
  clash: { claim: string; answer: string }[];
  included: string[];
  omitted: { ref: string; reason: string }[];
  oneSided: Side | null;      // the only side with any featurable claim, if so
  scores: Record<string, number>;
};

const SUPPORT = ['warrant', 'evidence', 'impact'] as const;
const activity = (s: SnapStatement) => Math.log2(1 + s.votes.agree + s.votes.disagree + s.votes.agreeTotal + s.votes.disagreeTotal);
const byRef = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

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

// Each claim's best warrant, evidence and impact (sourced evidence first, then activity)
const best = (list: SnapStatement[]) => [...list].sort((a, b) =>
  Number(b.hasSource) - Number(a.hasSource) || activity(b) - activity(a) || byRef(a.ref, b.ref))[0];

/** The support a claim's scene shows: its best warrant, evidence and impact, in that order. */
export function partsFor(snap: Snapshot, claimRef: string): string[] {
  const sup = supportUnder(snap.statements, claimRef);
  return SUPPORT.map(k => best(sup.filter(s => s.type === k))).filter(Boolean).map(s => s.ref);
}

/** Claims that may be featured for a side (for swapping one in the script editor). */
export const featurableClaims = (snap: Snapshot, side: Side) =>
  snap.statements.filter(s => s.type === 'claim' && s.side === side && featurable(s)).sort((a, b) => byRef(a.ref, b.ref));

export function claimsPerSide(targetSeconds: number) { return targetSeconds <= 150 ? 1 : targetSeconds < 300 ? 2 : 3; }

export function selectStatements(snap: Snapshot, opts: { targetSeconds: number; firstSide: Side }): Selection {
  const all = snap.statements;
  const supportOf = (ref: string) => supportUnder(all, ref);
  const answersTo = (ref: string) => all.filter(k => k.parent === ref).filter(k => (k.type === 'rebuttal' || k.type === 'turn') && featurable(k));

  const scores: Record<string, number> = {};
  const claims = all.filter(s => s.type === 'claim' && s.side && featurable(s));
  for (const c of claims) {
    const sup = supportOf(c.ref), ev = sup.filter(s => s.type === 'evidence');
    scores[c.ref] = +(3 * SUPPORT.filter(k => sup.some(s => s.type === k)).length
      + 1.5 * Math.min(ev.length, 2) + ev.filter(s => s.hasSource).slice(0, 2).length
      + 2 * answersTo(c.ref).length + activity(c) + (c.impact ?? 0) / 5).toFixed(2);
  }
  const rank = (side: Side) => claims.filter(c => c.side === side)
    .sort((a, b) => scores[b.ref] - scores[a.ref] || byRef(a.ref, b.ref));
  const n = claimsPerSide(opts.targetSeconds);
  const chosen: Record<Side, SnapStatement[]> = { for: rank('for').slice(0, n), against: rank('against').slice(0, n) };

  const order: Side[] = opts.firstSide === 'for' ? ['for', 'against'] : ['against', 'for'];
  const args = order.flatMap(side => chosen[side].map(c => {
    return { side, claim: c.ref, parts: partsFor(snap, c.ref) };
  }));

  // Clash: answers to featured claims first, then the most active elsewhere
  const featured = new Set(args.map(a => a.claim));
  const answers = all.filter(s => (s.type === 'rebuttal' || s.type === 'turn') && featurable(s) && s.parent && all.some(c => c.ref === s.parent && c.type === 'claim' && featurable(c)))
    .sort((a, b) => Number(featured.has(b.parent!)) - Number(featured.has(a.parent!)) || activity(b) - activity(a) || byRef(a.ref, b.ref));
  const clash = answers.slice(0, n <= 1 ? 1 : 2).map(s => ({ claim: s.parent!, answer: s.ref }));

  const frameworks = all.filter(s => s.type === 'framework' && featurable(s)).sort((a, b) => activity(b) - activity(a) || byRef(a.ref, b.ref));
  const framework = frameworks[0]?.ref ?? null;

  const included = [...new Set([...(framework ? [framework] : []), ...args.flatMap(a => [a.claim, ...a.parts]), ...clash.flatMap(c => [c.claim, c.answer])])];
  const omitted = all.filter(s => !included.includes(s.ref)).map(s => ({
    ref: s.ref,
    reason: s.retracted ? 'retracted' : s.hidden ? 'hidden by moderation' : s.flagged ? 'flagged, awaiting moderation'
      : s.type === 'claim' ? `scored lower than the claims shown (${scores[s.ref] ?? 0})`
      : s.type === 'framework' ? 'only one framework is shown'
      : s.type === 'rebuttal' || s.type === 'turn' ? 'not one of the main exchanges chosen'
      : 'not the strongest support for a featured claim',
  }));
  const oneSided = chosen.for.length && !chosen.against.length ? 'for' : chosen.against.length && !chosen.for.length ? 'against' : null;
  return { firstSide: opts.firstSide, framework, arguments: args, clash, included, omitted, oneSided, scores };
}
