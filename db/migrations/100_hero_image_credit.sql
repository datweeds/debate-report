-- Credit for a Society picture chosen from a free picture library (Pixabay):
-- { source, user, url }. Cleared whenever the picture is uploaded or removed.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS hero_image_credit JSONB;
