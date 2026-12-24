// The AI Argument Generator's history: every generated set is kept, and when a new set is made each
// argument is compared with the earlier ones. Versions that make essentially the same claim on the
// same evidence share a "family", so the page can show which arguments are new and every version
// of one to choose from. Also: what a generation costs, and how much AI credit is left.
import { randomUUID } from 'crypto';
import pool from '@/lib/db';
import { aiComplete, loadSocietyAi, ownSpentThisMonth, platformPrices } from '@/lib/ai/gateway';
import { aiUsedThisMonth, entitlementsFor, poolSocieties } from '@/lib/plans';
import { openDebateJson } from '@/lib/debateCrypto';

export const GROUPS = ['for', 'against', 'rebuttals'] as const;
export type Group = typeof GROUPS[number];
type Item = { claim?: string; evidence?: string; rebuts?: string; family?: string; [k: string]: unknown };
type Results = { [k in Group]?: Item[] } & { compared?: boolean | 'failed'; [k: string]: unknown };
export type HistorySession = { id: string; created_at: string; results: Results };

export const HISTORY_SETS = 30;          // sets kept on show (and compared against)
const COMPARE_FAMILIES = 60;             // earlier arguments a new set is compared with, most recent first

// An argument's family. Sets made before families existed: each argument is its own.
export const familyOf = (sid: string, g: Group, i: number, item: Item) =>
  typeof item.family === 'string' ? item.family : `${sid}:${g}:${i}`;

/** The user's sets for a statement, newest first. */
export async function loadHistory(userId: string, statementId: string, limit = HISTORY_SETS): Promise<HistorySession[]> {
  const { rows } = await pool.query(
    `SELECT id, results, created_at FROM ai_arg_sessions WHERE user_id = $1 AND statement_id = $2
     ORDER BY created_at DESC LIMIT $3`, [userId, statementId, limit]);
  for (const r of rows) r.results = await openDebateJson(r.results);
  return rows;
}

// The claim a rebuttal answers ("Claim 6" is the 2nd Against claim of its own set)
function targetOf(results: Results, item: Item): string {
  const n = parseInt(String(item.rebuts ?? '').replace(/\D+/g, ''));
  if (!n) return '';
  const t = n <= 4 ? results.for?.[n - 1] : results.against?.[n - 5];
  return t?.claim ?? '';
}

const clip = (s: unknown, n = 400) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const line = (id: string, item: Item, target: string) =>
  `${id}. Claim: ${clip(item.claim)}\n    Evidence: ${clip(item.evidence)}${target ? `\n    Rebutting: ${clip(target, 200)}` : ''}`;

/** Give every argument in a new set its family: an earlier one's when the AI judges it the same
 *  claim on the same evidence, otherwise a new one. If the comparison fails, they're all new and
 *  the set says so (compared: 'failed'). */
export async function linkToHistory(results: Results, history: HistorySession[],
  ai: { societyId: number | null; planExempt: boolean }): Promise<Results> {
  const out: Results = { ...results };
  for (const g of GROUPS) out[g] = (results[g] ?? []).map(it => ({ ...it, family: randomUUID() }));
  if (!history.length) return { ...out, compared: true };   // the first set: all new

  // The latest version of each earlier argument, most recently seen first
  const latest = new Map<string, { g: Group; item: Item; target: string }>();
  for (const s of [...history].reverse()) {       // oldest first, so later versions win
    for (const g of GROUPS) (s.results[g] ?? []).forEach((item, i) => {
      const f = familyOf(s.id, g, i, item);
      latest.delete(f);
      latest.set(f, { g, item, target: g === 'rebuttals' ? targetOf(s.results, item) : '' });
    });
  }
  const earlier = [...latest.entries()].reverse().slice(0, COMPARE_FAMILIES);
  if (!earlier.length) return { ...out, compared: true };

  const eIds = new Map<string, { family: string; g: Group }>();
  const nIds = new Map<string, { g: Group; i: number }>();
  const heads: Record<Group, string> = { for: 'FOR (supporting the statement)', against: 'AGAINST (opposing the statement)', rebuttals: 'REBUTTALS' };
  let e = 0, n = 0;
  const sections = GROUPS.map(g => {
    const olds = earlier.filter(([, v]) => v.g === g).map(([family, v]) => { const id = `E${++e}`; eIds.set(id, { family, g }); return line(id, v.item, v.target); });
    const news = (out[g] ?? []).map((item, i) => { const id = `N${++n}`; nIds.set(id, { g, i }); return line(id, item, g === 'rebuttals' ? targetOf(out, item) : ''); });
    if (!news.length) return '';
    return `## ${heads[g]}\nEarlier arguments:\n${olds.join('\n') || '(none)'}\nNew arguments:\n${news.join('\n')}`;
  }).filter(Boolean).join('\n\n');
  if (!n) return { ...out, compared: true };

  const prompt = `Below are debate arguments generated earlier (E…) and a newly generated set (N…) about the same statement, in groups.

For each new argument, find the earlier argument in the SAME group that is essentially the same argument: it makes the same point (even if worded differently) AND rests on the same evidence (the same study, data, source, example or principle). A related but different point, or the same point backed by different evidence, is NOT a match. Each earlier argument matches at most one new argument. If unsure, don't match.

${sections}

Return ONLY JSON, listing only the new arguments that match: {"matches":[{"new":"N1","earlier":"E3"}]}`;

  try {
    const { text } = await aiComplete({
      task: 'debate.argue_match', tier: 'light', societyId: ai.societyId, planExempt: ai.planExempt,
      system: 'You compare debate arguments. Reply with JSON only.', user: prompt, maxTokens: 1500,
    });
    const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    const matches: { new?: string; earlier?: string }[] = JSON.parse(json).matches ?? [];
    const used = new Set<string>();
    for (const m of Array.isArray(matches) ? matches : []) {
      const nw = nIds.get(String(m.new)), old = eIds.get(String(m.earlier));
      if (!nw || !old || old.g !== nw.g || used.has(old.family)) continue;
      used.add(old.family);
      (out[nw.g] as Item[])[nw.i].family = old.family;
    }
    return { ...out, compared: true };
  } catch (err) {
    console.warn('Argue: comparing with earlier sets failed', (err as Error).message);
    return { ...out, compared: 'failed' };
  }
}

