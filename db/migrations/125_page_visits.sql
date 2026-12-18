-- Page visits, counted without cookies. Each visitor is told apart only by a code made
-- from their IP address and browser with a random secret that changes every day; the
-- secret and the codes are deleted when the day ends, so only the totals below remain.
CREATE TABLE IF NOT EXISTS page_visits_daily (
    day              DATE NOT NULL,
    path             TEXT NOT NULL,          -- '*' is the whole site
    views            INT  NOT NULL DEFAULT 0,
    visitors         INT  NOT NULL DEFAULT 0,
    signed_in_views  INT  NOT NULL DEFAULT 0,
    PRIMARY KEY (day, path)
);

-- Where visitors came from: another site's name (x.com) or a campaign tag (?utm_source=)
CREATE TABLE IF NOT EXISTS visit_sources_daily (
    day      DATE NOT NULL,
    source   TEXT NOT NULL,
    visitors INT  NOT NULL DEFAULT 0,
    PRIMARY KEY (day, source)
);

-- Today's only: who has already been counted, by daily code (deleted the next day)
CREATE TABLE IF NOT EXISTS visit_marks (
    day     DATE NOT NULL,
    path    TEXT NOT NULL,
    visitor TEXT NOT NULL,
    PRIMARY KEY (day, path, visitor)
);

-- Today's random secret (deleted the next day)
CREATE TABLE IF NOT EXISTS visit_salts (
    day  DATE PRIMARY KEY,
    salt TEXT NOT NULL
);
