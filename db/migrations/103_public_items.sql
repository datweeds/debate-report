-- In a public Society, items are private unless a Society Admin marks them Public:
--   Discussions: members only; Documents, Events, Polls, Debates: signed-in people only.
-- Public items can be seen by anyone, including visitors who aren't signed in.
-- Existing discussions, documents, events and polls start private. Existing debates stay
-- open to visitors (visitor_visible), so nothing already public disappears; new debates
-- start signed-in only. The demo Society shows everything regardless.
ALTER TABLE discussion_threads ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE documents          ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE society_events     ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE society_polls      ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false;

-- Debates: a Public debate (debate_visibility = 'public') that visitors may read too
-- Added as true (fills existing rows without firing the updated_at trigger, so no debate
-- looks freshly active), then new rows default to false.
ALTER TABLE statements ADD COLUMN IF NOT EXISTS visitor_visible BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE statements ALTER COLUMN visitor_visible SET DEFAULT false;
