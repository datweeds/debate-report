-- Document collaboration: check-out / check-in, and an archive of earlier versions.
-- A member checks a file or note out (only one person at a time), then checks a new
-- version in. The copy it replaces moves to document_versions with who made it and
-- when it was archived. Any version can be viewed, downloaded or restored.
-- Not for sealed (end-to-end encrypted) folders: their versions would need
-- re-encrypting in a browser whenever a folder is sealed or unsealed.

ALTER TABLE documents ADD COLUMN IF NOT EXISTS version        INTEGER     NOT NULL DEFAULT 1;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS updated_by     UUID        REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS checked_out_by UUID        REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS checked_out_at TIMESTAMPTZ;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS checked_in_by  UUID        REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS checked_in_at  TIMESTAMPTZ;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS version_note   TEXT;        -- what changed in the current version (Society key)

CREATE TABLE IF NOT EXISTS document_versions (
    id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id  UUID        NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    customer_id  INTEGER     NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    version      INTEGER     NOT NULL,
    kind         TEXT        NOT NULL CHECK (kind IN ('file', 'note')),
    title        TEXT,        -- Society key, as on documents
    file_name    TEXT,        -- Society key
    stored_name  TEXT,        -- files: its own copy on disk
    mime_type    TEXT,
    size_bytes   BIGINT,
    body         TEXT,        -- notes: Society key
    note         TEXT,        -- what changed in this version (Society key)
    created_by   UUID        REFERENCES users(id) ON DELETE SET NULL,   -- who made this version
    created_at   TIMESTAMPTZ NOT NULL,                                  -- when it became the current version
    archived_by  UUID        REFERENCES users(id) ON DELETE SET NULL,   -- who replaced it
    archived_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (document_id, version)
);
CREATE INDEX IF NOT EXISTS idx_document_versions_doc ON document_versions (document_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_document_versions_customer ON document_versions (customer_id);
