-- Credit for a newsletter topic's picture chosen from a free picture library (Pixabay):
-- { source, user, url }. Cleared when the picture is uploaded instead, or removed.
ALTER TABLE newsletter_topics ADD COLUMN IF NOT EXISTS image_credit JSONB;
