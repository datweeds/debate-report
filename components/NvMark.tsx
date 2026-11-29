import { useId } from 'react';

// The n.v mark: "n", a gold dot, and a "v" that is also a tick (a vote).
// Inline SVG, crisp at any size. Darker colours in the light theme (app/globals.css, .nv-*).
export function NvMark({ className = 'h-8 w-auto', title = 'n.v' }: { className?: string; title?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={className} viewBox="4 6 98 52" {...(title ? { role: "img", "aria-label": title } : { "aria-hidden": true })}>
      <defs>
        <linearGradient id={`nv-${id}`} gradientUnits="userSpaceOnUse" x1="8" y1="0" x2="100" y2="0">
          <stop className="nv-s1" offset="0" stopColor="#60a5fa" />
          <stop className="nv-s2" offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <g fill="none" stroke={`url(#nv-${id})`} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 52V27M12 36Q12 25 23.5 25Q35 25 35 36V52" />
        <path d="M64 27L76 52L94 10" />
      </g>
      <circle className="nv-dot" cx="50" cy="52" r="5.5" fill="#fbbf24" />
    </svg>
  );
}
