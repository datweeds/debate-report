-- Calendar links: a member's secret iCal feed of a Society's events, for Proton, Apple, Google or
-- Outlook calendars, which fetch it without signing in. Society Admins must allow them first.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS allow_calendar_feeds BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS calendar_feeds (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id   INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash    TEXT NOT NULL UNIQUE,          -- sha256 of the secret in the link; the link itself isn't kept
  agreed_at     TIMESTAMPTZ NOT NULL,          -- when they agreed to keep it private
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at  TIMESTAMPTZ,
  UNIQUE (customer_id, user_id)                -- one link per member per Society; making a new one replaces it
);
