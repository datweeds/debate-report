-- Being made a Society Admin is an offer the person accepts, agreeing the Society Admin
-- obligations as they do. Until then they have no Society Admin rights anywhere.
CREATE TABLE IF NOT EXISTS society_admin_offers (
  customer_id INT  NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  offered_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, user_id)
);
CREATE INDEX IF NOT EXISTS society_admin_offers_user ON society_admin_offers (user_id);
