-- Which invite link a member joined through, so Society Admins see its label (e.g. "John Beaton")
ALTER TABLE customer_members ADD COLUMN IF NOT EXISTS invite_id UUID REFERENCES society_invites(id) ON DELETE SET NULL;

-- Existing members: a link used exactly once, within seconds of someone joining the same Society
UPDATE customer_members m SET invite_id = i.id, joined_via = 'invite_link'
  FROM society_invites i
  WHERE i.customer_id = m.customer_id AND i.use_count = 1 AND i.last_used_at IS NOT NULL
    AND abs(extract(epoch FROM (i.last_used_at - m.joined_at))) < 5
    AND m.invite_id IS NULL AND (m.joined_via IS NULL OR m.joined_via = 'invite_link');
