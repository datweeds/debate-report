// Text that may be rich (HTML from the rich-text editor) or plain (written before it was rich),
// such as a Society's description. Safe on the server and in the browser.

const TAGS = /<(p|h[1-6]|ul|ol|li|br|strong|em|a|blockquote|b|i|u|s|hr|pre|code)\b[^>]*>/i;
export const looksLikeHtml = (s: string | null | undefined): boolean => !!s && TAGS.test(s);

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function entity(m: string, e: string): string {
  const k = e.toLowerCase();
  if (k in NAMED) return NAMED[k];
  const n = k.startsWith('#x') ? parseInt(k.slice(2), 16) : k.startsWith('#') ? parseInt(k.slice(1), 10) : NaN;
  try { return Number.isFinite(n) ? String.fromCodePoint(n) : m; } catch { return m; }
}

/** Plain text, for listings and search results: tags dropped, paragraphs run together with spaces. */
export function plainText(s: string | null | undefined): string | null {
  if (!s || !looksLikeHtml(s)) return s ?? null;
  return s.replace(/<[^>]*$/, '')
    .replace(/<\/(p|h[1-6]|li|blockquote|pre)>|<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, entity)
    .replace(/\s+/g, ' ').trim() || null;
}

/** Plain text as the editor's HTML: blank lines make paragraphs, single line breaks stay. Rich text is left alone. */
export function plainToHtml(s: string): string {
  if (!s || looksLikeHtml(s)) return s;
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return s.replace(/\r\n/g, '\n').split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}
