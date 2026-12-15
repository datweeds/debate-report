-- Share links: a moderator may now give a public link in a private Society a
-- longer expiry than the usual 14 days, or none. This records that deliberate
-- choice, so links made while a Society was public (without it) still stop
-- when the Society turns private.
ALTER TABLE document_shares ADD COLUMN IF NOT EXISTS long_expiry_ok BOOLEAN NOT NULL DEFAULT false;
