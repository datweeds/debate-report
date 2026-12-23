import { aiUpgradeRefusal } from '@/lib/plans';
import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSession } from '@/lib/auth';
import { aiComplete, AiUnavailable } from '@/lib/ai/gateway';
import { isSocietyModerator } from '@/lib/roles';
import { getDebateAccess, statementAccess } from '@/lib/debateAccess';
import { openDeep } from '@/lib/societyCrypto';
import { societyContentAccess } from '@/lib/societies';
import { gatherSources, sourcesPrompt, SourceError, type ArgueSource } from '@/lib/argueSources';
import { AI_OFF, debateE2E, openDebateJson, sealDebateJson } from '@/lib/debateCrypto';

export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

const QUOTA: Record<string, number> = { debater: 10, moderator: 50, sysadmin: 50 };

// ── GET — latest session for this statement ───────────────────────────────────

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  const access = await statementAccess(session, id);
  if (!access?.viewable) return NextResponse.json({ error: 'Statement not found' }, { status: 404 });
  if (await debateE2E(access.resolutionId)) return NextResponse.json({ error: AI_OFF }, { status: 409 });

  const { rows: [row] } = await pool.query(
    `SELECT id, results, created_at
     FROM ai_arg_sessions
     WHERE user_id = $1 AND statement_id = $2
     ORDER BY created_at DESC LIMIT 1`,
    [session.sub, id],
  );

  const { rows: [usage] } = await pool.query(
    `SELECT COUNT(*)::int AS used
     FROM ai_arg_usage
     WHERE user_id = $1 AND created_at >= date_trunc('month', NOW())`,
    [session.sub],
  );

  if (row) row.results = await openDebateJson(row.results);

  const tier   = session.tier as string;
  const quota  = QUOTA[tier] ?? 0;
  const used   = usage?.used ?? 0;

  return NextResponse.json({
    session: row ?? null,
    quota,
    used,
    remaining: Math.max(0, quota - used),
  });
}

