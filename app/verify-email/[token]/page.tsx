import type { Metadata } from 'next';
import Link from 'next/link';
import { confirmAccountEmail } from '@/lib/adminObligations';

export const metadata: Metadata = { title: 'Confirm your email', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function VerifyEmailPage({ params }: { params: Promise<{ token: string }> }) {
  const ok = await confirmAccountEmail((await params).token);
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <h1 className="text-xl font-semibold text-slate-100">{ok ? 'Email confirmed' : 'This link has expired or was already used'}</h1>
      <p className="mt-2 text-sm text-slate-400">{ok ? 'Thank you: your email address is confirmed.' : 'You can send a new one from your profile.'}</p>
      <Link href="/profile" className="mt-6 inline-block text-sm text-blue-400 hover:underline">Your profile →</Link>
    </div>
  );
}
