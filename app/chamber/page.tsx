import type { Metadata } from 'next';
import ChamberClient from './ChamberClient';
import { shareableDebate } from '@/lib/debateShare';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const clip = (s: string, n: number) => s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;

// A shared link to a debate anyone may read shows that debate in previews: its title, description
// and picture. Others keep the site's standard preview.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const r = (await searchParams).resolution;
  const d = await shareableDebate(typeof r === 'string' ? r : null).catch(() => null);
  if (!d) return {};
  const title = clip(d.title, 90);
  const description = clip(d.description ?? 'Join the debate on new.vote: add your own argument, vote on or ask questions about any argument.', 200);
  const images = d.imageFile
    ? [{ url: `/api/debates/${d.id}/og?v=${d.imageVersion}`, width: 1200, height: 630, alt: title }]
    : [{ url: '/og-image.jpg', width: 1200, height: 630, alt: 'A group of people sitting in a circle on the grass, talking' }];
  return {
    title,
    description,
    openGraph: {
      title, description, siteName: 'new.vote', type: 'article', locale: 'en_GB',
      url: `/chamber?resolution=${d.id}`, images,
    },
    twitter: { card: 'summary_large_image', title, description, images: images.map(i => i.url) },
  };
}

export default function ChamberPage() {
  return <ChamberClient />;
}
