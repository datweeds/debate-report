// The title page of a newsletter issue: a coloured band with the issue name, greeting, intro and
// "In this issue". The colours are fixed presets with readable contrast. Shared by server and browser.

export type Cover = { key: string; label: string; bg: string; fg: string; muted: string; link: string };

export const COVERS: Cover[] = [
  { key: 'navy',   label: 'Navy',   bg: '#1e3a8a', fg: '#ffffff', muted: '#bfdbfe', link: '#ffffff' },
  { key: 'teal',   label: 'Teal',   bg: '#115e59', fg: '#ffffff', muted: '#99f6e4', link: '#ffffff' },
  { key: 'plum',   label: 'Plum',   bg: '#581c87', fg: '#ffffff', muted: '#e9d5ff', link: '#ffffff' },
  { key: 'forest', label: 'Forest', bg: '#14532d', fg: '#ffffff', muted: '#bbf7d0', link: '#ffffff' },
  { key: 'sand',   label: 'Sand',   bg: '#fef3c7', fg: '#1c1917', muted: '#92400e', link: '#1d4ed8' },
];

export const DEFAULT_COVER = 'navy';
export const coverOf = (key: string | null | undefined): Cover => COVERS.find(c => c.key === key) ?? COVERS[0];
export const isCoverKey = (v: unknown): v is string => typeof v === 'string' && COVERS.some(c => c.key === v);
