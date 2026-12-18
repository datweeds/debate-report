'use client';

// Counts each page view for the System Admin's analytics, without cookies or
// anything stored in the browser (lib/visits.ts). Skipped when the browser asks
// not to be tracked (Global Privacy Control or Do Not Track).

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

export default function PageViews() {
  const pathname = usePathname();
  useEffect(() => {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.globalPrivacyControl || nav.doNotTrack === '1') return;
    const u = new URLSearchParams(window.location.search).get('utm_source') ?? undefined;
    fetch('/api/pv', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p: pathname, r: document.referrer || undefined, u }),
    }).catch(() => {});
  }, [pathname]);
  return null;
}
