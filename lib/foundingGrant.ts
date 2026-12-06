// Give a new account its Founding members plan: Network, free, with no end date. Server-only.

import pool from './db';
import { FOUNDING_REASON, foundingOfferOpen } from './foundingOffer';

/** Grant the Founding members plan if the offer is still open (once per person). True if granted. */
export async function grantFoundingPlan(userId: string): Promise<boolean> {
  if (!foundingOfferOpen()) return false;
  const { rowCount } = await pool.query(
    `INSERT INTO plan_grants (user_id, plan, until, reason)
     SELECT $1::uuid, 'society_plus', NULL, $2
     WHERE NOT EXISTS (SELECT 1 FROM plan_grants WHERE user_id = $1::uuid AND reason = $2 AND revoked_at IS NULL)`,
    [userId, FOUNDING_REASON]);
  return !!rowCount;
}
