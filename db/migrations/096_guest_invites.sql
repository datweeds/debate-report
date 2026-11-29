-- Personal invitations: one named person may preview a Society (read-only, no
-- account) for a limited time; creating a username then makes them a member.
-- The link is claimed by the first browser that opens it (a guest cookie, of
-- which only a hash is kept), so a forwarded link doesn't work for anyone else.
CREATE TABLE IF NOT EXISTS society_guest_invites (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id         INT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  token_hash          TEXT NOT NULL UNIQUE,
  recipient           TEXT NOT NULL,
  created_by          UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at          TIMESTAMPTZ NOT NULL,
  revoked_at          TIMESTAMPTZ,
  claimed_at          TIMESTAMPTZ,
  claimed_cookie_hash TEXT,
  views               INT NOT NULL DEFAULT 0,
  last_seen_at        TIMESTAMPTZ,
  joined_user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  joined_at           TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS society_guest_invites_customer_idx ON society_guest_invites (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS society_guest_invites_cookie_idx ON society_guest_invites (claimed_cookie_hash) WHERE claimed_cookie_hash IS NOT NULL;

-- The Society's own words for its invitations (set by its Society Admins)
ALTER TABLE customers ADD COLUMN IF NOT EXISTS invite_message TEXT;
