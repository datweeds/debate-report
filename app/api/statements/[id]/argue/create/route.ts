import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSession } from '@/lib/auth';
import { AI_OFF, debateE2E, openDebateJson, sealDebate, sealDebateJson } from '@/lib/debateCrypto';
import { loadHistory } from '@/lib/argueHistory';

type Params = { params: Promise<{ id: string }> };

type ArgItem = {
  claim?: string; claim_desc?: string; claim_id?: string | null;
  evidence?: string; evidence_desc?: string; evidence_id?: string | null;
  rebuts?: string; family?: string;
  warrant?: string; warrant_desc?: string; warrant_id?: string | null;
};

type Results = {
  for:       ArgItem[];
  against:   ArgItem[];
  rebuttals: ArgItem[];
};

// item keys like "for-0-claim", "against-2-evidence", "rebuttal-1-warrant"
function parseKey(key: string): { group: 'for' | 'against' | 'rebuttal'; index: number; part: 'claim' | 'evidence' | 'warrant' } | null {
  const m = key.match(/^(for|against|rebuttal)-(\d+)-(claim|evidence|warrant)$/);
  if (!m) return null;
  return { group: m[1] as 'for' | 'against' | 'rebuttal', index: parseInt(m[2]), part: m[3] as 'claim' | 'evidence' | 'warrant' };
}

