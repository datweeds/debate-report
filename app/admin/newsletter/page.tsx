'use client';

import { COVERS, DEFAULT_COVER } from '@/lib/newsletterCovers';

import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanHtml } from '@/lib/cleanHtml';
import StockImagePicker from '@/components/societies/StockImagePicker';
import { postPath, postUrl, slugify, summaryOf, textOf } from '@/lib/blogText';

// Blog and newsletter (Admin): write posts, publish them on the blog, share them,
// and gather unsent ones into an issue: preview, test and send it. Sending
// archives the issue and publishes its posts.

type Topic = {
  id: string; title: string; image_path: string | null; image_credit: Credit | null; topic_date: string; body_html: string;
  issue_id: string | null; position: number; issue_title: string | null; issue_status: 'draft' | 'sending' | 'sent' | null;
  slug: string; published_at: string | null; excerpt: string | null; email_mode: 'full' | 'summary';
};
type Credit = { source: 'Pixabay'; user: string; url: string };
type Issue = {
  id: string; title: string; subject: string | null; intro_html: string; cover_color?: string | null; status: 'draft' | 'sending' | 'sent';
  sent_at: string | null; sent_count: number; failed_count: number; created_at: string; topic_count: number;
};
type Data = { topics: Topic[]; issues: Issue[]; subscribers: { active: number; total: number }; myEmail: string | null };

// What went wrong, in words: an expired sign-in says so, and how to keep what's on screen
const EXPIRED = 'Your sign-in has expired. Sign in again in another tab, then come back and try again: what you’ve typed here is kept.';
const why = (status: number, d: { error?: string }, fallback: string) => status === 401 ? EXPIRED : (d.error ?? fallback);

// The address test copies go to: the last one used on this device, else your account's email
const TEST_KEY = 'dr_newsletter_test_to';
function savedTestAddress(fallback: string | null): string {
  try { return localStorage.getItem(TEST_KEY) || fallback || ''; } catch { return fallback || ''; }
}

const input = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none';
const btn = 'rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors';
const ghost = 'rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500 hover:text-slate-100 disabled:opacity-40 transition-colors';
const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const today = () => new Date().toISOString().slice(0, 10);

function BlogChip({ t }: { t: Topic }) {
  return t.published_at
    ? <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300">On the blog</span>
    : <span className="rounded-full border border-slate-600 bg-slate-800/60 px-2 py-0.5 text-[10px] font-semibold text-slate-400">Not on the blog</span>;
}
function Chip({ t }: { t: Topic }) {
  if (!t.issue_id) return <span className="rounded-full border border-emerald-600/40 bg-emerald-600/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">Newsletter: not yet sent</span>;
  if (t.issue_status === 'draft') return <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">In draft · {t.issue_title}</span>;
  return <span className="rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400">Sent · {t.issue_title}</span>;
}

// ── Topic editor ──────────────────────────────────────────────────────────────

