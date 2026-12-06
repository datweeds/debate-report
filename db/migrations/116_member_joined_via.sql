-- How each member joined a Society, shown to its Society Admins and to Sys Admins.
-- NULL: joined before this was recorded and it can't be worked out (e.g. an invite link).
ALTER TABLE customer_members ADD COLUMN IF NOT EXISTS joined_via TEXT
  CHECK (joined_via IN ('founded', 'direct', 'request', 'invite_link', 'guest_invite', 'sys_admin'));

-- What can be worked out for existing members
UPDATE customer_members m SET joined_via = 'founded'
  FROM customers c WHERE c.id = m.customer_id AND c.owner_id::text = m.user_id AND m.joined_via IS NULL;
UPDATE customer_members m SET joined_via = 'guest_invite'
  WHERE m.joined_via IS NULL AND EXISTS (SELECT 1 FROM society_guest_invites g
    WHERE g.customer_id = m.customer_id AND g.joined_user_id::text = m.user_id);
UPDATE customer_members m SET joined_via = 'request'
  WHERE m.joined_via IS NULL AND EXISTS (SELECT 1 FROM society_join_requests j
    WHERE j.customer_id = m.customer_id AND j.user_id = m.user_id AND j.status = 'approved');