// ── POST — generate arguments ─────────────────────────────────────────────────

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });

  const tier = session.tier as string;
  if (!QUOTA[tier]) {
    return NextResponse.json({ error: 'Debater or Moderator tier required' }, { status: 403 });
  }

  // Quota check
  const { rows: [usage] } = await pool.query(
    `SELECT COUNT(*)::int AS used
     FROM ai_arg_usage
     WHERE user_id = $1 AND created_at >= date_trunc('month', NOW())`,
    [session.sub],
  );
  const used  = usage?.used ?? 0;
  const quota = QUOTA[tier];
  if (used >= quota) {
    return NextResponse.json({ error: `Monthly quota of ${quota} reached` }, { status: 429 });
  }

  // Fetch statement + resolution
  const { rows: [stmt] } = await pool.query(
    `SELECT s.id, s.stat_type, s.stat_title, s.stat_description, s.stat_direction,
            s.resolution_id,
            r.stat_title AS res_title, r.stat_description AS res_desc,
            d.id AS debate_id, d.customer_id, d.created_by, d.debate_visibility
     FROM statements s
     LEFT JOIN statements r ON r.id = s.resolution_id
     JOIN statements d ON d.id = COALESCE(s.resolution_id, s.id)
     WHERE s.id = $1`,
    [id],
  );
  if (!stmt) return NextResponse.json({ error: 'Statement not found' }, { status: 404 });

  // Only for people who can open the debate; private text is decrypted here and
  // goes only to the AI the debate's Society has chosen (or none)
  const access = await getDebateAccess(session, {
    id: stmt.debate_id, customer_id: stmt.customer_id, created_by: stmt.created_by, debate_visibility: stmt.debate_visibility,
  });
  if (!access.viewable) return NextResponse.json({ error: 'Statement not found' }, { status: 404 });
  if (await debateE2E(stmt.debate_id)) return NextResponse.json({ error: AI_OFF }, { status: 409 });
  await openDeep(stmt);

  // Optional source material (web pages, files, pasted text), and whether to use only that
  let sources: ArgueSource[] = [];
  let onlySources = false;
  if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: 'Couldn’t read the material sent' }, { status: 400 });
    onlySources = form.get('mode') === 'only';
    // Documents from the debate's Society: only for its members and guests, as in the Documents section
    const docIds = form.getAll('docs').map(String).filter(Boolean);
    if (docIds.length) {
      const a = stmt.customer_id ? await societyContentAccess(req, String(stmt.customer_id)) : null;
      if (!a || a.publicOnly || !(a.isMember || a.isGuest)) return NextResponse.json({ error: 'Only members of this debate’s Society can use its Documents' }, { status: 403 });
    }
    try {
      sources = await gatherSources({
        urls: form.getAll('urls').map(String),
        files: form.getAll('files').filter((f): f is File => typeof f !== 'string'),
        text: String(form.get('text') ?? '').slice(0, 60_000),
        docIds: docIds,
        societyId: stmt.customer_id ?? null,
      });
    } catch (e) {
      if (e instanceof SourceError) return NextResponse.json({ error: e.message }, { status: 400 });
      console.error('Argue sources error:', e);
      return NextResponse.json({ error: 'Couldn’t read the source material' }, { status: 400 });
    }
    if (onlySources && !sources.length) return NextResponse.json({ error: 'Add a web address, a file or some text to use only your material' }, { status: 400 });
  }
  const src = sources.length ? sourcesPrompt(sources, onlySources) : null;

  const isResolution = !stmt.resolution_id;
  const resTitle     = isResolution ? stmt.stat_title : (stmt.res_title ?? '');
  const resDesc      = isResolution ? stmt.stat_description : (stmt.res_desc ?? '');
  const stmtTitle    = stmt.stat_title;
  const stmtDesc     = stmt.stat_description ?? '';
  const direction    = stmt.stat_direction ? `Direction: ${stmt.stat_direction} the resolution` : '';
  const resolutionId = stmt.resolution_id ?? id;

  const prompt = `You are an expert debate analyst and argumentation researcher. Analyse the following statement within the context of a debate resolution and generate well-grounded arguments. Prioritise empirical evidence, academic research, and established principles over opinions.

**Resolution:** ${resTitle}
${resDesc ? resDesc : ''}

**Statement under analysis:** ${stmtTitle}
${stmtDesc ? stmtDesc : ''}
${direction}
${src ? src.material : ''}
Generate a structured argument analysis. Return ONLY valid JSON — no preamble, no markdown fences:

{
  "for": [
    {
      "claim": "A specific, falsifiable claim that supports the statement (1-2 sentences)",
      "claim_desc": "2-3 sentences expanding on this claim with context and nuance",
      "evidence": "The specific evidence, study, data point, or established principle (1 sentence)",
      "evidence_desc": "2-3 sentences describing the evidence source and what it demonstrates",
      "warrant": "Why this evidence supports the claim in this debate context (1 sentence)",
      "warrant_desc": "2-3 sentences explaining the logical link between evidence and claim",
      "strength": 8,
      "strength_label": "Strong"
    }
  ],
  "against": [
    { ...same structure... }
  ],
  "rebuttals": [
    {
      "rebuts": "Claim 6",
      "claim": "A specific, falsifiable counter-argument that undermines the referenced Against claim (1-2 sentences)",
      "claim_desc": "2-3 sentences expanding on this rebuttal with context and nuance",
      "evidence": "The specific evidence, study, data point, or established principle (1 sentence)",
      "evidence_desc": "2-3 sentences describing the evidence source and what it demonstrates",
      "warrant": "Why this evidence supports the rebuttal in this debate context (1 sentence)",
      "warrant_desc": "2-3 sentences explaining the logical link between evidence and rebuttal",
      "strength": 8,
      "strength_label": "Strong"
    }
  ]
}

Rules:
- Provide up to 4 arguments in "for" (supporting the statement) — these are claims 1 through 4
- Provide up to 4 arguments in "against" (opposing the statement) — these are claims 5 through 8
- Provide up to 2 "rebuttals" — powerful counter-arguments that each undermine one specific Against claim
- For each rebuttal, set "rebuts" to the claim it targets, e.g. "Claim 5" or "Claim 7"
- Rate strength 1-10: 1-3 = Weak, 4-6 = Moderate, 7-8 = Strong, 9-10 = Very Strong
- Rank arguments from strongest to weakest within each group
${src ? src.rules + '\n' : ''}- Return ONLY valid JSON`;

  let results: object;
  try {
    // The Society's chosen AI (new.vote's, its own, or none)
    const { text } = await aiComplete({
      task: 'debate.argue', tier: 'standard', societyId: stmt.customer_id ?? null,
      // On Team and Network plans; a Sys Admin may use it in any Society they run
      planExempt: !!session.isSysAdmin && await isSocietyModerator(session, stmt.customer_id ?? null),
      system: 'You are an expert debate analyst. Reply with JSON only.', user: prompt, maxTokens: 8000,
    });
    // Extract JSON object — strip any markdown fences and leading/trailing text
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error('Argue: no JSON in response', { length: text.length });
      throw new Error('No JSON object in response');
    }
    results = JSON.parse(jsonMatch[0]);
    // Keep what the arguments were drawn from, for showing alongside them
    if (sources.length) results = { ...results, sources: sources.map(s => ({ label: s.label, name: s.name, truncated: s.truncated })), only_sources: onlySources };
  } catch (err) {
    if (err instanceof AiUnavailable) {
      return err.upgrade ? aiUpgradeRefusal(err.message, stmt.customer_id ?? null, session.sub) : NextResponse.json({ error: `AI isn’t available for this Society: ${err.message}` }, { status: 503 });
    }
    console.error('AI argue error:', err);
    return NextResponse.json({ error: 'AI generation failed' }, { status: 500 });
  }

  // Save session + log usage in a transaction
  const client2 = await pool.connect();
  let newSession: { id: string; results: object };
  try {
    await client2.query('BEGIN');
    const { rows: [sess] } = await client2.query(
      `INSERT INTO ai_arg_sessions (user_id, statement_id, resolution_id, results)
       VALUES ($1, $2, $3, $4::jsonb)
       RETURNING id`,
      [session.sub, id, resolutionId, await sealDebateJson(resolutionId, results)],
    );
    sess.results = results;
    await client2.query(
      'INSERT INTO ai_arg_usage (user_id, statement_id) VALUES ($1, $2)',
      [session.sub, id],
    );
    await client2.query('COMMIT');
    newSession = sess;
  } catch (err) {
    await client2.query('ROLLBACK');
    console.error('Session save error:', err);
    return NextResponse.json({ error: 'Failed to save session' }, { status: 500 });
  } finally {
    client2.release();
  }

  return NextResponse.json({
    session:   newSession,
    quota,
    used:      used + 1,
    remaining: Math.max(0, quota - used - 1),
  });
}
