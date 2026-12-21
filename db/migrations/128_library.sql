-- Extensions (optional add-ons a Society Admin switches on), and the first one: the Library.
-- Text that describes a Society's books is sealed at rest in private Societies (lib/societyCrypto),
-- so catalogue search runs on the opened rows, not in SQL.

ALTER TABLE customers ADD COLUMN IF NOT EXISTS enabled_extensions TEXT[] NOT NULL DEFAULT '{}';

-- The library's rules (one row per Society, made when the Library is switched on)
CREATE TABLE IF NOT EXISTS library_settings (
    customer_id      INT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
    loan_days        INT NOT NULL DEFAULT 28,     -- a loan is due back after this many days
    max_loans        INT NOT NULL DEFAULT 3,      -- books a member may have out at once
    max_renewals     INT NOT NULL DEFAULT 2,
    hold_days        INT NOT NULL DEFAULT 7,      -- a reserved book is kept for the member this long
    keep_borrower_days INT NOT NULL DEFAULT 30,   -- after a return, who borrowed it is forgotten
    reminders        BOOLEAN NOT NULL DEFAULT true,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Members a Society Admin has made librarians (Society Admins are librarians anyway)
CREATE TABLE IF NOT EXISTS library_librarians (
    customer_id INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    added_by    UUID REFERENCES users(id) ON DELETE SET NULL,
    added_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (customer_id, user_id)
);

-- Colour-coded tags for books (names sealed)
CREATE TABLE IF NOT EXISTS library_tags (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    color       TEXT NOT NULL DEFAULT '#3b82f6',
    sort_order  INT  NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS library_tags_society ON library_tags (customer_id);

-- A title: one book (or magazine, or ebook) in the catalogue, however many copies
CREATE TABLE IF NOT EXISTS library_titles (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id      INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    title            TEXT NOT NULL,               -- sealed
    subtitle         TEXT,                        -- sealed
    authors          TEXT,                        -- sealed: "Surname, First; Other, Name"
    publisher        TEXT,                        -- sealed
    description      TEXT,                        -- sealed
    subjects         TEXT,                        -- sealed: one per line
    notes            TEXT,                        -- sealed: shown to members
    series           TEXT,                        -- sealed
    year             INT,
    pages            INT,
    language         TEXT,
    media            TEXT NOT NULL DEFAULT 'book' CHECK (media IN ('book', 'magazine', 'ebook', 'other')),
    isbn13           TEXT,
    isbn10           TEXT,
    dewey            TEXT,
    lcc              TEXT,
    first_edition    BOOLEAN NOT NULL DEFAULT false,
    privately_printed BOOLEAN NOT NULL DEFAULT false,
    cover            TEXT,                        -- /uploads/library/… (ours only)
    source           TEXT,                        -- 'openlibrary' | 'googlebooks' | 'librarything' | 'manual'
    ext_ids          JSONB NOT NULL DEFAULT '{}', -- { lt_book, lt_work, ol_edition, ol_work, google, oclc, lccn }
    document_id      UUID REFERENCES documents(id) ON DELETE SET NULL,   -- an ebook's file in Documents
    created_by       UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS library_titles_society ON library_titles (customer_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS library_titles_isbn ON library_titles (customer_id, isbn13) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS library_titles_lt_book ON library_titles (customer_id, (ext_ids->>'lt_book'))
    WHERE ext_ids ? 'lt_book' AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS library_title_tags (
    title_id UUID NOT NULL REFERENCES library_titles(id) ON DELETE CASCADE,
    tag_id   UUID NOT NULL REFERENCES library_tags(id) ON DELETE CASCADE,
    PRIMARY KEY (title_id, tag_id)
);

-- A copy: one physical item on the shelf
CREATE TABLE IF NOT EXISTS library_copies (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id  INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    title_id     UUID NOT NULL REFERENCES library_titles(id) ON DELETE CASCADE,
    copy_no      INT  NOT NULL,
    owner        TEXT,                        -- sealed; null = the Society, else the lender's name
    loanable     BOOLEAN NOT NULL DEFAULT true,  -- false: in-house reading only
    status       TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'missing', 'withdrawn')),
    shelf        TEXT,                        -- sealed
    note         TEXT,                        -- sealed: condition etc., librarians only
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (title_id, copy_no)
);
CREATE INDEX IF NOT EXISTS library_copies_society ON library_copies (customer_id);

-- A loan. The borrower is forgotten keep_borrower_days after the return; the dates stay for statistics.
CREATE TABLE IF NOT EXISTS library_loans (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id   INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    copy_id       UUID REFERENCES library_copies(id) ON DELETE SET NULL,
    title_id      UUID REFERENCES library_titles(id) ON DELETE SET NULL,
    borrower_id   UUID REFERENCES users(id) ON DELETE SET NULL,
    out_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    due_on        DATE NOT NULL,
    returned_at   TIMESTAMPTZ,
    late          BOOLEAN,                    -- set on return: returned after its due date
    renewals      INT NOT NULL DEFAULT 0,
    out_by        UUID REFERENCES users(id) ON DELETE SET NULL,
    in_by         UUID REFERENCES users(id) ON DELETE SET NULL,
    reminded      TEXT[] NOT NULL DEFAULT '{}',   -- reminders sent for the current due date: soon, due, late, week
    forgotten_at  TIMESTAMPTZ                  -- when the borrower was removed
);
CREATE INDEX IF NOT EXISTS library_loans_society ON library_loans (customer_id, out_at);
CREATE UNIQUE INDEX IF NOT EXISTS library_loans_open_copy ON library_loans (copy_id) WHERE returned_at IS NULL;
CREATE INDEX IF NOT EXISTS library_loans_borrower ON library_loans (borrower_id) WHERE returned_at IS NULL;

-- Reservations: a queue per title
CREATE TABLE IF NOT EXISTS library_holds (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    title_id    UUID NOT NULL REFERENCES library_titles(id) ON DELETE CASCADE,
    user_id     UUID REFERENCES users(id) ON DELETE CASCADE,
    placed_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    status      TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'ready', 'collected', 'cancelled', 'expired')),
    ready_until DATE,
    closed_at   TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS library_holds_one ON library_holds (title_id, user_id) WHERE status IN ('waiting', 'ready');
CREATE INDEX IF NOT EXISTS library_holds_society ON library_holds (customer_id, status);

-- Messages a librarian sent to a borrower: when and how, not what (the message isn't kept)
CREATE TABLE IF NOT EXISTS library_contacts (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    loan_id     UUID REFERENCES library_loans(id) ON DELETE SET NULL,
    sent_by     UUID REFERENCES users(id) ON DELETE SET NULL,
    sent_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    channels    TEXT[] NOT NULL DEFAULT '{}'    -- email, push
);

-- The library link: browse and search without an account (one live link per Society)
CREATE TABLE IF NOT EXISTS library_links (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id  INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    token_hash   TEXT NOT NULL UNIQUE,
    created_by   UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at   TIMESTAMPTZ,
    revoked_at   TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ,
    uses         INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS library_links_society ON library_links (customer_id) WHERE revoked_at IS NULL;

-- A top tip for Society Admins about the first extension
INSERT INTO tips (kind, target, audience, title, body, guide_href, guide_label, sort_order)
SELECT 'menu', 'manage-societies', 'admin', 'New: a Library for your Society',
$tip$Does your Society have shelves of books that members borrow? Switch on the Library extension and keep a proper catalogue: add books by ISBN and the details and cover are filled in for you, lend them to members, take them back, and let reminders chase the overdue ones. A library link lets anyone browse the catalogue before they join.

To switch it on, open Society Admin → Societies, then Extensions, and switch on Library. Already using LibraryThing? Import your whole catalogue in one go.$tip$,
'/extensions/library', 'About the Library extension', 15
WHERE NOT EXISTS (SELECT 1 FROM tips WHERE title = 'New: a Library for your Society');
