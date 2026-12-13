import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import pool from '@/lib/db';

// Postmark webhook (broadcast stream): when someone unsubscribes through Postmark's own link, or
// is re-activated there, keep our newsletter list in step. Postmark calls this URL with
// ?secret=<POSTMARK_WEBHOOK_SECRET>, set when the webhook was registered.

function secretOk(given: string | null): boolean {
  const want = process.env.POSTMARK_WEBHOOK_SECRET ?? '';
  if (!want || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!secretOk(req.nextUrl.searchParams.get('secret'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const e = await req.json().catch(() => null) as { RecordType?: string; Recipient?: string; SuppressSending?: boolean } | null;
  if (e?.RecordType === 'SubscriptionChange' && typeof e.Recipient === 'string' && e.Recipient.includes('@')) {
    const off = e.SuppressSending !== false;
    await pool.query(
      `UPDATE blog_subscribers SET active = $2,
         unsubscribed_at = CASE WHEN $2 THEN NULL ELSE COALESCE(unsubscribed_at, now()) END
       WHERE lower(email) = lower($1)`, [e.Recipient, !off]);
    console.log(`[postmark] subscription change: ${off ? 'unsubscribed' : 'resubscribed'}`);
  }
  // Every other event is acknowledged so Postmark doesn't retry it
  return NextResponse.json({ ok: true });
}
