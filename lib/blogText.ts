// Blog posts (newsletter topics) as text: web addresses, summaries. Pure: used on
// the server and in the browser.

import { cleanHtml } from './cleanHtml';

export const SITE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? 'https://new.vote';
export const postPath = (slug: string) => `/blog/${slug}`;
export const postUrl = (slug: string) => `${SITE_URL}${postPath(slug)}`;

/** A web address from a title: "What's new in the app" → whats-new-in-the-app. */
export function slugify(title: string): string {
  return title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '') || 'post';
}
export const isSlug = (s: unknown): s is string => typeof s === 'string' && s.length <= 80 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);

export const textOf = (html: string) =>
  cleanHtml(html).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h\d|li)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n').trim();

/** A post's first paragraph, as HTML: its first <p> with text in it, else its text up to the first blank line. */
export function firstParagraph(html: string): string {
  const clean = cleanHtml(html);
  for (const m of clean.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) if (textOf(m[1]).trim()) return m[0];
  const text = textOf(clean).split(/\n\s*\n/)[0]?.trim() ?? '';
  return text ? `<p>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>` : '';
}

/** One or two sentences for lists, link previews and social posts: the summary written for it, else its first paragraph. */
export function summaryOf(p: { excerpt?: string | null; body_html: string }, max = 300): string {
  const s = (p.excerpt?.trim() || textOf(firstParagraph(p.body_html))).replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : s;
}
