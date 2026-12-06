-- Discussion categories: a Society's own list, managed by its Society Admins. Every discussion
-- is in one category; NULL means the Society's first category (discussions started before
-- categories existed, or whose category was deleted).
CREATE TABLE IF NOT EXISTS society_discussion_categories (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id INTEGER     NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    name        TEXT        NOT NULL,   -- encrypted at rest in private Societies (lib/societyCrypto)
    color       TEXT        NOT NULL DEFAULT '#3b82f6',
    sort_order  INTEGER     NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_society_discussion_categories ON society_discussion_categories (customer_id, sort_order);

ALTER TABLE discussion_threads ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES society_discussion_categories(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_discussion_threads_category ON discussion_threads (category_id) WHERE category_id IS NOT NULL;
