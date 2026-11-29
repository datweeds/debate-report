-- Debates can have up to three topics, like Societies. statements.topics holds them all
-- (the first is the main one); subject_area stays as the main topic, so everything that
-- reads it keeps working. A trigger keeps the two in step for every writer.
ALTER TABLE statements ADD COLUMN IF NOT EXISTS topics TEXT[] NOT NULL DEFAULT '{}';
UPDATE statements SET topics = ARRAY[subject_area::text] WHERE subject_area IS NOT NULL AND cardinality(topics) = 0;

CREATE OR REPLACE FUNCTION statements_topics_sync() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.topics IS NOT DISTINCT FROM OLD.topics
     AND NEW.subject_area IS DISTINCT FROM OLD.subject_area AND NEW.subject_area IS NOT NULL THEN
    -- The main topic was changed on its own: it goes first in the list
    NEW.topics := (array_prepend(NEW.subject_area::text, array_remove(NEW.topics, NEW.subject_area::text)))[1:3];
  ELSIF cardinality(NEW.topics) > 0 THEN
    NEW.topics := NEW.topics[1:3];
    NEW.subject_area := NEW.topics[1]::subject_area_t;
  ELSIF NEW.subject_area IS NOT NULL THEN
    NEW.topics := ARRAY[NEW.subject_area::text];
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_statements_topics ON statements;
CREATE TRIGGER trg_statements_topics BEFORE INSERT OR UPDATE OF topics, subject_area ON statements
  FOR EACH ROW EXECUTE FUNCTION statements_topics_sync();

CREATE INDEX IF NOT EXISTS statements_topics_idx ON statements USING gin (topics);
