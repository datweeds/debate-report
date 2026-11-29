-- Topics v2: add Social Issues, Community & Local, Sport & Leisure; fold Future into
-- Science & Technology ('future' stays in the enum, but is no longer offered).
ALTER TYPE subject_area_t ADD VALUE IF NOT EXISTS 'social';
ALTER TYPE subject_area_t ADD VALUE IF NOT EXISTS 'community';
ALTER TYPE subject_area_t ADD VALUE IF NOT EXISTS 'sports';
UPDATE statements SET subject_area = 'science' WHERE subject_area = 'future';
UPDATE customers SET topics = array_replace(topics, 'future', 'science') WHERE 'future' = ANY(topics);
