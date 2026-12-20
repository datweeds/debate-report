-- Document tags: each Society's own set (a name and a colour), managed by its Society
-- Admins. Members put them on documents, notes and links, and filter the folder list
-- by them. Sealed documents can't have tags (the server would see them).
CREATE TABLE IF NOT EXISTS society_doc_tags (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id INTEGER     NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    name        TEXT        NOT NULL,   -- encrypted at rest in private Societies (lib/societyCrypto)
    color       TEXT        NOT NULL DEFAULT '#3b82f6',
    sort_order  INTEGER     NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_society_doc_tags ON society_doc_tags (customer_id, sort_order);

CREATE TABLE IF NOT EXISTS document_tag_links (
    document_id UUID        NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    tag_id      UUID        NOT NULL REFERENCES society_doc_tags(id) ON DELETE CASCADE,
    tagged_by   UUID        REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (document_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_document_tag_links_tag ON document_tag_links (tag_id);
