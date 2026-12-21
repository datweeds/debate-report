import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { guard } from '@/lib/library/http';
import { librarySettings, readSettings } from '@/lib/library/server';

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'read');
  if ('res' in g) return g.res;
  return NextResponse.json({ settings: await librarySettings(g.a.societyId) });
}

// PATCH { loan_days?, max_loans?, max_renewals?, hold_days?, keep_borrower_days?, reminders? } — Society Admins set the rules.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const g = await guard(req, (await params).id, 'admin');
  if ('res' in g) return g.res;
  const s = readSettings(await req.json().catch(() => ({})), await librarySettings(g.a.societyId));
  if (typeof s === 'string') return NextResponse.json({ error: s }, { status: 400 });
  await pool.query(
    `INSERT INTO library_settings (customer_id, loan_days, max_loans, max_renewals, hold_days, keep_borrower_days, reminders, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (customer_id) DO UPDATE SET loan_days = $2, max_loans = $3, max_renewals = $4, hold_days = $5, keep_borrower_days = $6, reminders = $7, updated_at = now()`,
    [g.a.societyId, s.loan_days, s.max_loans, s.max_renewals, s.hold_days, s.keep_borrower_days, s.reminders]);
  return NextResponse.json({ settings: s });
}

export const PATCH = lockSafe(handlePATCH);
