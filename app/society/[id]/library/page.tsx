import { Suspense } from 'react';
import type { Metadata } from 'next';
import LibraryApp from '@/components/library/LibraryApp';
import { societyIdParam } from '@/lib/societyRef';

export const metadata: Metadata = { title: 'Library' };

export default async function SocietyLibraryPage({ params }: { params: Promise<{ id: string }> }) {
  // Access is checked by the Society layout and again by every API call
  const id = await societyIdParam((await params).id);
  return <Suspense fallback={null}><LibraryApp sid={id} /></Suspense>;
}
