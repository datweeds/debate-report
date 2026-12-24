'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

// Share a debate's address: the device's own share sheet where there is one, email, WhatsApp and
// others, or copy the link. A sealed debate's title isn't put in the message (it's end-to-end
// encrypted), and a debate not open to everyone says who will be able to see it.
const noop = () => () => {};
export default function ShareDebate({ resolutionId, title, sealed, audience }: {
  resolutionId: string; title: string; sealed: boolean; audience: 'everyone' | 'signed_in' | 'members';
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  // The device's own share sheet (phones, some browsers)
  const canNative = useSyncExternalStore(noop, () => typeof navigator.share === 'function', () => false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onClick = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onClick); };
  }, [open]);

  const url = typeof window !== 'undefined' ? `${window.location.origin}/chamber?resolution=${resolutionId}` : '';
  const subject = sealed ? 'A debate on new.vote' : `Debate: ${title}`;
  const text = sealed ? 'Join this debate on new.vote' : `Join the debate on new.vote: “${title}”`;
  const e = encodeURIComponent;
  const links: { label: string; href: string; icon: string }[] = [
    { label: 'Email', icon: '✉️', href: `mailto:?subject=${e(subject)}&body=${e(`${text}\n\n${url}`)}` },
    { label: 'WhatsApp', icon: '💬', href: `https://wa.me/?text=${e(`${text} ${url}`)}` },
    { label: 'X', icon: '𝕏', href: `https://x.com/intent/post?text=${e(text)}&url=${e(url)}` },
    { label: 'Facebook', icon: 'f', href: `https://www.facebook.com/sharer/sharer.php?u=${e(url)}` },
    { label: 'LinkedIn', icon: 'in', href: `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}` },
    { label: 'Telegram', icon: '✈️', href: `https://t.me/share/url?url=${e(url)}&text=${e(text)}` },
  ];

  async function copy() {
    try { await navigator.clipboard.writeText(url); }
    catch {
      const ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } finally { ta.remove(); }
    }
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  }
  async function native() {
    try { await navigator.share({ title: subject, text, url }); setOpen(false); } catch { /* dismissed */ }
  }

  const item = 'flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-300 transition-colors hover:bg-blue-500/10 hover:text-slate-100';
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(o => !o)} title="Share this debate" aria-haspopup="menu" aria-expanded={open}
        className="flex items-center gap-1 rounded px-2 py-1.5 text-xs font-bold bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200 transition-colors">
        <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186Zm0-12.814a2.25 2.25 0 1 0 3.933-2.185 2.25 2.25 0 0 0-3.933 2.185Z" />
        </svg>
        <span className="hidden sm:inline">Share</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-1.5 w-60 overflow-hidden rounded-xl border border-blue-900/30 bg-dr-card py-1 shadow-xl shadow-black/40">
          {canNative && (
            <button role="menuitem" className={item} onClick={native}><span className="w-5 text-center">📤</span>Share…</button>
          )}
          <button role="menuitem" className={item} onClick={copy}>
            <span className="w-5 text-center">🔗</span>{copied ? 'Link copied ✓' : 'Copy link'}
          </button>
          {links.map(l => (
            <a key={l.label} role="menuitem" className={item} href={l.href} target={l.label === 'Email' ? undefined : '_blank'} rel="noopener noreferrer" onClick={() => setOpen(false)}>
              <span className="w-5 text-center text-xs font-bold text-slate-400">{l.icon}</span>{l.label}
            </a>
          ))}
          {audience !== 'everyone' && (
            <p className="border-t border-blue-900/20 px-3.5 pt-2 pb-1.5 text-[11px] leading-snug text-slate-500">
              {audience === 'signed_in'
                ? 'Only signed-in users can read this debate: people you share it with will be asked to log in or join.'
                : 'This debate isn’t open to everyone: only people who can already open it will see it.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