function TopicForm({ topic, onDone }: { topic: Topic | null; onDone: (saved: boolean) => void }) {
  const [title, setTitle] = useState(topic?.title ?? '');
  const [date, setDate] = useState(topic?.topic_date ?? today());
  const [image, setImage] = useState<string | null>(topic?.image_path ?? null);
  const [credit, setCredit] = useState<Credit | null>(topic?.image_credit ?? null);
  const [body, setBody] = useState(topic?.body_html ?? '');
  const [excerpt, setExcerpt] = useState(topic?.excerpt ?? '');
  const [slug, setSlug] = useState(topic?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(!!topic);
  const published = !!topic?.published_at;
  const sentAlready = !!topic?.issue_id && topic.issue_status !== 'draft';
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(f: File) {
    setBusy(true); setErr('');
    const fd = new FormData(); fd.append('image', f);
    const r = await fetch('/api/admin/newsletter/image', { method: 'POST', body: fd });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setImage(d.imagePath); setCredit(null); } else setErr(why(r.status, d, 'Upload failed'));
  }
  // A picture from the library Society Admins use (Pixabay), credited under it
  async function pickStock(h: { id: number }): Promise<string | null> {
    const r = await fetch('/api/admin/newsletter/image/stock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: h.id }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return d.error ?? 'Couldn’t use that picture';
    setImage(d.imagePath); setCredit(d.credit ?? null);
    return null;
  }
  async function save() {
    setBusy(true); setErr('');
    const r = await fetch(topic ? `/api/admin/newsletter/topics/${topic.id}` : '/api/admin/newsletter/topics', {
      method: topic ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, topic_date: date, image_path: image, image_credit: image ? credit : null, body_html: body, excerpt, ...(published ? {} : { slug: slug || slugify(title) }) }),
    });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) onDone(true); else setErr(why(r.status, d, 'Could not save'));
  }

  return (
    <div className="card-dr space-y-3 p-5">
      <h2 className="text-sm font-semibold text-slate-200">{topic ? 'Edit post' : 'New post'}</h2>
      {sentAlready && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">This post has been sent in “{topic!.issue_title}”. Changes show on the blog and the issue’s web page; the emails already sent stay as they were.</p>}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <input value={title} onChange={e => { setTitle(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} maxLength={200} placeholder="Title" className={input} />
        <input type="date" value={date} onChange={e => setDate(e.target.value)} className={`${input} sm:w-44`} aria-label="Date" />
      </div>
      <div>
        {image && (
          <div className="mb-2 w-1/2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt="" className="w-full rounded-lg border border-slate-700" />
            {credit && <p className="mt-1 text-[11px] text-slate-500">Picture: <a href={credit.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{credit.user}</a> on {credit.source}</p>}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className={ghost}>{image ? 'Replace image' : 'Add image'}</button>
          <StockImagePicker initialText={title} onPick={pickStock} label="Find an image" creditNote="the photographer is credited under the picture" />
          {image && <button type="button" onClick={() => { setImage(null); setCredit(null); }} className="text-xs text-rose-400 hover:text-rose-300">Remove image</button>}
          <span className="text-[11px] text-slate-600">A post needs an image to be published on the blog. JPEG, PNG, WebP or GIF, up to 5 MB. On the blog it’s across the top; in the newsletter it takes half the width, with the text beside and under it.</span>
        </div>
      </div>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className="text-xs text-slate-400">Body (HTML: &lt;p&gt;, &lt;h3&gt;, &lt;strong&gt;, &lt;em&gt;, &lt;a href&gt;, &lt;ul&gt;&lt;li&gt;, &lt;img&gt;…)</label>
          <button type="button" onClick={() => setPreview(p => !p)} className="text-xs text-blue-400 hover:underline">{preview ? 'Edit' : 'Preview'}</button>
        </div>
        {preview
          ? <div className="min-h-40 rounded-lg border border-slate-700 bg-slate-900/60 px-4 py-3">
              {image && (
                <figure className="float-left mb-3 mr-5 mt-1 w-1/2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image} alt="" className="w-full rounded-lg" />
                  {credit && <figcaption className="mt-1 text-[11px] text-slate-500">Picture: {credit.user} on {credit.source}</figcaption>}
                </figure>
              )}
              <h3 className="mb-2 text-lg font-bold text-slate-100">{title || 'Title'}</h3>
              <div className="prose-dark" dangerouslySetInnerHTML={{ __html: cleanHtml(body) }} />
              <div className="clear-both" />
            </div>
          : <textarea value={body} onChange={e => setBody(e.target.value)} rows={12} spellCheck placeholder={'<p>What happened, and why it matters.</p>\n<p><a href="https://new.vote/features">Read more</a></p>'} className={`${input} font-mono text-xs`} />}
        <p className="mt-1 text-[11px] text-slate-600">Scripts and embedded frames are removed when the newsletter is sent.</p>
      </div>
      <label className="block text-xs text-slate-400">Summary (optional: for the blog list, link previews and social posts; empty uses the first paragraph)
        <textarea value={excerpt} onChange={e => setExcerpt(e.target.value)} rows={2} maxLength={400} className={`${input} mt-1`} placeholder={summaryOf({ body_html: body }, 200) || 'One or two sentences'} /></label>
      <label className="block text-xs text-slate-400">Web address
        {published
          ? <span className="mt-1 block text-sm text-slate-300">new.vote{postPath(slug)} <span className="text-[11px] text-slate-500">(fixed now it’s published, so links to it keep working)</span></span>
          : <span className="mt-1 flex items-center gap-1 text-sm text-slate-500">new.vote/blog/<input value={slug} onChange={e => { setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-')); setSlugTouched(true); }} maxLength={80} className={`${input} py-1`} /></span>}
      </label>
      {err && <p className="text-xs text-rose-300">{err}</p>}
      <div className="flex justify-end gap-2">
        <button onClick={() => onDone(false)} className="px-2 text-sm text-slate-500 hover:text-slate-300">Cancel</button>
        <button onClick={save} disabled={busy || !title.trim()} className={btn}>{busy ? 'Saving…' : 'Save post'}</button>
      </div>
    </div>
  );
}

// ── Issue editor ──────────────────────────────────────────────────────────────

function IssueForm({ issue, topics, onDone }: { issue: Issue | null; topics: Topic[]; onDone: (saved: boolean) => void }) {
  const [title, setTitle] = useState(issue?.title ?? '');
  const [subject, setSubject] = useState(issue?.subject ?? '');
  const [intro, setIntro] = useState(issue?.intro_html ?? '');
  const [cover, setCover] = useState(issue?.cover_color ?? DEFAULT_COVER);
  const [chosen, setChosen] = useState<string[]>(
    issue ? topics.filter(t => t.issue_id === issue.id).sort((a, b) => a.position - b.position).map(t => t.id) : []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // Topics that can go in: unused ones, and this issue's own
  const pickable = topics.filter(t => !t.issue_id || (issue && t.issue_id === issue.id));
  const byId = new Map(topics.map(t => [t.id, t]));

  const toggle = (id: string) => setChosen(c => c.includes(id) ? c.filter(x => x !== id) : [...c, id]);
  const move = (i: number, d: number) => setChosen(c => { const n = [...c]; const j = i + d; if (j < 0 || j >= n.length) return c; [n[i], n[j]] = [n[j], n[i]]; return n; });

  async function save() {
    setBusy(true); setErr('');
    const r = await fetch(issue ? `/api/admin/newsletter/issues/${issue.id}` : '/api/admin/newsletter/issues', {
      method: issue ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, subject, intro_html: intro, cover_color: cover, topicIds: chosen }),
    });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(why(r.status, d, 'Could not save')); return; }
    if (d.skipped) window.alert(`${d.skipped} post(s) were already in another issue and were left out.`);
    onDone(true);
  }

  return (
    <div className="card-dr space-y-3 p-5">
      <h2 className="text-sm font-semibold text-slate-200">{issue ? 'Edit issue' : 'New issue'}</h2>
      <input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} placeholder='Issue name, e.g. "Issue 1 · December 2026"' className={input} />
      <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={250} placeholder="Email subject (optional: defaults to new.vote · issue name)" className={input} />
      <textarea value={intro} onChange={e => setIntro(e.target.value)} rows={3} placeholder="Introduction for the title page (optional, HTML)" className={`${input} font-mono text-xs`} />
      <div>
        <p className="mb-1.5 text-xs text-slate-400">Title page colour: the band at the top with the issue name, greeting, intro and “In this issue”</p>
        <div role="radiogroup" aria-label="Title page colour" className="flex flex-wrap gap-2">
          {COVERS.map(c => (
            <button key={c.key} type="button" role="radio" aria-checked={cover === c.key} onClick={() => setCover(c.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ring-offset-2 ring-offset-slate-900 ${cover === c.key ? 'ring-2 ring-blue-400' : ''}`}
              style={{ background: c.bg, color: c.fg }}>{c.label}</button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-xs text-slate-400">Posts in this issue ({chosen.length}), in order. Sending puts any not yet on the blog there too.</p>
        {chosen.length > 0 && (
          <ol className="mb-3 space-y-1">
            {chosen.map((id, i) => (
              <li key={id} className="flex items-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/5 px-3 py-1.5 text-sm text-slate-200">
                <span className="w-5 text-xs text-slate-500">{i + 1}.</span>
                <span className="flex-1 truncate">{byId.get(id)?.title}</span>
                <button onClick={() => move(i, -1)} disabled={i === 0} className="px-1 text-slate-500 hover:text-slate-200 disabled:opacity-30" aria-label="Move up">↑</button>
                <button onClick={() => move(i, 1)} disabled={i === chosen.length - 1} className="px-1 text-slate-500 hover:text-slate-200 disabled:opacity-30" aria-label="Move down">↓</button>
                <button onClick={() => toggle(id)} className="px-1 text-xs text-rose-400 hover:text-rose-300">Remove</button>
              </li>
            ))}
          </ol>
        )}
        {pickable.filter(t => !chosen.includes(t.id)).length === 0 ? (
          <p className="text-xs text-slate-600">No other posts are waiting to be sent. Write one in the Posts tab.</p>
        ) : (
          <ul className="max-h-60 space-y-1 overflow-auto">
            {pickable.filter(t => !chosen.includes(t.id)).map(t => (
              <li key={t.id}>
                <button onClick={() => toggle(t.id)} className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm text-slate-300 hover:bg-slate-800/60">
                  <span className="text-emerald-400">+</span>
                  <span className="flex-1 truncate">{t.title}</span>
                  <span className="text-xs text-slate-600">{day(t.topic_date)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {err && <p className="text-xs text-rose-300">{err}</p>}
      <div className="flex justify-end gap-2">
        <button onClick={() => onDone(false)} className="px-2 text-sm text-slate-500 hover:text-slate-300">Cancel</button>
        <button onClick={save} disabled={busy || !title.trim()} className={btn}>{busy ? 'Saving…' : 'Save issue'}</button>
      </div>
    </div>
  );
}

// ── A draft issue: preview, test, send ─────────────────────────────────────────

function IssueCard({ issue, subscribers, myEmail, onEdit, onChanged }: { issue: Issue; subscribers: number; myEmail: string | null; onEdit: () => void; onChanged: () => void }) {
  const [html, setHtml] = useState<string | null>(null);
  const [testTo, setTestTo] = useState('');
  useEffect(() => { setTestTo(savedTestAddress(myEmail)); }, [myEmail]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const sent = issue.status !== 'draft';

  const [previewing, setPreviewing] = useState(false);
  async function preview() {
    if (html) { setHtml(null); return; }
    setPreviewing(true); setMsg('');
    const r = await fetch(`/api/admin/newsletter/issues/${issue.id}`, { cache: 'no-store' }).catch(() => null);
    setPreviewing(false);
    if (!r) { setMsg('The preview couldn’t be loaded: check your connection and try again.'); return; }
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.html) setHtml(d.html); else setMsg(why(r.status, d, 'The preview couldn’t be loaded.'));
  }
  async function send(body: object, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true); setMsg('');
    const r = await fetch(`/api/admin/newsletter/issues/${issue.id}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg(why(r.status, d, 'Could not send')); return; }
    if (d.test) {
      try { localStorage.setItem(TEST_KEY, d.test); } catch {}
      setMsg(`Test sent to ${d.test}. Check your inbox (and spam folder) before sending to everyone.`);
    }
    else { setMsg(`Sent to ${d.sent} of ${d.subscribers} subscribers${d.failed ? ` (${d.failed} failed)` : ''}. The issue is now archived.`); onChanged(); }
  }
  async function remove() {
    if (!window.confirm('Delete this draft? Its posts can go in another issue.')) return;
    const r = await fetch(`/api/admin/newsletter/issues/${issue.id}`, { method: 'DELETE' });
    if (r.ok) onChanged();
  }

  return (
    <div className={`card-dr space-y-3 p-5 ${sent ? 'opacity-90' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-base font-semibold text-slate-100">{issue.title}</p>
          <p className="text-xs text-slate-500">
            {issue.topic_count} post{issue.topic_count === 1 ? '' : 's'}
            {sent && issue.sent_at ? ` · sent ${day(issue.sent_at)} to ${issue.sent_count}${issue.failed_count ? ` (${issue.failed_count} failed)` : ''}` : ` · draft, started ${day(issue.created_at)}`}
          </p>
        </div>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${sent ? 'border-slate-600 bg-slate-800 text-slate-400' : 'border-amber-500/40 bg-amber-500/10 text-amber-300'}`}>
          {sent ? 'Archived' : 'Draft'}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={preview} disabled={previewing} className={ghost}>{previewing ? 'Loading preview…' : html ? 'Hide preview' : 'Preview email'}</button>
        {sent ? (
          <a href={`/newsletter/${issue.id}`} target="_blank" rel="noopener noreferrer" className={ghost}>View on the web ↗</a>
        ) : (
          <>
            <button onClick={onEdit} className={ghost}>Edit</button>
            <button onClick={remove} className="text-xs text-rose-400 hover:text-rose-300">Delete draft</button>
          </>
        )}
      </div>
      {html && <iframe title={`Preview of ${issue.title}`} srcDoc={html} sandbox="" className="h-[32rem] w-full rounded-lg border border-slate-700 bg-white" />}
      {!sent && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
          <input value={testTo} onChange={e => setTestTo(e.target.value)} type="email" placeholder="Your email address" aria-label="Send a test copy to"
            className={`${input} max-w-xs py-1.5 text-xs`} />
          <button onClick={() => send({ test: testTo })} disabled={busy || !testTo.includes('@') || !issue.topic_count} className={ghost}
            title="Sends one copy, marked [Test], to this address only. The issue stays a draft.">
            Send test to me
          </button>
          <span className="flex-1" />
          <button onClick={() => send({ confirm: true }, `Send "${issue.title}" to ${subscribers} subscriber${subscribers === 1 ? '' : 's'}? This can't be undone, and the issue will be archived.`)}
            disabled={busy || !issue.topic_count || subscribers === 0} className={btn}>
            {busy ? 'Sending…' : `Send to ${subscribers} subscriber${subscribers === 1 ? '' : 's'}`}
          </button>
        </div>
      )}
      {msg && <p role="status" className={`text-xs ${/^(Test sent|Sent to)/.test(msg) ? 'text-emerald-300' : 'text-amber-300'}`}>{msg}</p>}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function NewsletterAdminPage() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<'topics' | 'issues' | 'subscribers'>('topics');
  const [sharing, setSharing] = useState<string | null>(null);
  const [editTopic, setEditTopic] = useState<Topic | null | 'new'>(null);
  const [editIssue, setEditIssue] = useState<Issue | null | 'new'>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [paste, setPaste] = useState('');
  const [importMsg, setImportMsg] = useState('');

  const load = useCallback(async () => {
    const r = await fetch('/api/admin/newsletter');
    if (r.ok) setData(await r.json());
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function removeTopic(t: Topic) {
    if (!window.confirm(`Delete "${t.title}"?`)) return;
    const r = await fetch(`/api/admin/newsletter/topics/${t.id}`, { method: 'DELETE' });
    if (r.ok) load(); else window.alert((await r.json().catch(() => ({}))).error ?? 'Could not delete');
  }
  async function setPublished(t: Topic, publish: boolean) {
    if (!publish && !window.confirm(`Take “${t.title}” off the blog? Its link stops working until it’s published again.`)) return;
    const r = await fetch(`/api/admin/newsletter/topics/${t.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ publish }) });
    if (r.ok) load(); else window.alert((await r.json().catch(() => ({}))).error ?? 'Could not change it');
  }
  async function importSubs() {
    setImportMsg('');
    const r = await fetch('/api/admin/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscribers: paste }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setImportMsg(d.error ?? 'Could not import'); return; }
    setImportMsg(`Found ${d.found} address${d.found === 1 ? '' : 'es'}: ${d.added} added, ${d.existing} already on the list${d.named ? ` (${d.named} given a name)` : ''}.`);
    setPaste(''); load();
  }

  if (!data) return <div className="min-h-screen bg-dr-base px-4 py-10"><div className="mx-auto h-64 max-w-4xl animate-pulse rounded-2xl bg-slate-800/40" /></div>;
  const topics = data.topics.filter(t => showArchived || !t.issue_id || t.issue_status === 'draft');
  const archivedCount = data.topics.filter(t => t.issue_id && t.issue_status !== 'draft').length;

  return (
    <div className="min-h-screen bg-dr-base px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-100">Blog and newsletter</h1>
          <p className="mt-0.5 text-sm text-slate-500">Write posts and publish them on the <a href="/blog" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">blog</a>, share them, and gather them into an issue to send to {data.subscribers.active} subscriber{data.subscribers.active === 1 ? '' : 's'}.</p>
        </div>

        <div className="mb-6 flex gap-1 border-b border-slate-800">
          {([['topics', 'Posts'], ['issues', 'Newsletter issues'], ['subscribers', 'Subscribers']] as const).map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)}
              className={`-mb-px border-b-2 px-5 py-3 text-sm font-semibold transition-colors ${tab === id ? 'border-blue-500 text-blue-300' : 'border-transparent text-slate-500 hover:text-slate-300'}`}>
              {label}
            </button>
          ))}
        </div>

        {tab === 'topics' && (
          <div className="space-y-4">
            {editTopic ? (
              <TopicForm topic={editTopic === 'new' ? null : editTopic} onDone={saved => { setEditTopic(null); if (saved) load(); }} />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs text-slate-400">
                  <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /> Show posts already sent ({archivedCount})
                </label>
                <button onClick={() => setEditTopic('new')} className={btn}>+ New post</button>
              </div>
            )}
            {topics.length === 0 ? (
              <div className="card-dr p-10 text-center text-sm text-slate-500">No posts yet. Write the first one.</div>
            ) : (
              <ul className="space-y-2">
                {topics.map(t => {
                  const locked = !!t.issue_id && t.issue_status !== 'draft';
                  return (
                    <li key={t.id} className="card-dr p-4"><div className="flex items-start gap-3">
                      {t.image_path && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={t.image_path} alt="" className="h-14 w-20 flex-shrink-0 rounded-md object-cover" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-slate-100">{t.title}</p>
                          <BlogChip t={t} />
                          <Chip t={t} />
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">{day(t.topic_date)}{t.published_at ? ` · published ${day(t.published_at)}` : ''}</p>
                      </div>
                      <div className="flex flex-shrink-0 flex-wrap justify-end gap-2">
                        <a href={postPath(t.slug)} target="_blank" rel="noopener noreferrer" className={ghost}>{t.published_at ? 'View ↗' : 'Preview ↗'}</a>
                        {t.published_at
                          ? <>
                              <button onClick={() => setSharing(sharing === t.id ? null : t.id)} className={ghost}>{sharing === t.id ? 'Close sharing' : 'Share'}</button>
                              {!locked && <button onClick={() => setPublished(t, false)} className={ghost}>Unpublish</button>}
                            </>
                          : <button onClick={() => setPublished(t, true)} disabled={!t.image_path} title={t.image_path ? 'Put it on the blog now' : 'Add an image first'} className={ghost}>Publish</button>}
                        <button onClick={() => setEditTopic(t)} className={ghost}>Edit</button>
                        {!locked && <button onClick={() => removeTopic(t)} className="text-xs text-rose-400 hover:text-rose-300">Delete</button>}
                      </div>
                    </div>
                    {sharing === t.id && <SharePanel t={t} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {tab === 'issues' && (
          <div className="space-y-4">
            {editIssue ? (
              <IssueForm issue={editIssue === 'new' ? null : editIssue} topics={data.topics} onDone={saved => { setEditIssue(null); if (saved) load(); }} />
            ) : (
              <div className="flex justify-end"><button onClick={() => setEditIssue('new')} className={btn}>+ New issue</button></div>
            )}
            {data.issues.length === 0 ? (
              <div className="card-dr p-10 text-center text-sm text-slate-500">No issues yet. Write some topics, then start an issue.</div>
            ) : data.issues.map(i => (
              <IssueCard key={i.id} issue={i} subscribers={data.subscribers.active} myEmail={data.myEmail} onEdit={() => setEditIssue(i)} onChanged={load} />
            ))}
          </div>
        )}

        {tab === 'subscribers' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="card-dr p-5 text-center"><p className="text-3xl font-extrabold text-blue-400">{data.subscribers.active}</p><p className="mt-1 text-xs text-slate-500">Subscribed</p></div>
              <div className="card-dr p-5 text-center"><p className="text-3xl font-extrabold text-slate-400">{data.subscribers.total - data.subscribers.active}</p><p className="mt-1 text-xs text-slate-500">Unsubscribed</p></div>
            </div>
            <SubscriberList />
            <div className="card-dr space-y-3 p-5">
              <h2 className="text-sm font-semibold text-slate-200">Add subscribers</h2>
              <p className="text-xs text-slate-500">
                Paste email addresses, one per line: plain, &ldquo;Name &lt;email&gt;&rdquo;, or rows of a CSV export (e.g. the old debate.report user list).
                Addresses already on the list keep their status, so anyone who unsubscribed stays unsubscribed; a name is added if none was on file.
                Names are used to greet subscribers (&ldquo;Dear Jane,&rdquo;); without one, the email says &ldquo;Hello,&rdquo;.
              </p>
              <textarea value={paste} onChange={e => setPaste(e.target.value)} rows={8} placeholder={'jane@example.org\nJohn Smith <john@example.org>'} className={`${input} font-mono text-xs`} />
              <div className="flex items-center gap-3">
                <button onClick={importSubs} disabled={!paste.trim()} className={btn}>Add subscribers</button>
                {importMsg && <p role="status" className="text-xs text-emerald-300">{importMsg}</p>}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// The list itself: loaded only when asked for, and gone when hidden or the page is left
type Sub = { name: string | null; email: string; created_at: string; active: boolean; unsubscribed_at: string | null };
function SubscriberList() {
  const [subs, setSubs] = useState<Sub[] | null>(null);
  const [err, setErr] = useState('');
  const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  async function show() {
    setErr('');
    const r = await fetch('/api/admin/newsletter/subscribers', { cache: 'no-store' });
    if (r.ok) setSubs((await r.json()).subscribers); else setErr('Couldn’t load the list');
  }
  return (
    <div className="card-dr space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-200">Subscriber list</h2>
        <button onClick={() => subs ? setSubs(null) : void show()} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500">
          {subs ? 'Hide the list' : 'Show the list'}
        </button>
      </div>
      <p className="text-xs text-slate-500">Names and email addresses, only for checking and running the newsletter. The list loads only when you ask, and isn’t kept in your browser.</p>
      {err && <p className="text-xs text-rose-400">{err}</p>}
      {subs && (subs.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500"><tr><th className="py-1.5 pr-3 font-semibold">Name</th><th className="py-1.5 pr-3 font-semibold">Email</th><th className="py-1.5 pr-3 font-semibold">Subscribed</th><th className="py-1.5 font-semibold">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-800">
              {subs.map(s => (
                <tr key={s.email} className={s.active ? 'text-slate-300' : 'text-slate-500'}>
                  <td className="py-1.5 pr-3">{s.name || <span className="text-slate-600">–</span>}</td>
                  <td className="py-1.5 pr-3 break-all">{s.email}</td>
                  <td className="py-1.5 pr-3 whitespace-nowrap">{day(s.created_at)}</td>
                  <td className="py-1.5 whitespace-nowrap">{s.active ? 'Subscribed' : `Left ${s.unsubscribed_at ? day(s.unsubscribed_at) : ''}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="text-xs text-slate-500">No subscribers yet.</p>)}
    </div>
  );
}

// Sharing a published post: text ready for each site, and its share page opened with the link filled in.
// Each link says where the reader came from (utm_source), so visits from each site can be told apart.
function SharePanel({ t }: { t: Topic }) {
  const link = (site: string) => `${postUrl(t.slug)}?utm_source=${site}&utm_medium=social&utm_campaign=blog`;
  const [length, setLength] = useState<'summary' | 'full'>('summary');
  const summary = length === 'full' ? textOf(t.body_html) : summaryOf(t, 600);
  const sites = [
    { key: 'linkedin', name: 'LinkedIn', text: `${t.title}\n\n${summary}\n\n${link('linkedin')}`, limit: 3000,
      open: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link('linkedin'))}` },
    { key: 'x', name: 'X', text: `${t.title}\n\n${link('x')}`, limit: 280,
      open: `https://x.com/intent/post?text=${encodeURIComponent(t.title)}&url=${encodeURIComponent(link('x'))}` },
    { key: 'facebook', name: 'Facebook', text: `${t.title}\n\n${summary}\n\n${link('facebook')}`, limit: 63000,
      open: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link('facebook'))}` },
  ];
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(sites.map(x => [x.key, x.text])));
  const choose = (l: 'summary' | 'full') => {
    setLength(l);
    const body = l === 'full' ? textOf(t.body_html) : summaryOf(t, 600);
    setTexts(v => ({ ...v, linkedin: `${t.title}\n\n${body}\n\n${link('linkedin')}`, facebook: `${t.title}\n\n${body}\n\n${link('facebook')}` }));
  };
  const [copied, setCopied] = useState('');
  // X counts any link as 23 characters
  const count = (k: string, s: string) => k === 'x' ? s.replace(/https?:\/\/\S+/g, 'x'.repeat(23)).length : s.length;
  return (
    <div className="mt-3 space-y-3 border-t border-slate-800 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-slate-500">LinkedIn and Facebook text:</span>
        <span role="radiogroup" className="flex overflow-hidden rounded-md border border-slate-700 text-[11px]">
          {(['summary', 'full'] as const).map(l => (
            <button key={l} type="button" role="radio" aria-checked={length === l} onClick={() => choose(l)}
              className={`px-2 py-0.5 ${length === l ? 'bg-slate-700 text-slate-100' : 'text-slate-500 hover:text-slate-300'}`}>{l === 'summary' ? 'Summary (first paragraph)' : 'Full post'}</button>
          ))}
        </span>
      </div>
      <p className="text-[11px] text-slate-500">Copy the text, then open the site to post it (signed in as new.vote). The link shows the post’s title and picture.</p>
      {sites.map(x => {
        const n = count(x.key, texts[x.key]);
        return (
          <div key={x.key} className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">{x.name}</span>
              <span className={`text-[11px] ${n > x.limit ? 'text-rose-300' : 'text-slate-500'}`}>{n} / {x.limit}</span>
            </div>
            <textarea value={texts[x.key]} onChange={e => setTexts(v => ({ ...v, [x.key]: e.target.value }))} rows={x.key === 'x' ? 3 : 5} className={`${input} text-xs`} />
            <div className="flex gap-2">
              <button type="button" className={ghost} onClick={async () => { try { await navigator.clipboard.writeText(texts[x.key]); setCopied(x.key); } catch { setCopied(''); } }}>{copied === x.key ? 'Copied' : 'Copy text'}</button>
              <a href={x.key === 'x' ? `https://x.com/intent/post?text=${encodeURIComponent(texts.x)}` : x.open} target="_blank" rel="noopener noreferrer" className={ghost}>
                {x.key === 'x' ? 'Open X with this text ↗' : `Open ${x.name}, then paste ↗`}</a>
            </div>
          </div>
        );
      })}
    </div>
  );
}
