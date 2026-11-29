-- Society Admin obligations (agreed when starting a Society, or on becoming a
-- Society Admin; a new version is agreed again), and verified contact emails.
ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_obligations_version INT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_obligations_agreed_at TIMESTAMPTZ;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS contact_email_verified_at TIMESTAMPTZ;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS contact_verify_hash TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS contact_verify_sent_at TIMESTAMPTZ;