// ── Cost and credit ───────────────────────────────────────────────────────────

export type ArgueAi = {
  mode: 'platform' | 'own' | 'off';
  estimate: number;          // US$ for one generation, from recent ones
  compare: number;           // US$ more for comparing with earlier sets
  sourcesMax: number;        // US$ more at most for source material
  left: number | null;       // US$ of credit left this month; null: no monthly limit
  limit: number | null;
  shared: number;            // Societies sharing the credit
  exempt: boolean;           // a Sys Admin, not held to the plan
};

export async function typical(task: string, fallback: { i: number; o: number }) {
  const { rows: [t] } = await pool.query(
    `SELECT avg(tokens_in)::float AS i, avg(tokens_out)::float AS o, count(*)::int AS n FROM (
       SELECT tokens_in, tokens_out FROM ai_calls WHERE task = $1 AND status = 'ok' ORDER BY created_at DESC LIMIT 20) x`, [task]);
  return t?.n ? { i: t.i, o: t.o } : fallback;
}

export async function argueAi(societyId: number | null, planExempt: boolean): Promise<ArgueAi> {
  const s = societyId ? await loadSocietyAi(societyId) : null;
  const [gen, cmp] = await Promise.all([
    typical('debate.argue', { i: 1_500, o: 6_500 }),
    typical('debate.argue_match', { i: 3_000, o: 150 }),
  ]);
  const base = { estimate: 0, compare: 0, sourcesMax: 0, left: null, limit: null, shared: 1, exempt: planExempt };
  if (s?.mode === 'off') return { ...base, mode: 'off' };
  const std = s?.mode === 'own' ? { i: s.standard_in_usd, o: s.standard_out_usd } : platformPrices('standard');
  const lt = s?.mode === 'own' ? { i: s.light_in_usd || s.standard_in_usd, o: s.light_out_usd || s.standard_out_usd } : platformPrices('light');
  const usd = (tok: { i: number; o: number }, p: { i: number; o: number }) => (tok.i * p.i + tok.o * p.o) / 1_000_000;
  const priced = {
    estimate: usd(gen, std), compare: usd(cmp, lt),
    sourcesMax: usd({ i: 25_000, o: 0 }, std),   // the most source text sent: 90,000 characters
  };
  if (s?.mode === 'own') {
    const limit = s.monthly_budget_usd;
    return { ...base, ...priced, mode: 'own', limit, left: limit == null ? null : Math.max(0, limit - await ownSpentThisMonth(s.customer_id)) };
  }
  if (societyId && !planExempt) {
    const e = await entitlementsFor(societyId);
    if (e.enforced) {
      const [used, ids] = await Promise.all([aiUsedThisMonth(societyId), poolSocieties(e.pool)]);
      return { ...base, ...priced, mode: 'platform', limit: e.limits.aiUsdMonth, left: Math.max(0, e.limits.aiUsdMonth - used), shared: ids.length };
    }
  }
  return { ...base, ...priced, mode: 'platform' };
}
