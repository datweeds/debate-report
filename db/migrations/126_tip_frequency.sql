-- Top tips: count each member's visits to Home, so a tip shows only every few visits
-- (never on the first) instead of every time.
ALTER TABLE user_tip_state ADD COLUMN IF NOT EXISTS home_visits INT NOT NULL DEFAULT 0;
