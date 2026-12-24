import { aiUpgradeRefusal } from '@/lib/plans';
import { NextRequest, NextResponse, after } from 'next/server';
import pool from '@/lib/db';
import { getSession } from '@/lib/auth';
import { aiComplete, AiUnavailable } from '@/lib/ai/gateway';
import { isSocietyModerator } from '@/lib/roles';
import { getDebateAccess, statementAccess } from '@/lib/debateAccess';
import { openDeep } from '@/lib/societyCrypto';
import { societyContentAccess } from '@/lib/societies';
import { gatherSources, sourcesPrompt, SourceError, MAX_DOCS, MAX_FILES, MAX_URLS, type ArgueSource } from '@/lib/argueSources';
import { AI_OFF, debateE2E, openDebateJson, sealDebateJson } from '@/lib/debateCrypto';
import { argueAi, linkToHistory, loadHistory } from '@/lib/argueHistory';

export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

const QUOTA: Record<string, number> = { debater: 10, moderator: 50, sysadmin: 50 };
// Room for the AI's reply: a full set of arguments has reached 7,400 tokens, so 8,000 cut some short
const MAX_OUT = 16_000;

// A generation still "running" after this long was stopped (a restart): it no longer blocks or counts
const STOPPED = 'It stopped before finishing (the site was restarted): please try again';
async function clearStopped(userId: string) {
  await pool.query(
    `UPDATE ai_arg_jobs SET status = 'failed', finished_at = NOW(), failure = $2::jsonb
     WHERE user_id = $1 AND status = 'running' AND started_at < NOW() - INTERVAL '10 minutes'`,
    [userId, JSON.stringify({ error: STOPPED })]);
}

// ── GET — this statement's sets (newest first), and what a generation costs ───

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  const access = await statementAccess(session, id);
  if (!access?.viewable) return NextResponse.json({ error: 'Statement not found' }, { status: 404 });
  if (await debateE2E(access.resolutionId)) return NextResponse.json({ error: AI_OFF }, { status: 409 });

  const history = await loadHistory(session.sub, id);
  const row = history[0];
  const { rows: [deb] } = await pool.query('SELECT customer_id FROM statements WHERE id = $1', [access.resolutionId ?? id]);
  const societyId: number | null = deb?.customer_id ?? null;
  const ai = await argueAi(societyId, !!session.isSysAdmin && await isSocietyModerator(session, societyId))
    .catch(err => { console.error('Argue cost error:', err); return null; });

  const { rows: [usage] } = await pool.query(
    `SELECT COUNT(*)::int AS used
     FROM ai_arg_usage
     WHERE user_id = $1 AND created_at >= date_trunc('month', NOW())`,
    [session.sub],
  );

  // A generation still running for this statement, or the last one failing (within the hour)
  await clearStopped(session.sub);
  const { rows: [job] } = await pool.query(
    `SELECT id, status, failure, started_at, finished_at FROM ai_arg_jobs
     WHERE user_id = $1 AND statement_id = $2 ORDER BY started_at DESC LIMIT 1`, [session.sub, id]);
  const running = job?.status === 'running' ? { id: job.id, started_at: job.started_at } : null;
  const failure = job?.status === 'failed' && job.failure && new Date(job.finished_at).getTime() > Date.now() - 3_600_000
    && (!row || new Date(job.finished_at) > new Date(row.created_at)) ? await openDebateJson(job.failure) : null;

  const tier   = session.tier as string;
  const quota  = QUOTA[tier] ?? 0;
  const used   = usage?.used ?? 0;

  return NextResponse.json({
    session: row ?? null,
    history,
    ai,
    running,
    failure,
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

  // Optional source material (web pages, files, pasted text, Documents), and whether to use only
  // that. Taken from the request now; fetched and read in the background with the generation.
  let material: { urls: string[]; files: File[]; text: string; docIds: string[] } | null = null;
  let onlySources = false;
  if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: 'Couldn’t read the material sent' }, { status: 400 });
    onlySources = form.get('mode') === 'only';
    const m = {
      urls: form.getAll('urls').map(u => String(u).trim()).filter(Boolean),
      files: form.getAll('files').filter((f): f is File => typeof f !== 'string'),
      text: String(form.get('text') ?? '').slice(0, 60_000),
      docIds: [...new Set(form.getAll('docs').map(String).filter(Boolean))],
    };
    if (m.urls.length > MAX_URLS) return NextResponse.json({ error: `Up to ${MAX_URLS} web addresses` }, { status: 400 });
    if (m.files.length > MAX_FILES) return NextResponse.json({ error: `Up to ${MAX_FILES} files` }, { status: 400 });
    if (m.docIds.length > MAX_DOCS) return NextResponse.json({ error: `Up to ${MAX_DOCS} documents from Documents` }, { status: 400 });
    // Documents from the debate's Society: only for its members and guests, as in the Documents section
    if (m.docIds.length) {
      const a = stmt.customer_id ? await societyContentAccess(req, String(stmt.customer_id)) : null;
      if (!a || a.publicOnly || !(a.isMember || a.isGuest)) return NextResponse.json({ error: 'Only members of this debate’s Society can use its Documents' }, { status: 403 });
    }
    const any = m.urls.length || m.files.length || m.text.trim() || m.docIds.length;
    if (onlySources && !any) return NextResponse.json({ error: 'Add a web address, a file or some text to use only your material' }, { status: 400 });
    if (any) material = m;
  }

  // One at a time per statement, and generations still running count towards the quota
  await clearStopped(session.sub);
  await pool.query(`DELETE FROM ai_arg_jobs WHERE user_id = $1 AND started_at < NOW() - INTERVAL '30 days'`, [session.sub]);
  const { rows: [inFlight] } = await pool.query(`SELECT COUNT(*)::int AS n FROM ai_arg_jobs WHERE user_id = $1 AND status = 'running'`, [session.sub]);
  if (used + (inFlight?.n ?? 0) >= quota) {
    return NextResponse.json({ error: `Monthly quota of ${quota} reached (counting generations still running)` }, { status: 429 });
  }
  const { rows: [job] } = await pool.query(
    `INSERT INTO ai_arg_jobs (user_id, statement_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id, started_at`,
    [session.sub, id]);
  if (!job) return NextResponse.json({ error: 'Already generating arguments for this statement: they’ll appear here when ready', running: true }, { status: 409 });

  // The work carries on after this reply, so leaving the page or a slow AI can't lose it
  after(() => runJob({ jobId: job.id, session, id, stmt, material, onlySources }));
  return NextResponse.json({
    running: { id: job.id, started_at: job.started_at },
    quota, used, remaining: Math.max(0, quota - used - 1),
  }, { status: 202 });
}

