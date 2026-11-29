import type { Metadata } from 'next';
import Link from 'next/link';
import { confirmContact } from '@/lib/adminObligations';

export const metadata: Metadata = { title: 'Confirm contact email', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function VerifyContactPage({ params }: { params: Promise<{ token: string }> }) {
  const c = await confirmContact((await params).token);
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      {c ? (
        <>
          <h1 className="text-xl font-semibold text-slate-100">Contact email confirmed</h1>
          <p className="mt-2 text-sm text-slate-400">Thank you. The new.vote team can now reach {c.name}&apos;s admins at this address.</p>
          <Link href={`/society/${c.subdomain || c.id}/about`} className="mt-6 inline-block text-sm text-blue-400 hover:underline">Go to {c.name} →</Link>
        </>
      ) : (
        <>
          <h1 className="text-xl font-semibold text-slate-100">This link has expired or was already used</h1>
          <p className="mt-2 text-sm text-slate-400">A Society Admin can send a new one from Manage society.</p>
        </>
      )}
    </div>
  );
}
