import pool from './db';

// Put these topics (in this order) in a draft issue, releasing any it no longer
// includes. A topic already in another issue is skipped: it can't go out twice.
export async function setIssueTopics(issueId: string, topicIds: unknown[], modes?: unknown): Promise<{ skipped: number }> {
  const modeOf = (id: string) => {
    const m = modes && typeof modes === 'object' ? (modes as Record<string, unknown>)[id] : undefined;
    return m === 'summary' || m === 'full' ? m : null;
  };
  const ids = topicIds.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`UPDATE newsletter_topics SET issue_id = NULL, position = 0 WHERE issue_id = $1 AND NOT (id = ANY($2::uuid[]))`, [issueId, ids]);
    let skipped = 0;
    for (const [n, id] of ids.entries()) {
      const { rowCount } = await client.query(
        `UPDATE newsletter_topics SET issue_id = $1, position = $3, email_mode = COALESCE($4, email_mode), updated_at = now() WHERE id = $2 AND (issue_id IS NULL OR issue_id = $1)`,
        [issueId, id, n, modeOf(id)]);
      if (!rowCount) skipped++;
    }
    await client.query('COMMIT');
    return { skipped };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
