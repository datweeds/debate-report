-- Explicit consent (UK GDPR Article 9(2)(a)) to processing political opinions and
-- beliefs that posts and votes may reveal. Given at sign-up; existing members are
-- asked once. NULL = not yet given.
ALTER TABLE users ADD COLUMN IF NOT EXISTS sensitive_consent_at TIMESTAMPTZ;
