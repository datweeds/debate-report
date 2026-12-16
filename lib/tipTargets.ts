// Top tips: what each tip is about. A tip is linked to one of a Society's item types
// (its tools), to an option in the left-hand menu (System Admin's own are left out),
// or to a feature that works across them, such as sharing or sealing.
// Shared by the popup, the Sys Admin editor and the API.

export type TipKind = 'item' | 'menu' | 'feature';
export type TipAudience = 'all' | 'admin';

export const TIP_TARGETS: Record<TipKind, { key: string; label: string }[]> = {
  item: [
    { key: 'discussions', label: 'Discussion' },
    { key: 'events',      label: 'Event' },
    { key: 'documents',   label: 'Document' },
    { key: 'polls',       label: 'Poll' },
    { key: 'debates',     label: 'Debate' },
    { key: 'projects',    label: 'Project' },
    { key: 'news',        label: 'News' },
    { key: 'meet',        label: 'Meet (call)' },
    { key: 'tasks',       label: 'Task' },
    { key: 'principles',  label: 'Principle' },
  ],
  menu: [
    { key: 'home',             label: 'Home' },
    { key: 'my-stuff',         label: 'My Stuff' },
    { key: 'find-society',     label: 'Find a Society' },
    { key: 'alerts',           label: 'Alerts & Flags' },
    { key: 'start-society',    label: 'Start a Society' },
    { key: 'manage-societies', label: 'Society Admin → Societies' },
    { key: 'billing',          label: 'Society Admin → Plans & billing' },
    { key: 'analytics',        label: 'Society Admin → Analytics' },
    { key: 'manage-debates',   label: 'Society Admin → Debates' },
    { key: 'manage-projects',  label: 'Society Admin → Projects' },
    { key: 'users',            label: 'Society Admin → Users' },
    { key: 'profile',          label: 'Profile & Billing' },
    { key: 'my-data',          label: 'Your data & account' },
  ],
  feature: [
    { key: 'references',     label: 'Linking items (references)' },
    { key: 'sharing',        label: 'Share links for documents' },
    { key: 'sealing',        label: 'Sealed items' },
    { key: 'privacy',        label: 'Private Societies and encryption' },
    { key: 'check-out',      label: 'Check-out and versions' },
    { key: 'calendar-feed',  label: 'Calendar subscription' },
    { key: 'invites',        label: 'Invite links' },
    { key: 'pins',           label: 'Pins and categories' },
    { key: 'convert',        label: 'Converting a task to a Project Task' },
    { key: 'reporting',      label: 'Reporting content' },
    { key: 'ai-planner',     label: 'AI Project Planner' },
    { key: 'live-polls',     label: 'Live polls and receipts' },
    { key: 'move-copy',      label: 'Moving and copying between Societies' },
    { key: 'notifications',  label: 'Notifications and the app' },
    { key: 'top-tips',       label: 'Top tips' },
  ],
};

export const KIND_LABEL: Record<TipKind, string> = { item: 'Society tool', menu: 'Menu', feature: 'Feature' };

export function targetLabel(kind: string, target: string): string {
  return TIP_TARGETS[kind as TipKind]?.find(t => t.key === target)?.label ?? target;
}

export const isTipKind = (k: unknown): k is TipKind => k === 'item' || k === 'menu' || k === 'feature';
export const isTarget = (kind: TipKind, t: unknown) => typeof t === 'string' && TIP_TARGETS[kind].some(x => x.key === t);

/** A tip's paragraphs: separated by a blank line; at most two. */
export const paragraphs = (body: string) => body.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);

export type Tip = {
  id: number; kind: TipKind; target: string; audience: TipAudience;
  title: string; body: string; guide_href: string | null; guide_label: string | null;
  sort_order: number; active: boolean;
};
