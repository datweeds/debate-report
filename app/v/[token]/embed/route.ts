import { NextRequest } from 'next/server';
import { publishedVideo } from '@/lib/video/published';

type Params = { params: Promise<{ token: string }> };
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });

// The player alone, for embedding on other sites (public links only). next.config.ts lets any site frame this path.
export async function GET(_req: NextRequest, { params }: Params) {
  const { token } = await params;
  const v = await publishedVideo(token, null);
  const page = (body: string, status = 200) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${v ? esc(v.title) : 'Video'}</title>
<style>html,body{margin:0;height:100%;background:#000;color:#cbd5e1;font:14px system-ui,sans-serif}video{width:100%;height:100%;display:block}
.msg{display:flex;height:100%;align-items:center;justify-content:center;text-align:center;padding:16px}a{color:#60a5fa}
.note{position:absolute;left:8px;top:8px;font-size:11px;opacity:.75;pointer-events:none}</style></head><body>${body}</body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' } });
  if (!v || v.visibility !== 'public') return page('<div class="msg">This video isn’t available.</div>', 404);
  const src = `/api/v/${encodeURIComponent(token)}`;
  return page(`<video controls preload="metadata" poster="${src}/poster" title="${esc(v.title)}">
<source src="${src}/video" type="video/mp4"><track kind="captions" src="${src}/captions" srclang="en" label="English" default></video>
<noscript><div class="msg"><a href="/v/${esc(token)}" target="_blank" rel="noopener">Watch on new.vote</a></div></noscript>
<span class="note" aria-hidden="true">${v.narrator.startsWith('Narrated by an AI') ? 'AI-narrated' : esc(v.narrator)} · as of ${esc(day(v.capturedAt))}</span>`);
}