// The AI's JSON reply. If it was cut off part-way (it ran out of room), keep every complete
// argument before the cut rather than losing the lot, and say it's partial.
function parseArgs(text: string): { results: Record<string, unknown>; partial: boolean } {
  const t = text.replace(/^\s*```(?:json)?\s*/i, '');
  const start = t.indexOf('{');
  if (start < 0) throw new Error('No JSON object in response');
  const end = t.lastIndexOf('}');
  let parsed: Record<string, unknown> | null = null, partial = false;
  if (end > start) { try { parsed = JSON.parse(t.slice(start, end + 1)); } catch { /* cut off: salvage below */ } }
  if (!parsed) {
    // Walk the text, remembering the last point where an argument or a whole list closed
    const stack: string[] = [];
    let inStr = false, esc = false, cut = -1, cutStack: string[] = [];
    for (let i = start; i < t.length; i++) {
      const c = t[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{' || c === '[') stack.push(c);
      else if (c === '}' || c === ']') {
        stack.pop();
        if ((c === '}' && stack.length === 2 && stack[1] === '[') || (c === ']' && stack.length === 1)) { cut = i + 1; cutStack = [...stack]; }
      }
    }
    if (cut < 0) throw new Error('Unreadable JSON in response');
    parsed = JSON.parse(t.slice(start, cut) + cutStack.reverse().map(b => (b === '{' ? '}' : ']')).join(''));
    partial = true;
  }
  const results = parsed as Record<string, unknown>;
  for (const k of ['for', 'against', 'rebuttals']) if (!Array.isArray(results[k])) results[k] = [];
  return { results, partial };
}

type JobInput = {
  jobId: string;
  session: NonNullable<Awaited<ReturnType<typeof getSession>>>;
  id: string;
  stmt: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  material: { urls: string[]; files: File[]; text: string; docIds: string[] } | null;
  onlySources: boolean;
};

async function runJob({ jobId, session, id, stmt, material, onlySources }: JobInput) {
  const resolutionId = stmt.resolution_id ?? id;
  // On Team and Network plans; a Sys Admin may use it in any Society they run
  const planExempt = !!session.isSysAdmin && await isSocietyModerator(session, stmt.customer_id ?? null);
  const fail = async (failure: Record<string, unknown>) => {
    await pool.query(`UPDATE ai_arg_jobs SET status = 'failed', finished_at = NOW(), failure = $2::jsonb WHERE id = $1`,
      [jobId, await sealDebateJson(resolutionId, failure)]).catch(e => console.error('Argue job update error:', e));
  };
  try {
    let sources: ArgueSource[] = [];
    if (material) {
      try {
        sources = await gatherSources({ ...material, societyId: stmt.customer_id ?? null });
      } catch (e) {
        if (!(e instanceof SourceError)) console.error('Argue sources error:', e);
        return await fail({ error: e instanceof SourceError ? e.message : 'Couldn’t read the source material' });
      }
    }
    const src = sources.length ? sourcesPrompt(sources, onlySources) : null;

    const isResolution = !stmt.resolution_id;
    const resTitle     = isResolution ? stmt.stat_title : (stmt.res_title ?? '');
    const resDesc      = isResolution ? stmt.stat_description : (stmt.res_desc ?? '');
    const stmtTitle    = stmt.stat_title;
    const stmtDesc     = stmt.stat_description ?? '';
    const direction    = stmt.stat_direction ? `Direction: ${stmt.stat_direction} the resolution` : '';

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
- Every rebuttal MUST set "rebuts" to the one Against claim it answers, by number: "Claim 5" to "Claim 8". Never leave it out
- Rate strength 1-10: 1-3 = Weak, 4-6 = Moderate, 7-8 = Strong, 9-10 = Very Strong
- Rank arguments from strongest to weakest within each group
${src ? src.rules + '\n' : ''}- Return ONLY valid JSON`;

    let results: object;
    try {
      // The Society's chosen AI (new.vote's, its own, or none)
      const { text, tokensOut } = await aiComplete({
        task: 'debate.argue', tier: 'standard', societyId: stmt.customer_id ?? null, planExempt,
        system: 'You are an expert debate analyst. Reply with JSON only.', user: prompt, maxTokens: MAX_OUT,
      });
      const parsed = parseArgs(text);
      results = parsed.results;
      if (parsed.partial) {
        console.warn('Argue: reply cut short, kept the complete arguments', { tokensOut });
        results = { ...results, partial: true };
      }
      // Keep what the arguments were drawn from, for showing alongside them
      if (sources.length) results = { ...results, sources: sources.map(s => ({ label: s.label, name: s.name, truncated: s.truncated })), only_sources: onlySources };
    } catch (err) {
      if (err instanceof AiUnavailable) {
        if (err.upgrade) return await fail(await (await aiUpgradeRefusal(err.message, stmt.customer_id ?? null, session.sub)).json());
        return await fail({ error: `AI isn’t available for this Society: ${err.message}` });
      }
      console.error('AI argue error:', err);
      return await fail({ error: 'AI generation failed: please try again' });
    }

    // Compare with the earlier sets, linking arguments that are essentially the same (never fatal)
    results = await linkToHistory(results as Parameters<typeof linkToHistory>[0], await loadHistory(session.sub, id),
      { societyId: stmt.customer_id ?? null, planExempt });

    // Save session, log usage and finish the job together
    const client2 = await pool.connect();
    try {
      await client2.query('BEGIN');
      const { rows: [sess] } = await client2.query(
        `INSERT INTO ai_arg_sessions (user_id, statement_id, resolution_id, results)
         VALUES ($1, $2, $3, $4::jsonb)
         RETURNING id`,
        [session.sub, id, resolutionId, await sealDebateJson(resolutionId, results)],
      );
      await client2.query('INSERT INTO ai_arg_usage (user_id, statement_id) VALUES ($1, $2)', [session.sub, id]);
      await client2.query(`UPDATE ai_arg_jobs SET status = 'done', finished_at = NOW(), session_id = $2 WHERE id = $1`, [jobId, sess.id]);
      await client2.query('COMMIT');
    } catch (err) {
      await client2.query('ROLLBACK');
      console.error('Session save error:', err);
      await fail({ error: 'The arguments couldn’t be saved: please try again' });
    } finally {
      client2.release();
    }
  } catch (err) {
    console.error('Argue job error:', err);
    await fail({ error: 'AI generation failed: please try again' });
  }
}
