-- Deletion requested: a deleted Society is closed and held for 30 days before it's erased,
-- so it can still be reinstated (by a Sys Admin, on request). purge_after: when it's erased.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS deletion_requested_at TIMESTAMPTZ;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS deletion_requested_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS purge_after TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_customers_purge_after ON customers (purge_after) WHERE purge_after IS NOT NULL;
