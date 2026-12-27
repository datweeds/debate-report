-- Where a copy is kept (a house, a hall, a room), sealed like the shelf. Members see it and can filter by it;
-- the library link, open to anyone, doesn't show it.
ALTER TABLE library_copies ADD COLUMN IF NOT EXISTS location TEXT;
