-- Video Studio: recorded narration. A Society Admin can narrate a video themselves instead of
-- using the generated voice: one take per scene (a video or a sound file, uploaded or recorded
-- in the browser). The take for each scene is kept with the video, not with a version; the
-- render job records exactly which takes it used (video_jobs.inputs), and the final approval
-- covers the finished file, takes and all.

CREATE TABLE IF NOT EXISTS video_takes (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id   UUID NOT NULL REFERENCES video_projects(id) ON DELETE CASCADE,
    scene_id     TEXT NOT NULL,
    text_hash    TEXT NOT NULL,          -- the scene's narration when it was recorded (or kept)
    storage_key  TEXT NOT NULL,          -- relative to storage/videos
    format       TEXT NOT NULL CHECK (format IN ('mov', 'matroska', 'wav', 'mp3', 'ogg', 'flac')),
    checksum     TEXT NOT NULL,          -- sha256
    bytes        BIGINT NOT NULL,
    seconds      REAL NOT NULL,
    has_video    BOOLEAN NOT NULL,
    width        INT,
    height       INT,
    uploaded_by  UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (project_id, scene_id)
);

-- What a job was made from, beyond its version (the takes, for recorded narration)
ALTER TABLE video_jobs ADD COLUMN IF NOT EXISTS inputs JSONB;
