'use client';

import { useState } from 'react';

// A story's thumbnail: the outlet's own image, linked as on the News page (https only,
// no referrer), and left out if it fails to load.
export default function NewsThumb({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed || !src.startsWith('https://')) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)}
      className="h-14 w-20 flex-shrink-0 rounded-md border border-slate-800 bg-slate-800 object-cover" />
  );
}
