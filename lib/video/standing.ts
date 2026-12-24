// Video Studio: where a debate stands, by code (owner decision, 24 Dec 2026: videos show which side
// is currently ahead on votes and on how complete each side's arguments are).
//
//   Votes:        the balance of votes across the arguments (the Chamber's For / Against scale).
//   Completeness: each featurable claim earns 1 point each for a warrant, evidence and an impact
//                 behind it, and ½ more if its evidence has a source (at most 3½ a claim). A side's
//                 share is its points over both sides' points.
//   Overall:      half votes, half completeness (completeness alone if there are no votes yet).
//   Ahead:        a side with 55% or more overall; otherwise the sides are level.
//   Too early:    fewer than 3 members have voted and fewer than 2 replies (rebuttals or turns)
//                 have been made: too little activity to say who is ahead, so the video asks
//                 viewers to join in instead (owner decision, 24 Dec 2026).
// Always described as "on these measures", never as a result, and for an open debate as of the
// snapshot time.
import { featurable, type SnapStatement, type Snapshot } from './snapshot';

export type SideCase = { claims: number; withWarrant: number; withEvidence: number; withSource: number; withImpact: number; points: number };
export type Standing = {
  votes: { for: number; against: number } | null;          // per cent, null when nobody has voted
  completeness: { for: number; against: number } | null;   // per cent, null when neither side has a claim
  overall: { for: number; against: number } | null;
  sides: { for: SideCase; against: SideCase };
  ahead: 'for' | 'against' | null;                          // null: level, or nothing to compare
  close: boolean;                                           // ahead, but by less than 60%
  quiet: boolean;                                           // too little activity to tell
  activity: { voters: number; replies: number; chat: number };
};

export const AHEAD_AT = 55;
export const QUIET = { voters: 3, replies: 2 };

export function standing(snap: Snapshot): Standing {
  const kids = new Map<string, SnapStatement[]>();
  for (const s of snap.statements) if (s.parent) kids.set(s.parent, [...(kids.get(s.parent) ?? []), s]);
  const support = (ref: string) => {
    const out: SnapStatement[] = [];
    const walk = (r: string, d: number) => { for (const k of kids.get(r) ?? []) {
      if (!['warrant', 'evidence', 'impact'].includes(k.type)) continue;
      if (featurable(k)) out.push(k);
      if (d < 2) walk(k.ref, d + 1);
    } };
    walk(ref, 0);
    return out;
  };
  const side = (which: 'for' | 'against'): SideCase => {
    const c: SideCase = { claims: 0, withWarrant: 0, withEvidence: 0, withSource: 0, withImpact: 0, points: 0 };
    for (const claim of snap.statements.filter(s => s.type === 'claim' && s.side === which && featurable(s))) {
      const sup = support(claim.ref);
      const w = sup.some(s => s.type === 'warrant'), e = sup.some(s => s.type === 'evidence');
      const src = sup.some(s => s.type === 'evidence' && s.hasSource), i = sup.some(s => s.type === 'impact');
      c.claims++; if (w) c.withWarrant++; if (e) c.withEvidence++; if (src) c.withSource++; if (i) c.withImpact++;
      c.points += Number(w) + Number(e) + Number(i) + (src ? 0.5 : 0);
    }
    return c;
  };
  const sides = { for: side('for'), against: side('against') };
  const pct = (a: number, b: number) => a + b > 0 ? { for: Math.round(a / (a + b) * 100), against: 100 - Math.round(a / (a + b) * 100) } : null;
  const ru = snap.votes.rolledUp;
  const votes = pct(ru.agree, ru.disagree);
  const completeness = pct(sides.for.points, sides.against.points);
  const overall = votes && completeness
    ? (() => { const f = Math.round((votes.for + completeness.for) / 2); return { for: f, against: 100 - f }; })()
    : completeness ?? votes;
  const live = snap.statements.filter(featurable);
  const activity = { voters: snap.votes.debateVoters, replies: live.filter(s => s.type === 'rebuttal' || s.type === 'turn').length, chat: live.reduce((n, s) => n + (s.chat ?? 0), 0) };
  const quiet = activity.voters < QUIET.voters && activity.replies < QUIET.replies;
  const ahead = quiet || !overall ? null : overall.for >= AHEAD_AT ? 'for' : overall.against >= AHEAD_AT ? 'against' : null;
  return { votes, completeness, overall, sides, ahead, close: !!ahead && Math.max(overall!.for, overall!.against) < 60, quiet, activity };
}
