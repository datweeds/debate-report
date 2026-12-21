-- Messages between a member (or a visitor) and a Society's team: its librarians ('library') or its
-- Society Admins ('admins'). A conversation belongs to the team, not to one person: every librarian
-- (or Society Admin) sees it, which keeps it accountable (new.vote has no private one-to-one messages).
-- Text is always sealed at rest, and scanned like other members' writing.

CREATE TABLE IF NOT EXISTS society_threads (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id   INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    inbox         TEXT NOT NULL CHECK (inbox IN ('library', 'admins')),
    member_id     UUID REFERENCES users(id) ON DELETE SET NULL,   -- the member (or account holder) it's with
    guest_name    TEXT,                                          -- sealed: a visitor without an account (library link)
    guest_email   TEXT,                                          -- sealed
    subject       TEXT NOT NULL,                                 -- sealed
    title_id      UUID REFERENCES library_titles(id) ON DELETE SET NULL,   -- the book it's about
    hold_id       UUID REFERENCES library_holds(id) ON DELETE SET NULL,    -- the reservation it's about
    started_by    TEXT NOT NULL CHECK (started_by IN ('member', 'staff', 'guest')),
    archived      BOOLEAN NOT NULL DEFAULT false,
    unread_staff  BOOLEAN NOT NULL DEFAULT false,
    unread_member BOOLEAN NOT NULL DEFAULT false,
    last_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS society_threads_inbox ON society_threads (customer_id, inbox, last_at DESC);
CREATE INDEX IF NOT EXISTS society_threads_member ON society_threads (member_id, last_at DESC);

CREATE TABLE IF NOT EXISTS society_messages (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id   UUID NOT NULL REFERENCES society_threads(id) ON DELETE CASCADE,
    customer_id INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    from_staff  BOOLEAN NOT NULL,
    author_id   UUID REFERENCES users(id) ON DELETE SET NULL,
    body        TEXT NOT NULL,                                   -- sealed
    channels    TEXT[] NOT NULL DEFAULT '{}',                    -- how a team reply reached them: email, push
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS society_messages_thread ON society_messages (thread_id, created_at);
