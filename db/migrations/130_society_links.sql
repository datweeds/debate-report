-- Linked Societies: a Society invites others to receive what it pushes; each one's admins
-- accept once (a "handshake"), after which the sender's admins push events, folders and
-- documents to it with no further approval. Links are one way (from sends, to receives).
-- A pushed item is a reference to the original, never a copy: the receiving Society sees it
-- read-only and always current, until it's unshared, deleted or the link ends.

CREATE TABLE IF NOT EXISTS society_links (
    id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    from_id       INTEGER     NOT NULL REFERENCES customers(id) ON DELETE CASCADE,   -- sends
    to_id         INTEGER     NOT NULL REFERENCES customers(id) ON DELETE CASCADE,   -- receives, once its admins accept
    status        TEXT        NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'active', 'rejected', 'lapsed', 'cancelled', 'ended')),
    requested_by  UUID        REFERENCES users(id) ON DELETE SET NULL,
    decided_by    UUID        REFERENCES users(id) ON DELETE SET NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decided_at    TIMESTAMPTZ,
    ended_at      TIMESTAMPTZ,
    ended_by      INTEGER,     -- the Society whose admin ended it
    CHECK (from_id <> to_id)
);
-- One live invitation or link from one Society to another
CREATE UNIQUE INDEX IF NOT EXISTS uq_society_links_live ON society_links (from_id, to_id) WHERE status IN ('pending', 'active');
CREATE INDEX IF NOT EXISTS idx_society_links_to   ON society_links (to_id)   WHERE status IN ('pending', 'active');

-- What a Society has pushed over each of its links. A folder covers everything inside it.
CREATE TABLE IF NOT EXISTS society_link_shares (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    link_id    UUID        NOT NULL REFERENCES society_links(id) ON DELETE CASCADE,
    owner_id   INTEGER     NOT NULL REFERENCES customers(id) ON DELETE CASCADE,   -- the sending Society, whose item it is
    kind       TEXT        NOT NULL CHECK (kind IN ('event', 'folder', 'document')),
    item_id    UUID        NOT NULL,
    shared_by  UUID        REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (link_id, kind, item_id)
);
CREATE INDEX IF NOT EXISTS idx_society_link_shares_owner ON society_link_shares (owner_id, kind);
