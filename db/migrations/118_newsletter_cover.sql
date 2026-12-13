-- The colour of an issue's title page (a preset key from lib/newsletterCovers; NULL = the default)
ALTER TABLE newsletter_issues ADD COLUMN IF NOT EXISTS cover_color TEXT;
