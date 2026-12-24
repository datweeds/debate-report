// Video Studio: freeze an eligible debate as it stands (design §7.1 "snapshot service").
//
// Eligible (v1, owner decision 24 Dec 2026): a debate that isn't sealed in either way, i.e. a
// Public debate in a Public Society. End-to-end sealed debates can never be videoed (the server
// can't read them).
//
// Voting privacy (§5.3): only the totals stored on each statement and counts of distinct voters
// are read. Individual votes, rationales and usernames are never loaded into the pipeline. Chat
// is read only as a count of messages on each statement (never their text or authors).
import { createHash, randomUUID } from 'crypto';
import pool from '@/lib/db';
import { debateSealing } from '@/lib/debateCrypto';
import { openDeep } from '@/lib/societyCrypto';

export type StatType = 'resolution' | 'claim' | 'framework' | 'warrant' | 'evidence' | 'impact' | 'rebuttal' | 'turn';

export type SnapStatement = {
  ref: string;                 // CF1, CA2, E1… ("R" for the resolution)
  type: StatType;
  side: 'for' | 'against' | null;
  title: string;
  description: string;         // clipped to 600 characters
  parent: string | null;       // the statement it supports or answers, by ref
  votes: { agree: number; disagree: number; agreeTotal: number; disagreeTotal: number };
  chat?: number;               // messages in its chat (a count only; missing in older snapshots)
  impact: number | null;       // average impact rating, if any
  hasSource: boolean;          // has at least one link
  flagged: boolean;            // an unresolved flag
  retracted: boolean;
  hidden: boolean;             // hidden by moderation
};

export type Snapshot = {
  id: string;
  debateId: string;
  capturedAt: string;
  society: { id: number; name: string } | null;
  resolution: { title: string; description: string; status: 'open' | 'closed'; decision: 'for' | 'against' | 'draw' | null; rationale: string | null };
  statements: SnapStatement[];
  votes: {
    resolution: { agree: number; disagree: number; voters: number };   // votes cast on the resolution itself
    rolledUp: { agree: number; disagree: number };                      // totals rolled up from the arguments
    debateVoters: number;                                               // distinct people who voted on anything in it
  };
  hash: string;                // of everything but id and capturedAt: same debate state, same hash
};

export class NotEligible extends Error {}

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v: unknown) => Number(v ?? 0) || 0;

