-- AI Argument Generator runs in the background: the request returns at once and the page
-- checks back, so a slow generation is never cut off by a proxy timeout or by leaving the page.
CREATE TABLE IF NOT EXISTS ai_arg_jobs (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL,
    statement_id  UUID NOT NULL REFERENCES statements(id) ON DELETE CASCADE,
    status        TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'failed')),
    failure       JSONB,                         -- { error, upgrade?, canUpgrade? }, sealed like the results
    session_id    UUID,
    started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at   TIMESTAMPTZ
);
-- One generation at a time per person and statement
CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_arg_jobs_running ON ai_arg_jobs (user_id, statement_id) WHERE status = 'running';
CREATE INDEX IF NOT EXISTS idx_ai_arg_jobs_user ON ai_arg_jobs (user_id, statement_id, started_at DESC);
