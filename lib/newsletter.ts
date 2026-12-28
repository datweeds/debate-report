// The newsletter: posts (topics) written by Sys Admin, each also a blog post at
// /blog/<slug> once published, gathered into issues, rendered
// to email-safe HTML and sent to blog_subscribers through Postmark's
// broadcast stream. Server-only.

import pool from './db';

const POSTMARK_API = 'https://api.postmarkapp.com';
const TOKEN    = process.env.POSTMARK_SERVER_TOKEN ?? '';
const FROM     = process.env.NEWSLETTER_FROM_EMAIL || process.env.POSTMARK_FROM_EMAIL || 'hello@new.vote';
const FROM_NAME = process.env.NEWSLETTER_FROM_NAME || 'new.vote Newsletter';   // the sender name readers see
const STREAM   = process.env.POSTMARK_BROADCAST_STREAM ?? 'broadcast';   // newsletters must not use the transactional stream
export const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? 'https://new.vote';

export type Credit = { source: 'Pixabay'; user: string; url: string };
export type EmailMode = 'full' | 'summary';
export type Topic = { id: string; title: string; image_path: string | null; image_credit?: Credit | null; topic_date: string; body_html: string; issue_id: string | null; position: number;
  slug: string; published_at: string | null; excerpt: string | null; email_mode: EmailMode };
export type Issue = { id: string; title: string; subject: string | null; intro_html: string; cover_color?: string | null; status: 'draft' | 'sending' | 'sent'; sent_at: string | null; sent_count: number; failed_count: number; created_at: string };

export { cleanHtml } from './cleanHtml';
import { coverOf } from './newsletterCovers';
import { cleanHtml } from './cleanHtml';
import { firstParagraph, isSlug, postUrl, slugify, textOf } from './blogText';
export { textOf };

