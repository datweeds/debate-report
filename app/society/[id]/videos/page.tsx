import { Suspense } from 'react';
import type { Metadata } from 'next';
import VideoStudio from '@/components/video/VideoStudio';
import { societyIdParam } from '@/lib/societyRef';

export const metadata: Metadata = { title: 'Videos' };

export default async function SocietyVideosPage({ params }: { params: Promise<{ id: string }> }) {
  // Access is checked by the Society layout and again by every API call
  const id = await societyIdParam((await params).id);
  return <Suspense fallback={null}><VideoStudio sid={id} /></Suspense>;
}
