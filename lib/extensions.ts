// Extensions: optional add-ons a Society Admin switches on (shared by server and browser).
//
// Built-in features (lib/features.ts) are on until switched off. Extensions are the
// other way round: off until a Society Admin switches one on (customers.enabled_extensions).
// While one is off, it counts as switched off everywhere (lib/societies.ts), so its tab,
// pages and API are hidden by the same checks as a built-in feature.
//
// Extensions are written and run by new.vote: no code from anyone else runs on the platform.

export type ExtensionPlan = 'free' | 'society' | 'society_plus';

export type Extension = {
  key: string;                // also the section's slug and the feature key
  name: string;
  tagline: string;            // one line, for lists
  description: string;        // a paragraph, for its page
  category: string;
  plan: ExtensionPlan;        // the lowest plan that includes it (enforced only once plan limits are on)
  status: 'beta' | 'stable';
  version: string;
  added: string;              // YYYY-MM-DD
  stores: string[];           // what data it keeps, in plain words
  forWhom: string[];
  highlights: { title: string; text: string }[];
  guide: string;              // its guide page
};

export const EXTENSIONS: Extension[] = [
  {
    key: 'library',
    name: 'Library',
    tagline: 'A catalogue of the Society’s books, with loans, reservations and reminders.',
    description: 'Run a lending library for your members: catalogue books by ISBN or by searching title and author, with details and covers filled in from Open Library and Google Books. Librarians lend and take back books, members reserve them and get reminders, and a library link lets anyone browse the catalogue before joining.',
    category: 'Collections',
    plan: 'society_plus',
    status: 'beta',
    version: '1.0',
    added: '2026-12-21',
    stores: [
      'The catalogue: titles, authors, publishers, descriptions, covers, tags and copies (encrypted at rest in private Societies).',
      'Loans: which copy, when it went out, when it was due and returned. Who borrowed it is forgotten 30 days after the return (a librarian can change this); the dates are kept for statistics.',
      'Reservations, until they are collected or cancelled.',
      'When a librarian contacted a borrower, and how (email or notification), but not the message.',
    ],
    forWhom: ['Societies with a shared collection of books, magazines or pamphlets', 'Reading groups and study circles', 'Clubs that lend equipment or materials (as “books”)'],
    highlights: [
      { title: 'Catalogue by ISBN', text: 'Type or paste an ISBN and the title, authors, publisher, year, pages, subjects and cover are filled in from Open Library, with Google Books as a back-up.' },
      { title: 'Books without an ISBN', text: 'Search Open Library by title and author, or enter a book by hand and add a photo of its cover.' },
      { title: 'Loans and reservations', text: 'Librarians lend and take back copies; members reserve books and are told when one is ready. Reminders go out before and after the due date.' },
      { title: 'Library link', text: 'A secret link lets anyone browse and search the catalogue. To borrow, they join the Society.' },
      { title: 'Analytics', text: 'Books, copies, loans, on-time and late returns, and what is borrowed most, with charts.' },
      { title: 'Import and export', text: 'Bring a whole catalogue across from LibraryThing (Excel, CSV or tab-separated export), and export yours as CSV at any time.' },
    ],
    guide: '/guides/library',
  },
];

export const EXTENSION_KEYS = EXTENSIONS.map(e => e.key);
export const extensionByKey = (key: string) => EXTENSIONS.find(e => e.key === key);
export const PLAN_NAMES: Record<ExtensionPlan, string> = { free: 'Pod', society: 'Team', society_plus: 'Network' };

/** Keep only known extension keys (for saving). */
export const cleanExtensions = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((k): k is string => typeof k === 'string' && EXTENSION_KEYS.includes(k)))] : [];

/** The extensions a Society hasn't switched on: they count as switched off. */
export const extensionsOff = (enabled: string[] | null | undefined) => EXTENSION_KEYS.filter(k => !(enabled ?? []).includes(k));