/** A post's body in the email: all of it, or (summary) its first paragraph and a link to the rest on the blog. */
function emailBody(t: Topic): { html: string; text: string } {
  if (t.email_mode !== 'summary') return { html: cleanHtml(t.body_html), text: textOf(t.body_html) };
  const url = postUrl(t.slug);
  return {
    html: `${firstParagraph(t.body_html)}<p style="margin:12px 0 0 0;"><a href="${esc(url)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">Read the rest on the blog →</a></p>`,
    text: `${textOf(firstParagraph(t.body_html))}\n\nRead the rest: ${url}`,
  };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const absolute = (p: string | null) => !p ? null : /^https?:\/\//.test(p) ? p : `${BASE_URL}${p.startsWith('/') ? '' : '/'}${p}`;
export const fmtDate = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const issueUrl = (id: string) => `${BASE_URL}/newsletter/${id}`;

// "Dear David," from a stored name ("David Twaddell"), or "Hello," without one.
// A leading title is kept with the surname: "Dr Jane Smith" → "Dear Dr Smith,".
export function greeting(name: string | null | undefined): string {
  const raw = (name ?? '').replace(/[<>"]/g, '').trim();
  // An all-lower-case name ("jane smith") is capitalised; any other casing is kept as typed
  const parts = (raw === raw.toLowerCase() ? raw.replace(/(^|[\s'-])(\p{L})/gu, (_, p, c) => p + c.toUpperCase()) : raw).split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Hello,';
  if (/^(dr|prof|professor|mr|mrs|ms|miss|mx|sir|dame|rev|cllr)\.?$/i.test(parts[0]) && parts.length > 1) return `Dear ${parts[0]} ${parts[parts.length - 1]},`;
  return `Dear ${parts[0]},`;
}

// Links in topics: a dark blue (6.7:1 on white) set on each link, so mail apps don't substitute a pale one
const darkLinks = (html: string) => html.replace(/<a(?![^>]*\bstyle=)/g, '<a style="color:#1d4ed8;text-decoration:underline;"');

// An issue as an email: light, table-based and inline-styled so mail clients render it
export function renderIssueEmail(issue: Pick<Issue, 'id' | 'title' | 'intro_html' | 'cover_color'>, topics: Topic[], unsubscribeUrl: string | null, name?: string | null): string {
  const cover = coverOf(issue.cover_color);
  // Links in the intro take the title page's link colour, so they stay readable on it
  const introHtml = issue.intro_html.trim()
    ? cleanHtml(issue.intro_html).replace(/<a(?![^>]*\bstyle=)/g, `<a style="color:${cover.link};text-decoration:underline;"`)
    : '';
  const contents = topics.length > 1 ? `
        <p style="margin:24px 0 8px 0;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${cover.muted};">In this issue</p>
        <ul style="margin:0;padding:0 0 0 20px;font-size:15px;line-height:1.75;color:${cover.fg};">${topics.map(t => `<li>${esc(t.title)}</li>`).join('')}</ul>` : '';
  const topicHtml = topics.map(t => {
    const img = absolute(t.image_path);
    const c = t.image_credit;
    const figure = img ? `
        <table role="presentation" align="left" width="268" cellpadding="0" cellspacing="0" style="width:50%;max-width:268px;">
          <tr><td style="padding:4px 18px 12px 0;">
            <img src="${esc(img)}" alt="" width="250" style="display:block;width:100%;max-width:250px;height:auto;border-radius:8px;border:0;" />
            ${c ? `<p style="margin:5px 0 0 0;font-size:11px;line-height:1.4;color:#94a3b8;">Picture: <a href="${esc(c.url)}" style="color:#94a3b8;">${esc(c.user)}</a> on ${esc(c.source)}</p>` : ''}
          </td></tr>
        </table>` : '';
    return `
      <tr><td style="padding:28px 32px 0 32px;">${figure}
        <p style="margin:0 0 4px 0;font-size:12px;color:#64748b;">${esc(fmtDate(t.topic_date))}</p>
        <h2 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:#0f172a;">${esc(t.title)}</h2>
        <div style="font-size:15px;line-height:1.65;color:#1e293b;">${darkLinks(emailBody(t).html)}</div>
        <div style="clear:both;font-size:0;line-height:0;">&nbsp;</div>
      </td></tr>
      <tr><td style="padding:24px 32px 0 32px;"><hr style="border:none;border-top:1px solid #e2e8f0;margin:0;" /></td></tr>`;
  }).join('');
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(issue.title)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;"><tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
      <tr><td style="background:#0b1220;padding:22px 32px;">
        <a href="${BASE_URL}" style="text-decoration:none;">
          <img src="${BASE_URL}/email/nv-mark.png" width="49" height="26" alt="" style="display:inline-block;vertical-align:middle;border:0;margin:0 10px 0 0;" /><span style="vertical-align:middle;font-size:24px;font-weight:800;letter-spacing:-0.3px;color:#f8fafc;">new<span style="color:#60a5fa;">.vote</span></span>
        </a>
      </td></tr>
      <tr><td style="background:${cover.bg};padding:34px 32px 32px 32px;font-size:15px;line-height:1.65;color:${cover.fg};">
        <p style="margin:0 0 6px 0;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${cover.muted};">Newsletter</p>
        <h1 style="margin:0 0 20px 0;font-size:30px;line-height:1.2;font-weight:800;color:${cover.fg};">${esc(issue.title)}</h1>
        <p style="margin:0 0 12px 0;color:${cover.fg};">${esc(greeting(name))}</p>
        <div style="color:${cover.fg};">${introHtml}</div>${contents}
      </td></tr>
      ${topicHtml}
      <tr><td style="padding:24px 32px 8px 32px;font-size:12px;line-height:1.6;color:#64748b;">
        <a href="${issueUrl(issue.id)}" style="color:#1d4ed8;">View this issue in your browser</a>
      </td></tr>
      <tr><td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 32px 26px 32px;font-size:12px;line-height:1.7;color:#64748b;">
        <p style="margin:0 0 8px 0;">
          You're receiving this because you subscribed to the new.vote newsletter (formerly the debate.report newsletter).
        </p>
        <p style="margin:0 0 14px 0;">
          ${unsubscribeUrl
            ? `<a href="${esc(unsubscribeUrl)}" style="display:inline-block;padding:8px 16px;border-radius:8px;background:#e2e8f0;color:#1e293b;font-weight:600;text-decoration:none;">Unsubscribe or delete my details</a>`
            : `<span style="color:#94a3b8;">[Test copy: subscribers get an “Unsubscribe or delete my details” button here.]</span>`}
        </p>
        <p style="margin:0 0 8px 0;">
          new.vote is made and run by <strong style="color:#334155;">Debate Report Limited</strong>,
          a private limited company registered in Scotland, company number SC858643.
        </p>
        <p style="margin:0;">
          <a href="${BASE_URL}/about" style="color:#64748b;">About us</a> ·
          <a href="${BASE_URL}/privacy" style="color:#64748b;">Privacy policy</a> ·
          <a href="${BASE_URL}/terms" style="color:#64748b;">Terms</a> ·
          <a href="${BASE_URL}/contact" style="color:#64748b;">Contact us</a>
        </p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

export function renderIssueText(issue: Pick<Issue, 'id' | 'title' | 'intro_html' | 'cover_color'>, topics: Topic[], unsubscribeUrl: string | null, name?: string | null): string {
  return [
    `new.vote · ${issue.title}`, '', greeting(name), '',
    issue.intro_html.trim() ? textOf(issue.intro_html) + '\n' : '',
    topics.length > 1 ? `In this issue:\n${topics.map(t => `- ${t.title}`).join('\n')}\n` : '',
    ...topics.map(t => `${t.title}\n${fmtDate(t.topic_date)}\n\n${emailBody(t).text}\n${t.image_credit ? `(Picture: ${t.image_credit.user} on ${t.image_credit.source})\n` : ''}`),
    `View in your browser: ${issueUrl(issue.id)}`, '',
    `You're receiving this because you subscribed to the new.vote newsletter (formerly the debate.report newsletter).`,
    unsubscribeUrl ? `Unsubscribe, or delete your details: ${unsubscribeUrl}` : '[Test copy: subscribers get an unsubscribe link here.]', '',
    'new.vote is made and run by Debate Report Limited, a private limited company registered in Scotland, company number SC858643.',
    `About: ${BASE_URL}/about · Privacy: ${BASE_URL}/privacy · Contact: ${BASE_URL}/contact`,
  ].filter(x => x !== '').join('\n');
}

export const TOPIC_COLS = `id, title, image_path, image_credit, to_char(topic_date, 'YYYY-MM-DD') AS topic_date, body_html, issue_id, position,
  slug, published_at, excerpt, email_mode`;

export async function loadIssue(id: string): Promise<{ issue: Issue; topics: Topic[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { rows: [issue] } = await pool.query('SELECT * FROM newsletter_issues WHERE id = $1', [id]);
  if (!issue) return null;
  const { rows: topics } = await pool.query(
    `SELECT ${TOPIC_COLS} FROM newsletter_topics WHERE issue_id = $1 ORDER BY position, topic_date DESC`, [id]);
  return { issue, topics };
}

type Message = { To: string; Subject: string; HtmlBody: string; TextBody: string; unsubscribeUrl: string | null; oneClickUrl?: string | null };

// Send in Postmark batches (up to 500 per call). Returns how many were accepted.
export async function sendMessages(messages: Message[]): Promise<{ sent: number; failed: string[] }> {
  if (!TOKEN) return { sent: 0, failed: messages.map(m => m.To) };
  let sent = 0;
  const failed: string[] = [];
  for (let i = 0; i < messages.length; i += 500) {
    const chunk = messages.slice(i, i + 500);
    try {
      const res = await fetch(`${POSTMARK_API}/email/batch`, {
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-Postmark-Server-Token': TOKEN },
        body: JSON.stringify(chunk.map(m => ({
          From: `"${FROM_NAME}" <${FROM}>`, To: m.To, Subject: m.Subject, HtmlBody: m.HtmlBody, TextBody: m.TextBody,
          MessageStream: STREAM, TrackOpens: false, TrackLinks: 'None',
          // The mail app's own Unsubscribe button: one click (RFC 8058) where we have a token, else our page.
          // (While Postmark manages unsubscribes on the stream, it replaces these with its own.)
          Headers: m.oneClickUrl
            ? [{ Name: 'List-Unsubscribe', Value: `<${m.oneClickUrl}>` }, { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' }]
            : m.unsubscribeUrl ? [{ Name: 'List-Unsubscribe', Value: `<${m.unsubscribeUrl}>` }] : [],
        }))),
      });
      if (!res.ok) { console.error('[newsletter] batch', res.status, await res.text()); failed.push(...chunk.map(m => m.To)); continue; }
      const results = await res.json() as { ErrorCode: number; To?: string; Message: string }[];
      results.forEach((r, j) => {
        if (r.ErrorCode === 0) sent++;
        else { failed.push(chunk[j].To); console.error('[newsletter]', r.ErrorCode, r.Message); }
      });
    } catch (err) {
      console.error('[newsletter] batch', err);
      failed.push(...chunk.map(m => m.To));
    }
  }
  return { sent, failed };
}

export const unsubscribeUrlFor = (token: string) => `${BASE_URL}/blog/unsubscribe?token=${encodeURIComponent(token)}`;
export const oneClickUrlFor = (token: string) => `${BASE_URL}/api/blog/unsubscribe/one-click?token=${encodeURIComponent(token)}`;

// Lines like "jane@example.org", "Jane Doe <jane@example.org>", "jane@example.org, Jane Doe"
// or a CSV row with the email in any column.
export function parseSubscribers(text: string): { email: string; name: string | null }[] {
  const out = new Map<string, string | null>();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    if (!m) continue;
    const email = m[0].toLowerCase();
    const rest = line.replace(m[0], '').replace(/[<>"]/g, '').split(/[,;\t]/).map(s => s.trim()).filter(s => s && !/^(true|false|yes|no|\d+)$/i.test(s));
    if (!out.has(email)) out.set(email, rest[0]?.slice(0, 120) || null);
  }
  return [...out].map(([email, name]) => ({ email, name }));
}

export type TopicInput = { title?: unknown; topic_date?: unknown; body_html?: unknown; image_path?: unknown; image_credit?: unknown; slug?: unknown; excerpt?: unknown };
type TopicValues = { title: string; topic_date: string; body_html: string; image_path: string | null; image_credit: Credit | null; slug: string | null; excerpt: string | null };

/** A web address no other post has: the one asked for, else -2, -3… after it. */
export async function freeSlug(want: string, exceptId: string | null): Promise<string> {
  const base = isSlug(want) ? want : slugify(want);
  for (let n = 1; n < 100; n++) {
    const s = n === 1 ? base : `${base.slice(0, 76)}-${n}`;
    const { rowCount } = await pool.query('SELECT 1 FROM newsletter_topics WHERE slug = $1 AND id IS DISTINCT FROM $2', [s, exceptId]);
    if (!rowCount) return s;
  }
  return `${base.slice(0, 70)}-${Date.now().toString(36)}`;
}

// Check a topic's fields; returns an error message or the clean values
export function topicFields(b: TopicInput): string | TopicValues {
  const title = typeof b.title === 'string' ? b.title.trim().slice(0, 200) : '';
  if (!title) return 'A title is required';
  const topic_date = typeof b.topic_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.topic_date) ? b.topic_date : new Date().toISOString().slice(0, 10);
  const body_html = typeof b.body_html === 'string' ? b.body_html.slice(0, 100_000) : '';
  const image_path = typeof b.image_path === 'string' && /^\/uploads\/newsletter\/[\w.-]+$|^https:\/\/\S+$/.test(b.image_path) ? b.image_path : null;
  // A credit only for a picture from the library, pointing at the picture's Pixabay page
  const c = b.image_credit as Record<string, unknown> | null | undefined;
  const image_credit: Credit | null = image_path && c && typeof c === 'object' && c.source === 'Pixabay'
    && typeof c.user === 'string' && c.user.trim() && typeof c.url === 'string' && /^https:\/\/([\w-]+\.)?pixabay\.com\/\S*$/.test(c.url)
    ? { source: 'Pixabay', user: c.user.trim().slice(0, 100), url: c.url.slice(0, 300) } : null;
  const slug = typeof b.slug === 'string' && b.slug.trim() ? b.slug.trim().toLowerCase() : null;
  if (slug && !isSlug(slug)) return 'The web address can only have small letters, numbers and dashes, such as why-i-started-new-vote';
  const excerpt = typeof b.excerpt === 'string' && b.excerpt.trim() ? b.excerpt.trim().replace(/\s+/g, ' ').slice(0, 400) : null;
  return { title, topic_date, body_html, image_path, image_credit, slug, excerpt };
}

