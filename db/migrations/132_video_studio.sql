-- Video Studio (extension "videos"): Society Admins turn a debate into a narrated video.
-- Script review and final review are both human approvals; the system never approves or
-- publishes by itself. Versions never change once made: every edit makes a new one, and an
-- approval records a hash of exactly what was approved (design §4.5, §7.3).
-- v1 is for debates that aren't sealed (Public debates in Public Societies), so snapshots hold
-- text visitors can already read. Files live in storage/videos/<society>/<project>/.

CREATE TABLE IF NOT EXISTS video_settings (
    customer_id      INT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
    voice            TEXT NOT NULL DEFAULT 'bf_isabella',
    target_seconds   INT  NOT NULL DEFAULT 210,
    visibility       TEXT NOT NULL DEFAULT 'members' CHECK (visibility IN ('public', 'members')),
    approvers        INT  NOT NULL DEFAULT 1 CHECK (approvers IN (1, 2)),   -- Society Admins who must approve each stage
    pronounce        JSONB NOT NULL DEFAULT '[]',                           -- [{word, say}], the Society's own fixes
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS video_projects (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id      INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    debate_id        UUID NOT NULL REFERENCES statements(id) ON DELETE CASCADE,
    type             TEXT NOT NULL DEFAULT 'debate' CHECK (type IN ('debate')),
    title            TEXT NOT NULL,
    status           TEXT NOT NULL DEFAULT 'snapshotting' CHECK (status IN (
                       'snapshotting', 'scripting', 'script_review', 'rendering', 'final_review',
                       'approved', 'published', 'unpublished', 'failed', 'cancelled')),
    settings         JSONB NOT NULL DEFAULT '{}',          -- voice, targetSeconds, firstSide, visibility
    failure          TEXT,                                  -- a readable reason, while failed
    failed_stage     TEXT,                                  -- 'script' or 'render': what Retry runs again
    share_token      TEXT UNIQUE,                           -- the published link (/v/<token>)
    visibility       TEXT CHECK (visibility IN ('public', 'members')),
    published_version UUID,
    published_at     TIMESTAMPTZ,
    published_by     UUID REFERENCES users(id) ON DELETE SET NULL,
    out_of_date_at   TIMESTAMPTZ,                           -- the debate has changed since the snapshot (a marker, not a state)
    alerts           JSONB NOT NULL DEFAULT '[]',           -- [{ref, what, at}] featured statements retracted, hidden or flagged since
    checked_at       TIMESTAMPTZ,                           -- last lifecycle check
    created_by       UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS video_projects_society ON video_projects (customer_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS video_projects_debate ON video_projects (debate_id);

CREATE TABLE IF NOT EXISTS video_snapshots (
    id               UUID PRIMARY KEY,                      -- the snapshot's own id (lib/video/snapshot.ts)
    project_id       UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
    data             JSONB NOT NULL,
    hash             TEXT NOT NULL,
    captured_at      TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS video_snapshots_project ON video_snapshots (project_id, captured_at DESC);

CREATE TABLE IF NOT EXISTS video_versions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id       UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
    number           INT  NOT NULL,
    snapshot_id      UUID NOT NULL REFERENCES video_snapshots(id) ON DELETE CASCADE,
    manifest         JSONB NOT NULL,
    manifest_hash    TEXT NOT NULL,
    template_version TEXT NOT NULL,
    reason           TEXT NOT NULL,                         -- 'Script written by AI', 'Edited', 'Scene rewritten'…
    notes            JSONB NOT NULL DEFAULT '[]',
    ai               JSONB,                                 -- model and tokens, when AI wrote it
    created_by       UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (project_id, number)
);

-- Versions never change: an edit is a new version. (Only created_by may change, when the
-- person's account is deleted.)
CREATE OR REPLACE FUNCTION video_versions_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.id, NEW.project_id, NEW.number, NEW.snapshot_id, NEW.manifest, NEW.manifest_hash, NEW.template_version, NEW.reason, NEW.notes, NEW.ai, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.project_id, OLD.number, OLD.snapshot_id, OLD.manifest, OLD.manifest_hash, OLD.template_version, OLD.reason, OLD.notes, OLD.ai, OLD.created_at) THEN
    RAISE EXCEPTION 'video versions cannot be changed; save a new version instead';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS video_versions_frozen ON video_versions;
CREATE TRIGGER video_versions_frozen BEFORE UPDATE ON video_versions FOR EACH ROW EXECUTE FUNCTION video_versions_frozen();

CREATE TABLE IF NOT EXISTS video_review_items (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id       UUID NOT NULL REFERENCES video_versions(id) ON DELETE CASCADE,
    origin           TEXT NOT NULL CHECK (origin IN ('check', 'ai', 'render')),
    severity         TEXT NOT NULL CHECK (severity IN ('blocking', 'advisory')),
    code             TEXT NOT NULL,
    scene            TEXT,
    line             TEXT,
    source           TEXT,
    reason           TEXT NOT NULL,
    fix              TEXT,
    accepted_reason  TEXT,                                  -- advisory only: why it was accepted
    accepted_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    accepted_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS video_review_items_version ON video_review_items (version_id);

CREATE TABLE IF NOT EXISTS video_approvals (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id       UUID NOT NULL REFERENCES video_versions(id) ON DELETE CASCADE,
    stage            TEXT NOT NULL CHECK (stage IN ('script', 'final')),
    approved_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    content_hash     TEXT NOT NULL,                         -- script: the manifest's hash; final: the video file's
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at       TIMESTAMPTZ,                           -- changes requested afterwards
    UNIQUE (version_id, stage, approved_by)
);

CREATE TABLE IF NOT EXISTS video_jobs (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id       UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
    version_id       UUID REFERENCES video_versions(id) ON DELETE CASCADE,
    kind             TEXT NOT NULL CHECK (kind IN ('script', 'render')),
    idempotency_key  TEXT NOT NULL UNIQUE,                  -- the same request never makes a second job
    status           TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed', 'cancelled')),
    attempts         INT  NOT NULL DEFAULT 0,
    progress         JSONB NOT NULL DEFAULT '{}',           -- {step, pct}
    error            TEXT,
    cost             JSONB,                                 -- AI tokens and US$, run time, engine versions
    cancel_requested BOOLEAN NOT NULL DEFAULT false,
    worker           TEXT,
    heartbeat_at     TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at       TIMESTAMPTZ,
    finished_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS video_jobs_queue ON video_jobs (status, kind, created_at);
CREATE INDEX IF NOT EXISTS video_jobs_project ON video_jobs (project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS video_assets (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id       UUID NOT NULL REFERENCES video_versions(id) ON DELETE CASCADE,
    kind             TEXT NOT NULL CHECK (kind IN ('video', 'captions', 'transcript', 'poster', 'report')),
    storage_key      TEXT NOT NULL,                         -- relative to storage/videos
    checksum         TEXT NOT NULL,                         -- sha256
    bytes            BIGINT NOT NULL,
    seconds          REAL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (version_id, kind)
);

-- What happened to each video, for its history
CREATE TABLE IF NOT EXISTS video_log (
    id               BIGSERIAL PRIMARY KEY,
    project_id       UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
    version_number   INT,
    action           TEXT NOT NULL,
    detail           TEXT,
    by_user          UUID REFERENCES users(id) ON DELETE SET NULL,
    at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS video_log_project ON video_log (project_id, at DESC);
