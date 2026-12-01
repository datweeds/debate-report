-- Event tags: a Society's own set, managed by its Society Admins. Every event has at least one.
CREATE TABLE IF NOT EXISTS society_event_tags (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id INTEGER     NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    name        TEXT        NOT NULL,   -- encrypted at rest in private Societies (lib/societyCrypto)
    color       TEXT        NOT NULL DEFAULT '#3b82f6',
    sort_order  INTEGER     NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_society_event_tags ON society_event_tags (customer_id, sort_order);

CREATE TABLE IF NOT EXISTS society_event_tag_links (
    event_id UUID NOT NULL REFERENCES society_events(id) ON DELETE CASCADE,
    tag_id   UUID NOT NULL REFERENCES society_event_tags(id) ON DELETE CASCADE,
    PRIMARY KEY (event_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_society_event_tag_links_tag ON society_event_tag_links (tag_id);
