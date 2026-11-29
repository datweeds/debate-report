import type { Metadata } from 'next';

// The Chamber shows a different debate for each ?resolution=, so it names no
// canonical address (the site-wide one would drop the query and merge them all).
export const metadata: Metadata = { alternates: { canonical: null } };

export default function ChamberLayout({ children }: { children: React.ReactNode }) {
  return children;
}
