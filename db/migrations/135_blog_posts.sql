-- Newsletter topics become blog posts. A post is on the blog (/blog/<slug>) once
-- published_at is set; an issue still gathers posts not yet sent, each going out
-- in one issue only, in full or as a summary (its first paragraph, with a link to
-- the blog). Sending an issue publishes any of its posts not yet on the blog.
ALTER TABLE newsletter_topics ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE newsletter_topics ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;
ALTER TABLE newsletter_topics ADD COLUMN IF NOT EXISTS excerpt TEXT;
ALTER TABLE newsletter_topics ADD COLUMN IF NOT EXISTS email_mode TEXT NOT NULL DEFAULT 'full';
DO $$ BEGIN
  ALTER TABLE newsletter_topics ADD CONSTRAINT newsletter_topics_email_mode CHECK (email_mode IN ('full', 'summary'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- A web address for every topic, from its title ("Why I started new.vote" → why-i-started-new-vote)
WITH s AS (
  SELECT id, COALESCE(NULLIF(trim(BOTH '-' FROM regexp_replace(regexp_replace(lower(title), '[''’]', '', 'g'), '[^a-z0-9]+', '-', 'g')), ''), 'post') AS base,
         row_number() OVER (PARTITION BY regexp_replace(regexp_replace(lower(title), '[''’]', '', 'g'), '[^a-z0-9]+', '-', 'g') ORDER BY created_at) AS n
  FROM newsletter_topics WHERE slug IS NULL
)
UPDATE newsletter_topics t SET slug = left(s.base, 80) || CASE WHEN s.n > 1 THEN '-' || s.n ELSE '' END FROM s WHERE s.id = t.id;
CREATE UNIQUE INDEX IF NOT EXISTS idx_newsletter_topics_slug ON newsletter_topics (slug);

-- Topics already sent are published, dated when their issue went out
UPDATE newsletter_topics t SET published_at = i.sent_at
FROM newsletter_issues i WHERE i.id = t.issue_id AND i.status = 'sent' AND t.published_at IS NULL;

-- The one post written as a file (posts/welcome-to-debate-report.md), at the same address
INSERT INTO newsletter_topics (title, slug, topic_date, published_at, excerpt, body_html)
SELECT 'Welcome to new.vote', 'welcome-to-debate-report', DATE '2026-08-04', TIMESTAMPTZ '2026-08-04 09:00:00+00',
  'Structured, evidence-led debate for everyone. Here''s what we''re building, why it matters, and what comes next.',
  $post$<h2>Why structured debate matters</h2>
<p>The public square is noisier than ever, but signal is scarce. Social media rewards provocation over precision. Comment threads collapse into assertion wars. We built new.vote because we believe better arguments, properly structured, change minds — and that the infrastructure to support them barely exists.</p>
<h2>What makes new.vote different</h2>
<p>Every claim in a debate on our platform sits inside a tree:</p>
<ul>
<li>A <strong>resolution</strong> — the proposition being debated</li>
<li><strong>For</strong> and <strong>Against</strong> arguments beneath it</li>
<li><strong>Evidence</strong> and <strong>warrants</strong> supporting each argument</li>
<li><strong>Rebuttals</strong> targeting specific claims on the other side</li>
</ul>
<p>The structure isn't just aesthetic. It forces debaters to be specific, and it makes the strength of each position legible at a glance. Our live metrics roll up votes across the tree so you can see, in real time, which side is winning and why.</p>
<h2>AI-assisted, human-decided</h2>
<p>We've integrated Claude to help debaters generate structured arguments — not to replace their thinking, but to accelerate it. The AI surfaces evidence and frames claims. The humans decide whether they hold up under scrutiny.</p>
<h2>What's next</h2>
<p>We're opening the platform progressively — starting with a public forum, then private forums for teams and organisations. If you'd like to be part of the debate, <a href="/register">create an account</a> and join us.</p>$post$
WHERE NOT EXISTS (SELECT 1 FROM newsletter_topics WHERE slug = 'welcome-to-debate-report');