export async function takeSnapshot(debateId: string): Promise<Snapshot> {
  const { rows: [res] } = await pool.query(
    `SELECT s.id, s.stat_type, s.stat_title, s.stat_description, s.stat_status, s.resolution_decision, s.closing_statement,
            s.vote_for, s.vote_against, s.vote_total_for, s.vote_total_against, s.customer_id, c.name AS society_name
     FROM statements s LEFT JOIN customers c ON c.id = s.customer_id
     WHERE s.id = $1 AND s.stat_type = 'resolution'`, [debateId]);
  if (!res) throw new NotEligible('Debate not found');
  const sealing = await debateSealing(debateId);
  if (sealing.e2e) throw new NotEligible('This debate is end-to-end sealed, so new.vote can’t read it to make a video.');
  if (sealing.sealed) throw new NotEligible('Videos are available for Public debates in Public Societies for now.');

  const { rows } = await pool.query(
    `SELECT s.id, s.stat_ref, s.stat_type, s.stat_direction, s.stat_title, s.stat_description,
            s.vote_for, s.vote_against, s.vote_total_for, s.vote_total_against, s.metric_impact,
            COALESCE(array_length(s.external_links, 1), 0) > 0 AS has_source,
            s.retracted_at IS NOT NULL AS retracted, COALESCE(s.stat_hidden, false) AS hidden,
            EXISTS (SELECT 1 FROM stat_flags f WHERE f.stat_id = s.id AND f.resolved_at IS NULL) AS flagged,
            (SELECT count(*)::int FROM comments m WHERE m.statement_id = s.id AND COALESCE(m.is_deleted, false) = false) AS chat,
            (SELECT r.stat_id_supported FROM stat_relationships r WHERE r.stat_id_supported_by = s.id ORDER BY r.created_at LIMIT 1) AS parent_id
     FROM statements s WHERE s.resolution_id = $1 ORDER BY s.created_at`, [debateId]);
  await openDeep(res); await openDeep(rows);

  // Every statement gets a unique ref (stat_ref where set)
  const refOf = new Map<string, string>([[res.id, 'R']]);
  const used = new Set(['R']);
  let spare = 0;
  for (const r of rows) {
    let ref = typeof r.stat_ref === 'string' && /^[A-Z]{1,3}\d{0,3}$/.test(r.stat_ref) ? r.stat_ref : '';
    while (!ref || used.has(ref)) ref = `X${++spare}`;
    used.add(ref); refOf.set(r.id, ref);
  }

  const statements: SnapStatement[] = rows.map(r => ({
    ref: refOf.get(r.id)!,
    type: r.stat_type,
    side: r.stat_direction === 'for' || r.stat_direction === 'against' ? r.stat_direction : null,
    title: clip(r.stat_title, 300),
    description: clip(r.stat_description, 600),
    parent: r.parent_id ? refOf.get(r.parent_id) ?? null : null,
    votes: { agree: num(r.vote_for), disagree: num(r.vote_against), agreeTotal: num(r.vote_total_for), disagreeTotal: num(r.vote_total_against) },
    chat: num(r.chat),
    impact: r.metric_impact == null ? null : Math.round(Number(r.metric_impact) * 10) / 10,
    hasSource: !!r.has_source, flagged: !!r.flagged, retracted: !!r.retracted, hidden: !!r.hidden,
  }));

  // Counts of distinct voters only: no rows of who voted how
  const { rows: [vc] } = await pool.query(
    `SELECT COUNT(DISTINCT v.created_by) FILTER (WHERE v.statement_id = $1)::int AS on_resolution,
            COUNT(DISTINCT v.created_by)::int AS in_debate
     FROM stat_votes v WHERE v.statement_id = $1 OR v.statement_id IN (SELECT id FROM statements WHERE resolution_id = $1)`, [debateId]);

  const body = {
    debateId,
    society: res.customer_id != null ? { id: Number(res.customer_id), name: clip(res.society_name, 120) } : null,
    resolution: {
      title: clip(res.stat_title, 300), description: clip(res.stat_description, 600),
      status: res.stat_status === 'closed' ? 'closed' as const : 'open' as const,
      decision: ['for', 'against', 'draw'].includes(res.resolution_decision) ? res.resolution_decision : null,
      rationale: res.closing_statement ? clip(res.closing_statement, 600) : null,
    },
    statements,
    votes: {
      resolution: { agree: num(res.vote_for), disagree: num(res.vote_against), voters: vc?.on_resolution ?? 0 },
      rolledUp: { agree: num(res.vote_total_for), disagree: num(res.vote_total_against) },
      debateVoters: vc?.in_debate ?? 0,
    },
  };
  const hash = createHash('sha256').update(JSON.stringify(body)).digest('hex');
  return { id: randomUUID(), capturedAt: new Date().toISOString(), ...body, hash };
}

/** Statements that may be featured: not retracted, hidden or awaiting moderation. */
export const featurable = (s: SnapStatement) => !s.retracted && !s.hidden && !s.flagged;

/**
 * A hash of what a video says, without the vote counts: it changes when an argument is added,
 * edited, retracted, hidden or flagged, or the debate closes, but not with every new vote
 * (a video's figures are always given "as of" its snapshot). Used for the "out of date" marker.
 */
export function materialHash(snap: Snapshot): string {
  const body = {
    resolution: { title: snap.resolution.title, description: snap.resolution.description, status: snap.resolution.status, decision: snap.resolution.decision },
    statements: snap.statements.map(s => [s.ref, s.type, s.side, s.title, s.description, s.parent, s.hasSource, s.flagged, s.retracted, s.hidden]),
  };
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}