export async function POST(req: NextRequest, { params }: Params) {
  const { id: statementId } = await params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  const userId: string = session.sub;

  const body = await req.json();
  const { sessionId, items }: { sessionId: string; items: string[] } = body;

  if (!sessionId || !Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: 'Missing sessionId or items' }, { status: 400 });
  }

  // Load session
  const { rows: [sess] } = await pool.query(
    'SELECT id, results, statement_id, resolution_id FROM ai_arg_sessions WHERE id = $1 AND user_id = $2',
    [sessionId, userId],
  );
  if (!sess) return NextResponse.json({ error: 'Session not found' }, { status: 404 });

  const results = await openDebateJson<Results>(sess.results);
  const resolutionId: string = sess.resolution_id ?? statementId;
  if (await debateE2E(resolutionId)) return NextResponse.json({ error: AI_OFF }, { status: 409 });

  // Get statement type (to validate allowed children)
  const { rows: [stmt] } = await pool.query(
    'SELECT stat_type FROM statements WHERE id = $1',
    [statementId],
  );
  if (!stmt) return NextResponse.json({ error: 'Statement not found' }, { status: 404 });

  // Process items: claims first (For and Against before rebuttals, which attach to them), then evidence+warrants
  const claimKeys   = items.filter(k => k.endsWith('-claim')).sort((a, b) => Number(a.startsWith('rebuttal')) - Number(b.startsWith('rebuttal')));
  const nonClaimKeys = items.filter(k => !k.endsWith('-claim'));

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Created statement ID cache: key → created id
    const idCache = new Map<string, string>();

    async function createStmt(
      title: string, desc: string | undefined | null, type: string,
      direction: string | null, parentId: string,
    ): Promise<string> {
      const { rows: [created] } = await client.query(
        `INSERT INTO statements (stat_type, stat_title, stat_description, stat_direction, resolution_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [type, await sealDebate(resolutionId, title.trim(), client), await sealDebate(resolutionId, desc?.trim() || null, client),
         direction, resolutionId, userId],
      );
      await client.query(
        'INSERT INTO stat_relationships (stat_id_supported, stat_id_supported_by, created_by) VALUES ($1, $2, $3)',
        [parentId, created.id, userId],
      );
      return created.id;
    }

    function getGroup(group: 'for' | 'against' | 'rebuttal', index: number): ArgItem | null {
      if (group === 'for')       return results.for[index]       ?? null;
      if (group === 'against')   return results.against[index]   ?? null;
      if (group === 'rebuttal')  return results.rebuttals[index] ?? null;
      return null;
    }

    function setId(group: 'for' | 'against' | 'rebuttal', index: number, part: 'claim' | 'evidence' | 'warrant', newId: string) {
      const arr = group === 'for' ? results.for : group === 'against' ? results.against : results.rebuttals;
      if (arr[index]) (arr[index] as Record<string, string | null>)[`${part}_id`] = newId;
    }

    // The claim a rebuttal answers. The AI names it ("Claim 6": claims 1–4 are For, 5–8 Against);
    // when it doesn't, the Against claim sharing the most words with the rebuttal, if one clearly does.
    // That claim must already be in the debate: added now, earlier from this set, or an earlier
    // version of it (same family) added from another set.
    let others: Awaited<ReturnType<typeof loadHistory>> | null = null;
    async function inDebate(id: string | null | undefined) {
      if (!id) return null;
      const { rows: [s] } = await client.query(
        `SELECT id FROM statements WHERE id = $1 AND (resolution_id = $2 OR id = $2) AND stat_type = 'claim' AND retracted_at IS NULL`, [id, resolutionId]);
      return s ? id : null;
    }
    async function rebuttalTarget(item: ArgItem): Promise<string | null> {
      let group: 'for' | 'against' | null = null, ti = -1;
      const n = Number(/claim\s*(\d+)/i.exec(item.rebuts ?? '')?.[1]);
      if (n >= 1 && n <= results.for.length) { group = 'for'; ti = n - 1; }
      else if (n >= 5 && n - 5 < results.against.length) { group = 'against'; ti = n - 5; }
      if (!group) {
        const words = (t: string) => new Set(t.toLowerCase().match(/[a-z]{4,}/g) ?? []);
        const mine = words(`${item.claim ?? ''} ${item.claim_desc ?? ''}`);
        const scored = results.against.map((a, i) => {
          const w = words(`${a.claim ?? ''} ${a.claim_desc ?? ''}`);
          const shared = [...w].filter(x => mine.has(x)).length;
          return { i, score: shared / Math.max(1, Math.min(w.size, mine.size)) };
        }).sort((a, b) => b.score - a.score);
        if (scored[0] && scored[0].score >= 0.15 && scored[0].score >= (scored[1]?.score ?? 0) * 1.5) { group = 'against'; ti = scored[0].i; }
      }
      if (!group) return null;
      const t = getGroup(group, ti);
      const direct = await inDebate(idCache.get(`${group}-${ti}-claim`) ?? t?.claim_id);
      if (direct || !t?.family) return direct;
      others ??= await loadHistory(userId, statementId);
      for (const h of others) for (const g of ['for', 'against'] as const) {
        for (const o of (h.results[g] ?? []) as ArgItem[]) if (o.family === t.family) { const id = await inDebate(o.claim_id); if (id) return id; }
      }
      return null;
    }
    const unlinked: number[] = [];

    // Create claims first
    for (const key of claimKeys) {
      const parsed = parseKey(key);
      if (!parsed) continue;
      const { group, index, part } = parsed; // part === 'claim'
      const item = getGroup(group, index);
      if (!item?.claim) continue;

      // Skip if already created
      if (item.claim_id) { idCache.set(key, item.claim_id); continue; }

      const statType  = group === 'rebuttal' ? 'rebuttal' : 'claim';
      const direction = group === 'for' ? 'for' : group === 'against' ? 'against' : null;
      // A rebuttal answers one of the set's claims: attach it there, if that claim is in the debate
      let parentId = statementId;
      if (group === 'rebuttal') {
        const target = await rebuttalTarget(item);
        if (target) parentId = target;
        else unlinked.push(index + 1);
      }
      const newId = await createStmt(item.claim, item.claim_desc, statType, direction, parentId);
      setId(group, index, part, newId);
      idCache.set(`${group}-${index}-claim`, newId);
    }

    // Create warrants first (parented to their claim), then evidence (parented to warrant)
    const warrantKeys  = nonClaimKeys.filter(k => k.endsWith('-warrant'));
    const evidenceKeys = nonClaimKeys.filter(k => k.endsWith('-evidence'));

    for (const key of warrantKeys) {
      const parsed = parseKey(key);
      if (!parsed) continue;
      const { group, index } = parsed;
      const item = getGroup(group, index);
      if (!item?.warrant || item.warrant_id) continue;
      const claimKey = `${group}-${index}-claim`;
      const parentId = idCache.get(claimKey) ?? item.claim_id ?? statementId;
      const newId = await createStmt(item.warrant, item.warrant_desc, 'warrant', null, parentId);
      setId(group, index, 'warrant', newId);
      idCache.set(`${group}-${index}-warrant`, newId);
    }

    for (const key of evidenceKeys) {
      const parsed = parseKey(key);
      if (!parsed) continue;
      const { group, index } = parsed;
      const item = getGroup(group, index);
      if (!item?.evidence || item.evidence_id) continue;
      // Evidence is parented to warrant (if available), then claim, then statement
      const warrantKey = `${group}-${index}-warrant`;
      const claimKey   = `${group}-${index}-claim`;
      const parentId   = idCache.get(warrantKey) ?? item.warrant_id
                      ?? idCache.get(claimKey)   ?? item.claim_id
                      ?? statementId;
      const newId = await createStmt(item.evidence, item.evidence_desc, 'evidence', null, parentId);
      setId(group, index, 'evidence', newId);
    }

    // Update session with new IDs
    await client.query(
      'UPDATE ai_arg_sessions SET results = $1::jsonb, updated_at = NOW() WHERE id = $2',
      [await sealDebateJson(resolutionId, results), sessionId],
    );

    await client.query('COMMIT');
    return NextResponse.json({ results, ...(unlinked.length ? {
      notice: `Rebuttal ${unlinked.join(' and ')} answers a claim that isn’t in the debate yet, so it was added under ${stmt.stat_type === 'resolution' ? 'the resolution' : 'this statement'}. Add that claim first next time.`,
    } : {}) });

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Argue create error:', err);
    return NextResponse.json({ error: 'Failed to create statements' }, { status: 500 });
  } finally {
    client.release();
  }
}
