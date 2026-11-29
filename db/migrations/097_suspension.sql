-- Suspension by the new.vote team (a Society that doesn't deal with reports, or
-- breaks the Terms): read-only and unlisted; with `hidden`, only its Society
-- Admins can open it. Every suspension and restore is logged.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS suspended_reason TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS suspended_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS suspended_hidden BOOLEAN NOT NULL DEFAULT false;
UPDATE customers SET status = 'active' WHERE status = 'paused';   -- "Paused" never did anything; Suspend replaces it

CREATE TABLE IF NOT EXISTS society_platform_actions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id INT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  action      TEXT NOT NULL,          -- suspend | restore
  reason      TEXT,
  hidden      BOOLEAN,
  by_user     UUID REFERENCES users(id) ON DELETE SET NULL,
  at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS society_platform_actions_idx ON society_platform_actions (customer_id, at DESC);

-- Reminders and escalation of alerts a Society hasn't dealt with
ALTER TABLE content_alerts ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ;
ALTER TABLE content_alerts ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ;

-- Nothing new can be added to a suspended Society (as for a held one)
CREATE OR REPLACE FUNCTION trg_society_writable() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cid INTEGER;
BEGIN
  IF TG_ARGV[0] = 'customer_id' THEN cid := NEW.customer_id;
  ELSIF TG_ARGV[0] = 'thread' THEN SELECT customer_id INTO cid FROM discussion_threads WHERE id = NEW.thread_id;
  ELSIF TG_ARGV[0] = 'project' THEN SELECT customer_id INTO cid FROM projects WHERE id = NEW.project_id;
  ELSIF TG_ARGV[0] = 'statement' THEN SELECT customer_id INTO cid FROM statements WHERE id = NEW.statement_id;
  END IF;
  IF cid IS NOT NULL AND EXISTS (SELECT 1 FROM customers WHERE id = cid AND suspended_at IS NOT NULL) THEN
    RAISE EXCEPTION 'This Society has been suspended by the new.vote team, so nothing new can be added. Its Society Admins have been told why.'
      USING HINT = 'society_suspended';
  END IF;
  IF cid IS NOT NULL AND EXISTS (SELECT 1 FROM customers WHERE id = cid AND held_at IS NOT NULL) THEN
    RAISE EXCEPTION 'This Society is read-only for now: it’s over the number of Societies its owner’s plan covers. Its owner can move to a bigger plan, or make it one of their active Societies.'
      USING HINT = 'society_held';
  END IF;
  RETURN NEW;
END $$;
