// Free stock pictures for Society images, from Pixabay (https://pixabay.com/api/docs/).
// Pixabay's terms: cache results for 24 hours, no permanent hotlinking (the chosen
// picture is downloaded to our server), and show where pictures come from.
// Thumbnails are passed through our server too, so browsers never contact Pixabay.
// Server-only.

export type StockHit = { id: number; preview: string; large: string; user: string; pageURL: string; tags: string };
export type StockResult = { id: number; tags: string; user: string; pageURL: string };

export const stockEnabled = () => !!process.env.PIXABAY_API_KEY;

const TTL = 24 * 3600 * 1000;
const PER_PAGE = 10;
const searches = new Map<string, { at: number; hits: StockHit[]; total: number }>();
const hitsById = new Map<number, { at: number; hit: StockHit }>();

function prune() {
  const now = Date.now();
  if (searches.size > 500) for (const [k, v] of searches) if (now - v.at > TTL) searches.delete(k);
  if (hitsById.size > 5000) for (const [k, v] of hitsById) if (now - v.at > TTL) hitsById.delete(k);
}

const STOP = new Set(('the and for with from into onto our your their this that these those are was were will can '
  + 'not but all any its it\'s about over under who what when where why how more most very just than then them they '
  + 'you we us his her him she has have had been being out off per via also each such own only same other some '
  + 'society societies group groups club team network forum association community uk scotland new').split(' '));

// The meaningful words of a name and tagline, in order, without repeats.
export function keywordsFrom(...texts: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of texts) {
    for (const w of (t ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)) {
      if (w.length < 3 || STOP.has(w) || /^\d+$/.test(w) || seen.has(w)) continue;
      seen.add(w); out.push(w);
    }
  }
  return out.slice(0, 6);
}

const pixabayUrl = (u: string) => {
  try { const h = new URL(u).hostname; return h === 'pixabay.com' || h.endsWith('.pixabay.com'); } catch { return false; }
};

function toHit(h: Record<string, unknown>): StockHit | null {
  const hit = {
    id: Number(h.id), preview: String(h.webformatURL ?? ''), large: String(h.largeImageURL ?? ''),
    user: String(h.user ?? ''), pageURL: String(h.pageURL ?? ''), tags: String(h.tags ?? ''),
  };
  if (!hit.id || !pixabayUrl(hit.preview) || !pixabayUrl(hit.large) || !pixabayUrl(hit.pageURL)) return null;
  hitsById.set(hit.id, { at: Date.now(), hit });
  return hit;
}

async function call(params: Record<string, string>): Promise<{ hits: StockHit[]; total: number }> {
  const u = new URL('https://pixabay.com/api/');
  u.searchParams.set('key', process.env.PIXABAY_API_KEY ?? '');
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
  if (r.status === 429) throw new Error('Picture search is busy: try again in a minute');
  if (!r.ok) throw new Error('Picture search isn’t available right now');
  const d = await r.json();
  const hits = (Array.isArray(d.hits) ? d.hits : []).map(toHit).filter(Boolean) as StockHit[];
  return { hits, total: Number(d.totalHits) || 0 };
}

async function search(q: string, page: number) {
  const key = `${q}|${page}`;
  const c = searches.get(key);
  if (c && Date.now() - c.at < TTL) return c;
  prune();
  const res = await call({
    q: q.slice(0, 100), image_type: 'photo', orientation: 'horizontal', safesearch: 'true',
    min_width: '1000', per_page: String(PER_PAGE), page: String(page), lang: 'en',
  });
  searches.set(key, { at: Date.now(), ...res });
  return res;
}

const publicHit = (h: StockHit): StockResult => ({ id: h.id, tags: h.tags, user: h.user, pageURL: h.pageURL });

// Search on the words; with several words and too few results, drop the last word
// (the tagline's words come after the name's) until there are enough.
export async function searchStock(text: string, page = 1): Promise<{ query: string; hits: StockResult[]; total: number }> {
  let words = keywordsFrom(text);
  if (!words.length) return { query: '', hits: [], total: 0 };
  for (;;) {
    const q = words.join(' ');
    const res = await search(q, page);
    if (res.hits.length >= PER_PAGE || words.length <= 1 || page > 1) {
      return { query: q, hits: res.hits.map(publicHit), total: Math.min(res.total, 500) };
    }
    words = words.slice(0, -1);
  }
}

// A picture from a recent search, or looked up again by its id.
export async function stockHit(id: number): Promise<StockHit | null> {
  const c = hitsById.get(id);
  if (c && Date.now() - c.at < TTL) return c.hit;
  const res = await call({ id: String(id) }).catch(() => null);
  return res?.hits.find(h => h.id === id) ?? null;
}

// Pixabay's picture server refuses bursts (429), so downloads go one at a time,
// wait and retry when refused, and previews are kept for a day (as Pixabay's terms allow).
const files = new Map<string, { at: number; bytes: Buffer; type: string }>();
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 1) await new Promise<void>(res => waiting.push(res));
  active++;
  try { return await fn(); } finally { active--; waiting.shift()?.(); }
}
const pause = (ms: number) => new Promise(res => setTimeout(res, ms));

// Download one of a picture's files, refusing anything that isn't a Pixabay image.
export async function fetchStockFile(url: string, maxBytes: number): Promise<{ bytes: Buffer; type: string } | null> {
  if (!pixabayUrl(url)) return null;
  const c = files.get(url);
  if (c && Date.now() - c.at < TTL) return c;
  const got = await slot(async () => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' }).catch(() => null);
      if (r?.status === 429) { await r.body?.cancel().catch(() => {}); await pause(800 * (attempt + 1)); continue; }
      if (!r?.ok) { await r?.body?.cancel().catch(() => {}); return null; }
      const type = (r.headers.get('content-type') ?? '').split(';')[0].trim();
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) { await r.body?.cancel().catch(() => {}); return null; }
      const bytes = Buffer.from(await r.arrayBuffer());
      return bytes.length && bytes.length <= maxBytes ? { bytes, type } : null;
    }
    return null;
  });
  // Keep previews (small) for a day; full-size pictures are only fetched once, when chosen
  if (got && got.bytes.length < 300 * 1024) {
    if (files.size > 400) for (const [k, v] of files) { if (Date.now() - v.at > TTL || files.size > 400) files.delete(k); }
    files.set(url, { at: Date.now(), ...got });
  }
  return got;
}

// A light per-user limit on searches (Pixabay's own limit is shared by the whole site).
const recent = new Map<string, number[]>();
export function searchAllowed(userId: string): boolean {
  const now = Date.now();
  const list = (recent.get(userId) ?? []).filter(t => now - t < 10 * 60 * 1000);
  if (list.length >= 60) { recent.set(userId, list); return false; }
  list.push(now); recent.set(userId, list);
  if (recent.size > 2000) for (const [k, v] of recent) if (!v.some(t => now - t < 600000)) recent.delete(k);
  return true;
}
