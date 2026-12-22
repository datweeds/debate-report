'use client';

import PublicOnlyNote, { PublicBadge } from '@/components/societies/PublicOnlyNote';
import ReportButton from '@/components/ReportButton';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import DocViewer from './DocViewer';
import ShareDialog from './ShareDialog';
import VersionsDialog from './VersionsDialog';
import NoteEditor from './NoteEditor';
import NoteViewer from './NoteViewer';
import PushButton, { type PushState } from '@/components/links/PushButton';
import LinkedDocuments from '@/components/links/LinkedDocuments';
import RefPopup from '@/components/refs/RefPopup';
import SecureAccessDialog from '@/components/sealed/SecureAccessDialog';
import { useSecureAccess } from '@/components/sealed/useSecureAccess';
import { keysFor, listKeys, newItemKeys, openItemText, sealItemText, sealItemTextOrNull, societyMembers, type ItemKeys } from '@/components/sealed/items';
import { itemAad, openBytes, sealBytes } from '@/lib/sealed/core';
import { Chip, type Swatch } from '@/components/tasks/shared';
import SwatchManager from '@/components/tasks/Managers';

type Folder = { id: string; name: string; item_count: number; seal_root: string | null; pushed?: PushState };
type Item = {
  id: string; kind: 'file' | 'link' | 'note'; title: string; description: string | null; url: string | null;
  file_name: string | null; mime_type: string | null; size_bytes: number | null; created_at: string;
  open_count: number; download_count: number; uploaded_by: string | null; uploader: string | null;
  protection: 'server' | 'sealed'; seal_root: string | null; is_public?: boolean;
  share_count?: number;   // working share links (admins only)
  pushed?: PushState;     // pushed to a linked Society, on its own or with its folder (admins only)
  // Collaboration: version, last update, and check-out status
  version?: number; version_count?: number; updated_at?: string | null; updated_by_handle?: string | null;
  checked_out_by?: string | null; checked_out_handle?: string | null; checked_out_at?: string | null;
  checked_in_handle?: string | null; checked_in_at?: string | null;
  tag_ids?: string[];                           // its document tags (none when sealed)
  folder_id?: string | null; folder_path?: string;   // where it is (Find shows the path)
};
type Data = {
  folderId: string | null; path: { id: string; name: string; seal_root: string | null }[]; folders: Folder[]; items: Item[];
  me: string | null; canPost: boolean; canModerate: boolean; canTakeDown: boolean; maxBytes: number; maxLabel: string;
  sealed: { id: string; epoch: number; pending: number } | null; canSeal: boolean;
  canMarkPublic?: boolean; publicOnly?: boolean; canCollaborate?: boolean;
  tags?: Swatch[]; canTag?: boolean;   // the Society's document tags; whether this person can put them on documents
  pushTo?: number;                     // how many Societies this one sends to (Society Admins)
  linkedTags?: (Swatch & { from: string })[];   // tags on documents linked Societies pushed here (top level)
};
type Found = { key: string; items: Item[]; total: number; limit: number };
const SEALED_FOLDER = 'Sealed folder: its documents (the files themselves, their titles, descriptions and links) and its folder names are end-to-end encrypted, so only members can read them, not new.vote. File types and sizes stay visible. Sealed documents can’t be moved or copied elsewhere, and there is no AI, abuse scanning or Sys Admin emergency access.';
const aadOf = (rootId: string) => itemAad('folder', rootId);

const inputCls = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none';

function bytes(n: number | null) {
  if (n == null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`;
}
const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dayTime = (d: string) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Row actions show as icons; the word (and any longer explanation) is the hover text
const ICON = {
  checkOut: 'M9 8.25H7.5a2.25 2.25 0 0 0-2.25 2.25v9a2.25 2.25 0 0 0 2.25 2.25h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25H15m0-3-3-3m0 0-3 3m3-3V15',
  checkIn: 'M9 8.25H7.5a2.25 2.25 0 0 0-2.25 2.25v9a2.25 2.25 0 0 0 2.25 2.25h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25H15M9 12l3 3m0 0 3-3m-3 3V2.25',
  versions: 'M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  download: 'M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3',
  globe: 'M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0 1 12 16.5a17.92 17.92 0 0 1-8.716-2.247m0 0A9.015 9.015 0 0 1 3 12c0-1.605.42-3.113 1.157-4.418',
  lock: 'M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z',
  share: 'M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186zm0-12.814a2.25 2.25 0 1 0 3.933-2.185 2.25 2.25 0 0 0-3.933 2.185z',
  move: 'M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5',
  edit: 'm16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z',
  tag: 'M9.568 3H5.25A2.25 2.25 0 0 0 3 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 0 0 5.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 0 0 9.568 3Z M6 6h.008v.008H6V6Z',
  trash: 'm14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0',
} as const;

const iconBtn = 'inline-flex items-center gap-0.5 rounded p-1 transition-colors hover:bg-slate-700/50 disabled:opacity-50';

function Glyph({ d }: { d: string }) {
  return (
    <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

/** An icon-only action: `label` is the hover text and what screen readers announce. */
function IconAction({ icon, label, hint, className, onClick, href, disabled, children }: {
  icon: keyof typeof ICON | 'seal'; label: string; hint?: string; className: string;
  onClick?: () => void; href?: string; disabled?: boolean; children?: ReactNode;
}) {
  const glyph = icon === 'seal' ? <span className="text-sm leading-none" aria-hidden>🔐</span> : <Glyph d={ICON[icon]} />;
  const props = { title: hint ? `${label}: ${hint}` : label, 'aria-label': label, className: `${iconBtn} ${className}` };
  return href
    ? <a href={href} {...props}>{glyph}{children}</a>
    : <button type="button" onClick={onClick} disabled={disabled} {...props}>{glyph}{children}</button>;
}

function TypeIcon({ item }: { item: Item }) {
  const label = item.kind === 'link' ? 'LINK' : item.kind === 'note' ? 'NOTE'
    : (item.file_name?.split('.').pop() ?? 'FILE').toUpperCase().slice(0, 4);
  const colour = item.kind === 'link' ? 'bg-sky-500/15 text-sky-300'
    : item.kind === 'note' ? 'bg-teal-500/15 text-teal-300'
    : item.mime_type === 'application/pdf' ? 'bg-rose-500/15 text-rose-300'
    : item.mime_type?.startsWith('image/') ? 'bg-violet-500/15 text-violet-300'
    : 'bg-emerald-500/15 text-emerald-300';
  return <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-[10px] font-bold ${colour}`}>{label}</span>;
}

// A Society's documents and links, organised in folders.
export default function DocumentsBrowser({ societyId }: { societyId: number }) {
  const router = useRouter();
  const params = useSearchParams();
  const folder = params.get('folder');
  const base = `/api/societies/${societyId}`;

  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [sort, setSort] = useState<'name' | 'date'>('date');
  const [panel, setPanel] = useState<'none' | 'upload' | 'link' | 'folder'>('none');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [form, setForm] = useState({ title: '', description: '', url: '', folderName: '' });
  const [file, setFile] = useState<File | null>(null);
  const [viewing, setViewing] = useState<Item | null>(null);
  const [editing, setEditing] = useState<{ id: string; title: string; description: string; folderId: string } | null>(null);
  const [allFolders, setAllFolders] = useState<{ id: string; full_path: string }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  // Moving/copying to another Society this moderator runs
  const [targets, setTargets] = useState<{ societies: { id: number; name: string; current?: boolean }[]; folders: { id: string; customer_id: number; full_path: string }[]; current?: number } | null>(null);
  const [sending, setSending] = useState<{ type: 'doc' | 'folder'; id: string; name: string } | null>(null);
  const [sendTo, setSendTo] = useState({ society: '', folder: '', mode: 'copy' as 'copy' | 'move' });
  const [notice, setNotice] = useState('');
  // Sealed folders: names and documents opened here with this person's keys
  const access = useSecureAccess();
  const [raw, setRaw] = useState<Data | null>(null);
  const [rootKeys, setRootKeys] = useState<Map<string, ItemKeys>>(new Map());
  const [keyError, setKeyError] = useState(false);
  const [dialog, setDialog] = useState<'setup' | 'unlock' | null>(null);
  const [sealIt, setSealIt] = useState(false);
  const [converting, setConverting] = useState<string | null>(null);
  const [viewUrl, setViewUrl] = useState<string | null>(null);
  const [sharing, setSharing] = useState<Item | null>(null);
  const [downloadAsk, setDownloadAsk] = useState<Item | null>(null);   // "check it out first?" before a download
  const [skipAsk, setSkipAsk] = useState(false);
  // Details and versions of one document (opened ready to check in, from the row's button)
  const [versionsOf, setVersionsOf] = useState<{ id: string; checkIn?: boolean } | null>(null);
  // Notes: one being read, and one being written or edited
  type NoteOpen = { id: string; title: string; body: string; byline: string; sealed: boolean; canEdit: boolean };
  const [noteView, setNoteView] = useState<NoteOpen | null>(null);
  const [noteEdit, setNoteEdit] = useState<{ id: string | null; title: string; body: string; folderId: string; sealRoot: string | null } | null>(null);
  const openedNote = useRef<string | null>(null);
  // Find: words and tags, searched in this folder and every folder inside it
  const [q, setQ] = useState('');
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [found, setFound] = useState<Found | null>(null);
  const [findTick, setFindTick] = useState(0);   // load() bumps it, so Find results refresh too
  const [tagging, setTagging] = useState<string | null>(null);   // the document whose tags are being chosen
  const [managingTags, setManagingTags] = useState<{ counts: Record<string, { n: number; open: number }> } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`${base}/documents${folder ? `?folder=${folder}` : ''}`);
    if (!r.ok) { setError(r.status === 404 ? 'This folder no longer exists.' : 'Could not load documents.'); return; }
    setError('');
    setRaw(await r.json());
    setFindTick(t => t + 1);
  }, [base, folder]);
  useEffect(() => { load(); }, [load]);

  // Keys: the sealed folder we're in (sharing and renewing as needed), and any sealed folders listed here
  const hereRoot = raw?.sealed?.id ?? null;
  const listedRoots = useMemo(() => [...new Set((raw?.folders ?? []).map(f => f.seal_root).filter(Boolean))] as string[], [raw]);
  const [keysReady, setKeysReady] = useState(false);
  useEffect(() => {
    setKeysReady(false);
    if ((!hereRoot && !listedRoots.length) || access.status !== 'ready' || !access.identity) return;
    const me = access.identity;
    (async () => {
      const all = await listKeys(base, 'folder', me);
      if (hereRoot) all.set(hereRoot, await keysFor(base, 'folder', hereRoot, me));
      setRootKeys(all); setKeysReady(true);
    })().catch(() => setKeyError(true));
  }, [hereRoot, listedRoots, access.status, access.identity, base]);
  useEffect(() => {
    if (!raw) return;
    const o = (root: string | null, v: string | null) => (root ? openItemText(rootKeys.get(root), v) : v);
    setData({
      ...raw,
      path: raw.path.map(p => ({ ...p, name: o(p.seal_root, p.name) ?? 'Sealed folder' })),
      folders: raw.folders.map(f => ({ ...f, name: o(f.seal_root, f.name) ?? 'Sealed folder' })),
      items: raw.items.map(i => i.protection !== 'sealed' ? i : {
        ...i, title: o(i.seal_root, i.title) ?? 'Sealed document', description: o(i.seal_root, i.description),
        url: o(i.seal_root, i.url), file_name: o(i.seal_root, i.file_name),
      }),
    });
  }, [raw, rootKeys]);
  const hereKeys = hereRoot ? rootKeys.get(hereRoot) : undefined;
  const canWriteHere = !hereRoot || !!hereKeys?.keys.has(hereKeys.epoch);
  const sealHere = (v: string) => (hereKeys ? sealItemText(hereKeys, v) : v);

  // A sealed file: fetched as stored, opened here
  async function sealedBlob(i: Item): Promise<Blob> {
    const k = i.seal_root ? rootKeys.get(i.seal_root) : undefined;
    const r = await fetch(`${base}/documents/${i.id}/file`);
    const bytes = k && r.ok ? openBytes(k.keys, new Uint8Array(await r.arrayBuffer()), aadOf(k.id)) : null;
    if (!bytes) throw new Error('This document can’t be opened with your keys');
    return new Blob([new Uint8Array(bytes)], { type: i.mime_type || 'application/octet-stream' });
  }
  // The document's plain bytes, for encrypting a private share link's copy
  async function plainBytes(i: Item): Promise<Uint8Array> {
    if (i.protection === 'sealed') return new Uint8Array(await (await sealedBlob(i)).arrayBuffer());
    const r = await fetch(`${base}/documents/${i.id}/file?download=1&share=1`);
    if (!r.ok) throw new Error('Couldn’t fetch the document');
    return new Uint8Array(await r.arrayBuffer());
  }
  async function viewSealed(i: Item) {
    try { setViewUrl(URL.createObjectURL(await sealedBlob(i))); setViewing(i); } catch (e) { setError((e as Error).message); }
  }
  async function downloadSealed(i: Item) {
    try {
      const url = URL.createObjectURL(await sealedBlob(i));
      const a = document.createElement('a'); a.href = url; a.download = i.file_name || i.title; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) { setError((e as Error).message); }
  }

  // Seal (or unseal) an existing folder: names first, then each document, converted here
  async function sealFolder(f: Folder) {
    if (!confirm(`Seal the folder “${f.name}” and everything in it?\n\n${SEALED_FOLDER}\n\nEach document is downloaded, encrypted in this browser and uploaded again, which can take a while for large files. Older versions of its documents are deleted, and any check-outs are cancelled.`)) return;
    if (access.status !== 'ready') { setDialog(access.status === 'locked' ? 'unlock' : 'setup'); return; }
    setError(''); setConverting('Sealing folder names…');
    try {
      const [{ folders: names }, { members }] = await Promise.all([fetch(`${base}/folders?tree=${f.id}`).then(r => r.json()), societyMembers(base)]);
      const { keys: k, locks } = newItemKeys('folder', f.id, members);
      const r = await fetch(`${base}/folders/${f.id}/seal`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'seal', locks, names: names.map((n: { id: string; name: string }) => ({ id: n.id, name: sealItemText(k, n.name) })) }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Couldn’t seal the folder');
      await convertDocs(f.id, k);
      router.push(`/society/${societyId}/documents?folder=${f.id}`);
    } catch (e) { setError((e as Error).message); } finally { setConverting(null); load(); }
  }
  async function convertDocs(rootId: string, k: ItemKeys) {
    const { documents } = await fetch(`${base}/documents?tree=${rootId}`).then(r => r.json());
    const todo = documents.filter((d: { protection: string }) => d.protection === 'server');
    for (const [n, d] of todo.entries()) {
      setConverting(`Sealing documents: ${n + 1} of ${todo.length}`);
      const meta = { title: sealItemText(k, d.title), description: sealItemTextOrNull(k, d.description) ?? '' };
      if (d.kind === 'note') {
        const r = await fetch(`${base}/documents/${d.id}/seal`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'seal', title: meta.title, body: d.body ? sealItemText(k, d.body) : '' }) });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'A note couldn’t be sealed');
        continue;
      }
      if (d.kind === 'link') {
        const r = await fetch(`${base}/documents/${d.id}/seal`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'seal', ...meta, url: sealItemText(k, d.url) }) });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'A link couldn’t be sealed');
        continue;
      }
      const plain = new Uint8Array(await (await fetch(`${base}/documents/${d.id}/file?download=1`)).arrayBuffer());
      const fd = new FormData();
      fd.append('action', 'seal'); fd.append('title', meta.title); fd.append('description', meta.description);
      fd.append('fileName', sealItemText(k, d.file_name || d.title));
      fd.append('file', new Blob([new Uint8Array(sealBytes(k.keys, k.epoch, plain, aadOf(rootId)))]), 'sealed');
      const r = await fetch(`${base}/documents/${d.id}/seal`, { method: 'POST', body: fd });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'A document couldn’t be sealed');
    }
  }
  async function finishSealing() {
    if (!hereRoot || !hereKeys) return;
    setError('');
    try { await convertDocs(hereRoot, hereKeys); } catch (e) { setError((e as Error).message); } finally { setConverting(null); load(); }
  }
  async function unsealFolder() {
    if (!hereRoot || !hereKeys || !confirm('Unseal this folder and everything in it? Documents go back to being encrypted on the server with the Society’s key, so scanning and Sys Admin emergency access can reach them again.')) return;
    setError('');
    try {
      const { documents } = await fetch(`${base}/documents?tree=${hereRoot}`).then(r => r.json());
      const todo = documents.filter((d: { protection: string }) => d.protection === 'sealed');
      const o = (v: string | null) => openItemText(hereKeys, v);
      for (const [n, d] of todo.entries()) {
        setConverting(`Unsealing documents: ${n + 1} of ${todo.length}`);
        if (d.kind === 'note') {
          const [t, b] = [o(d.title), d.body ? o(d.body) : ''];
          if (t == null || b == null) throw new Error('A note can’t be opened with your keys, so the folder can’t be unsealed from here');
          const r = await fetch(`${base}/documents/${d.id}/seal`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'unseal', title: t, body: b }) });
          if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'A note couldn’t be unsealed');
          continue;
        }
        if (d.kind === 'link') {
          const r = await fetch(`${base}/documents/${d.id}/seal`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'unseal', title: o(d.title), description: o(d.description) ?? '', url: o(d.url) }) });
          if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'A link couldn’t be unsealed');
          continue;
        }
        const bytes = openBytes(hereKeys.keys, new Uint8Array(await (await fetch(`${base}/documents/${d.id}/file`)).arrayBuffer()), aadOf(hereRoot));
        if (!bytes) throw new Error('A document can’t be opened with your keys, so the folder can’t be unsealed from here');
        const name = o(d.file_name) || o(d.title) || 'document';
        const fd = new FormData();
        fd.append('action', 'unseal'); fd.append('title', o(d.title) ?? name); fd.append('description', o(d.description) ?? ''); fd.append('fileName', name);
        fd.append('file', new File([new Uint8Array(bytes)], name, { type: d.mime_type || 'application/octet-stream' }));
        const r = await fetch(`${base}/documents/${d.id}/seal`, { method: 'POST', body: fd });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'A document couldn’t be unsealed');
      }
      setConverting('Unsealing folder names…');
      const { folders: names } = await fetch(`${base}/folders?tree=${hereRoot}`).then(r => r.json());
      const r = await fetch(`${base}/folders/${hereRoot}/seal`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unseal', names: names.map((x: { id: string; name: string }) => ({ id: x.id, name: o(x.name) })) }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Couldn’t unseal the folder');
    } catch (e) { setError((e as Error).message); } finally { setConverting(null); load(); }
  }

  useEffect(() => {
    if (!data?.canModerate || targets) return;
    fetch(`${base}/documents/transfer`).then(r => r.ok ? r.json() : null).then(d => setTargets(d ?? { societies: [], folders: [] })).catch(() => {});
  }, [data?.canModerate, base, targets]);
  const canSend = !!targets?.societies.length;
  // Start the dialog on this Society: moving to another folder here is the usual case
  const startSend = (s: { type: 'doc' | 'folder'; id: string; name: string }) => {
    setSending(s); setNotice('');
    setSendTo({ society: targets?.current ? String(targets.current) : '', folder: '', mode: 'move' });
  };

  async function doSend(e: React.FormEvent) {
    e.preventDefault();
    if (!sending) return;
    setBusy(true); setError('');
    const r = await fetch(`${base}/documents/transfer`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ type: sending.type, id: sending.id }], targetSocietyId: Number(sendTo.society), targetFolderId: sendTo.folder || null, mode: sendTo.mode }),
    });
    setBusy(false);
    if (!r.ok) { setError((await r.json()).error ?? 'Could not send'); return; }
    const soc = targets?.societies.find(x => String(x.id) === sendTo.society);
    const fold = targets?.folders.find(x => x.id === sendTo.folder)?.full_path ?? 'the top level';
    const where = soc?.current ? fold : `${soc?.name} (${fold})`;
    setNotice(`${sendTo.mode === 'copy' ? 'Copied' : 'Moved'} “${sending.name}” to ${where}.`);
    setSending(null); setTargets(null); load();
  }

  const sortItems = useCallback((list: Item[]) => {
    const items = [...list];
    return sort === 'name'
      ? items.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
      : items.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [sort]);
  const sorted = useMemo(() => (data ? sortItems(data.items) : []), [data, sortItems]);

  // Document tags, and Find (words and/or tags) through this folder and the folders inside it
  // This Society's tags, and (top level) tags on documents linked Societies pushed here, for filtering
  const filterTags: (Swatch & { id: string; from?: string })[] = useMemo(() => [...(data?.tags ?? []), ...(data?.linkedTags ?? [])], [data?.tags, data?.linkedTags]);
  const tagById = useMemo(() => new Map(filterTags.map(t => [t.id, t as Swatch & { id: string }])), [filterTags]);
  const tagsOf = (i: Item) => (i.tag_ids ?? []).map(id => tagById.get(id)).filter((t): t is Swatch => !!t);
  const activeTags = useMemo(() => tagFilter.filter(id => tagById.has(id)), [tagFilter, tagById]);   // a deleted tag drops out
  const findKey = useMemo(() => {
    if (!q.trim() && !activeTags.length) return '';
    const sp = new URLSearchParams({ find: '1' });
    if (folder) sp.set('folder', folder);
    if (q.trim()) sp.set('q', q.trim());
    if (activeTags.length) sp.set('tags', activeTags.join(','));
    return sp.toString();
  }, [q, activeTags, folder]);
  useEffect(() => {
    if (!findKey) return;
    const t = setTimeout(async () => {
      const r = await fetch(`${base}/documents?${findKey}`).catch(() => null);
      if (r?.ok) setFound({ key: findKey, ...(await r.json()) });
    }, 250);
    return () => clearTimeout(t);
  }, [findKey, base, findTick]);
  const toggleTagFilter = (id: string) => setTagFilter(f => (f.includes(id) ? f.filter(x => x !== id) : [...f, id]));
  const clearFind = () => { setQ(''); setTagFilter([]); };

  const goFolder = (id: string | null) => router.push(`/society/${societyId}/documents${id ? `?folder=${id}` : ''}`);
  const reset = () => { setPanel('none'); setForm({ title: '', description: '', url: '', folderName: '' }); setFile(null); setError(''); setProgress(null); };

  // XMLHttpRequest rather than fetch, so large uploads can show progress
  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !data) return;
    if (file.size > data.maxBytes) { setError(`Files can be up to ${data.maxLabel}. For anything larger, add a link to where it's stored.`); return; }
    const fd = new FormData();
    if (hereKeys) {
      // A sealed folder: the file and its details are encrypted here before they leave
      const bytes = new Uint8Array(await file.arrayBuffer());
      fd.append('file', new Blob([new Uint8Array(sealBytes(hereKeys.keys, hereKeys.epoch, bytes, aadOf(hereKeys.id)))]), 'sealed');
      fd.append('title', sealHere(form.title.trim() || file.name));
      fd.append('description', form.description.trim() ? sealHere(form.description.trim()) : '');
      fd.append('fileName', sealHere(file.name)); fd.append('mime', file.type || 'application/octet-stream');
    } else {
      fd.append('file', file); fd.append('title', form.title); fd.append('description', form.description);
    }
    if (data.folderId) fd.append('folderId', data.folderId);
    setBusy(true); setError(''); setProgress(0);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${base}/documents`);
    xhr.upload.onprogress = ev => { if (ev.lengthComputable) setProgress(Math.round((ev.loaded / ev.total) * 100)); };
    xhr.onload = () => {
      setBusy(false);
      if (xhr.status === 201) { reset(); load(); return; }
      let msg = 'Upload failed';
      try { msg = JSON.parse(xhr.responseText).error ?? msg; } catch { if (xhr.status === 413) msg = 'That file is too large for the server to accept.'; }
      setError(msg); setProgress(null);
    };
    xhr.onerror = () => { setBusy(false); setProgress(null); setError('Upload failed — check your connection and try again.'); };
    xhr.send(fd);
  }

  async function addLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const r = await fetch(`${base}/documents`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(hereKeys
        ? { url: sealHere(form.url.trim()), title: sealHere(form.title.trim() || new URL(form.url).hostname), description: form.description.trim() ? sealHere(form.description.trim()) : '', folderId: data?.folderId }
        : { url: form.url, title: form.title, description: form.description, folderId: data?.folderId }),
    });
    setBusy(false);
    if (!r.ok) { setError((await r.json()).error ?? 'Could not add the link'); return; }
    reset(); load();
  }

  async function addFolder(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    let body: object = { name: hereKeys ? sealHere(form.folderName.trim()) : form.folderName, parentId: data?.folderId };
    if (sealIt && !hereRoot) {
      // A new sealed folder, with its own key, for every member with secure access
      if (access.status !== 'ready') { setBusy(false); setDialog(access.status === 'locked' ? 'unlock' : 'setup'); return; }
      const { members } = await societyMembers(base);
      const id = crypto.randomUUID();
      const { keys: k, locks } = newItemKeys('folder', id, members);
      body = { protection: 'sealed', id, locks, name: sealItemText(k, form.folderName.trim()), parentId: data?.folderId };
    }
    const r = await fetch(`${base}/folders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    setBusy(false);
    if (!r.ok) { setError((await r.json()).error ?? 'Could not create the folder'); return; }
    reset(); load();
  }

  async function renameFolder(f: Folder) {
    const name = prompt('Folder name', f.name);
    if (!name?.trim() || name === f.name) return;
    const k = f.seal_root ? rootKeys.get(f.seal_root) : undefined;
    if (f.seal_root && !k) { setError('You don’t have the key for this sealed folder yet'); return; }
    await fetch(`${base}/folders/${f.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: k ? sealItemText(k, name.trim()) : name }) });
    load();
  }

  async function deleteFolder(f: Folder) {
    if (!confirm(`Delete the folder "${f.name}"?`)) return;
    const r = await fetch(`${base}/folders/${f.id}`, { method: 'DELETE' });
    if (!r.ok) setError((await r.json()).error ?? 'Could not delete the folder'); else load();
  }

  async function startEdit(item: Item) {
    setEditing({ id: item.id, title: item.title, description: item.description ?? '', folderId: (item.folder_id !== undefined ? item.folder_id : data?.folderId) ?? 'root' });
    if (!allFolders.length) {
      const r = await fetch(`${base}/folders`);
      if (r.ok) setAllFolders((await r.json()).folders);
    }
  }

  async function saveEdit() {
    if (!editing) return;
    const r = await fetch(`${base}/documents/${editing.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(hereKeys && data?.items.find(i => i.id === editing.id)?.protection === 'sealed'
        ? { title: sealHere(editing.title.trim()), description: editing.description.trim() ? sealHere(editing.description.trim()) : '' }
        : { title: editing.title, description: editing.description, folderId: editing.folderId }),
    });
    if (!r.ok) { setError((await r.json()).error ?? 'Could not save'); return; }
    setEditing(null); load();
  }

  // A note's text: fetched when it's opened (sealed notes are opened with this person's keys)
  async function fetchNote(id: string, edit = false) {
    const r = await fetch(`${base}/documents/${id}${edit ? '?edit=1' : ''}`);
    if (!r.ok) throw new Error('This note couldn’t be opened');
    const { note } = await r.json();
    if (note.protection !== 'sealed') return { ...note, body: note.body ?? '' };
    const k = note.seal_root ? rootKeys.get(note.seal_root) : undefined;
    const title = openItemText(k, note.title), body = note.body ? openItemText(k, note.body) : '';
    if (title == null || body == null) throw new Error('This note is sealed and can’t be opened with your keys yet');
    return { ...note, title, body };
  }
  async function openNote(id: string) {
    setError('');
    try {
      const n = await fetchNote(id);
      const listed = data?.items.find(i => i.id === id) ?? found?.items.find(i => i.id === id);
      const who = listed?.uploader;
      setNoteView({
        id, title: n.title, body: n.body, sealed: n.protection === 'sealed',
        byline: [who ? `@${who}` : '', day(n.updated_at ?? n.created_at) + (n.updated_at ? ' (edited)' : '')].filter(Boolean).join(' · '),
        canEdit: !!data && !!listed && canEdit(listed) && (n.protection !== 'sealed' || !!rootKeys.get(n.seal_root)?.keys.size),
      });
    } catch (e) { setError((e as Error).message); }
  }
  async function editNote(id: string) {
    setError('');
    try {
      const n = await fetchNote(id, true);
      setNoteEdit({ id, title: n.title, body: n.body, folderId: n.folder_id ?? 'root', sealRoot: n.protection === 'sealed' ? n.seal_root : null });
      if (n.protection !== 'sealed' && !allFolders.length) {
        const r = await fetch(`${base}/folders`);
        if (r.ok) setAllFolders((await r.json()).folders);
      }
    } catch (e) { setError((e as Error).message); }
  }
  async function saveNote(v: { title: string; body: string; folderId: string }): Promise<string | null> {
    if (!noteEdit) return null;
    // Sealed: a new note in a sealed folder, or an existing sealed note
    const k = noteEdit.id ? (noteEdit.sealRoot ? rootKeys.get(noteEdit.sealRoot) : undefined) : hereKeys;
    if ((noteEdit.sealRoot || (!noteEdit.id && hereRoot)) && !k?.keys.has(k.epoch)) return 'You don’t have this sealed folder’s current key yet';
    const seal = (s: string) => (k ? sealItemText(k, s) : s);
    const payload = { title: seal(v.title), body: v.body ? seal(v.body) : '' };
    const r = noteEdit.id
      ? await fetch(`${base}/documents/${noteEdit.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(k || v.folderId === noteEdit.folderId ? payload : { ...payload, folderId: v.folderId }) })
      : await fetch(`${base}/documents`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'note', ...payload, folderId: data?.folderId }) });
    if (!r.ok) return (await r.json().catch(() => ({}))).error ?? 'Could not save the note';
    if (noteEdit.id && noteView?.id === noteEdit.id) setNoteView({ ...noteView, title: v.title, body: v.body });
    setNoteEdit(null); load();
    return null;
  }
  function closeNote() {
    setNoteView(null);
    if (params.get('note')) router.replace(`/society/${societyId}/documents${folder ? `?folder=${folder}` : ''}`);
  }

  // Society Admins make a document Public (anyone can see it, signed in or not), or private again
  async function setPublic(item: Item, isPublic: boolean) {
    if (isPublic && !confirm('Make this document Public? Anyone will be able to see and open it, including people who aren’t signed in.')) return;
    const r = await fetch(`${base}/documents/${item.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isPublic }),
    });
    if (r.ok) void load();
    else setError((await r.json().catch(() => ({}))).error ?? 'Could not change who can see it');
  }

  // A member puts tags on (or takes them off) a document, note or link
  async function setDocTags(item: Item, ids: string[]) {
    const upd = (list: Item[]) => list.map(x => (x.id === item.id ? { ...x, tag_ids: ids } : x));
    setRaw(r => r && { ...r, items: upd(r.items) });
    setFound(f => f && { ...f, items: upd(f.items) });
    const r = await fetch(`${base}/documents/${item.id}/tags`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tagIds: ids }) });
    if (!r.ok) setError((await r.json().catch(() => ({}))).error ?? 'Couldn’t change the tags');
    void load();
  }
  async function openTagManager() {
    const r = await fetch(`${base}/documents/tags`);
    const d = r.ok ? await r.json() : {};
    setManagingTags({ counts: d.counts ?? {} });
  }

  async function remove(item: Item) {
    if (!confirm(`Delete "${item.title}"?`)) return;
    await fetch(`${base}/documents/${item.id}`, { method: 'DELETE' });
    load();
  }

  const keysPending = (!!hereRoot || listedRoots.length > 0) && !keysReady && !keyError && (access.status === 'loading' || access.status === 'ready');
  const noteParam = params.get('note');
  // A reference to a file or link: its preview
  const docParam = (() => { const d = params.get('doc'); return d && /^[0-9a-f-]{36}$/i.test(d) ? d : null; })();
  useEffect(() => {
    if (!noteParam || !data || keysPending || openedNote.current === noteParam) return;
    openedNote.current = noteParam;
    void openNote(noteParam);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteParam, data, keysPending]);
  if (!data || keysPending) return error ? <p className="text-sm text-rose-400">{error}</p> : <div className="h-40 rounded-2xl bg-slate-800/40 animate-pulse" />;

  const openHref = (i: Item) => i.kind === 'link' ? `${base}/documents/${i.id}/open` : i.kind === 'note' ? `/society/${societyId}/documents?note=${i.id}` : `${base}/documents/${i.id}/file`;
  const heldByOther = (i: Item) => !!i.checked_out_by && i.checked_out_by !== data.me;
  const canEdit = (i: Item) => !heldByOther(i) && (i.uploaded_by === data.me || data.canModerate || (!!i.checked_out_by && i.checked_out_by === data.me));
  const versioned = (i: Item) => (i.kind === 'file' || i.kind === 'note') && i.protection !== 'sealed';
  async function checkOut(i: Item) {
    setError('');
    const r = await fetch(`${base}/documents/${i.id}/checkout`, { method: 'POST' });
    if (!r.ok) setError((await r.json().catch(() => ({}))).error ?? 'Couldn’t check it out');
    void load();
    return r.ok;
  }
  // Downloading a file nobody has checked out: suggest checking it out first, in case
  // they mean to edit it and upload it again (optional: they may just want a copy)
  const ASK_KEY = 'dr_docs_download_ask_off';
  function fetchFile(i: Item) {
    const a = document.createElement('a'); a.href = `${base}/documents/${i.id}/file?download=1`; a.click();
  }
  function startDownload(i: Item) {
    let off = false;
    try { off = localStorage.getItem(ASK_KEY) === '1'; } catch {}
    if (!off && data?.canCollaborate && versioned(i) && !i.checked_out_by) { setSkipAsk(false); setDownloadAsk(i); return; }
    fetchFile(i);
  }
  async function finishDownload(checkOutFirst: boolean) {
    const i = downloadAsk; if (!i) return;
    if (skipAsk) { try { localStorage.setItem(ASK_KEY, '1'); } catch {} }
    setDownloadAsk(null);
    if (checkOutFirst && !(await checkOut(i))) return;   // the error says why (e.g. someone else just checked it out)
    fetchFile(i);
  }
  const canDelete = (i: Item) => i.uploaded_by === data.me || data.canTakeDown;
  // Links for people outside the Society: moderators, files only (sealed ones need this browser to hold the key)
  const shareOutside = (i: Item) => data.canModerate && i.kind === 'file' && (i.protection !== 'sealed' || !!(i.seal_root && rootKeys.get(i.seal_root)?.keys.size));

  // One document, note or link in the list (inFind: a Find result, with the folder it's in)
  const itemRow = (i: Item, inFind = false) => (
    <li key={i.id} className="px-4 py-3 hover:bg-slate-800/30">
      {editing?.id === i.id ? (
        <div className="space-y-2">
          <input value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })} maxLength={200} className={inputCls} />
          <textarea value={editing.description} onChange={e => setEditing({ ...editing, description: e.target.value })} rows={2} maxLength={2000} placeholder="Description" className={inputCls} />
          {i.protection === 'sealed' ? <p className="text-[11px] text-slate-500">Sealed documents stay in their sealed folder.</p> : (
            <select value={editing.folderId} onChange={e => setEditing({ ...editing, folderId: e.target.value })} className={inputCls}>
              <option value="root">Documents (top level)</option>
              {allFolders.filter(f => !(f as { sealed?: boolean }).sealed).map(f => <option key={f.id} value={f.id}>{f.full_path}</option>)}
            </select>
          )}
          <div className="flex gap-2 text-xs">
            <button onClick={saveEdit} className="rounded bg-blue-600 px-3 py-1 font-semibold text-white hover:bg-blue-500">Save</button>
            <button onClick={() => setEditing(null)} className="text-slate-500 hover:text-slate-300">Cancel</button>
          </div>
        </div>
      ) : (
        <div className="sm:grid sm:grid-cols-[minmax(0,1fr)_5rem_6.5rem_3.5rem_5rem_17rem] sm:items-center sm:gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <TypeIcon item={i} />
            <div className="min-w-0" title={i.description || undefined}>
              {/* The title, with its tags at the end (they wrap under it when space runs out) */}
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <a href={openHref(i)} target="_blank" rel="noopener noreferrer"
                onClick={e => {
                  // Notes open in a pop-up here (Ctrl/middle clicks open the page in a new tab)
                  if (i.kind === 'note') {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault(); void openNote(i.id); return;
                  }
                  // Sealed: opened here (a file in the viewer, a link at its real address)
                  if (i.protection === 'sealed') {
                    e.preventDefault();
                    if (i.kind === 'file') void viewSealed(i);
                    else if (i.url?.startsWith('http')) window.open(i.url, '_blank', 'noopener,noreferrer');
                    return;
                  }
                  // Files open in the viewer; links (and Ctrl/middle clicks) open in a new tab
                  if (i.kind !== 'file' || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault(); setViewing(i);
                }}
                className="block min-w-0 max-w-full truncate text-sm font-medium text-slate-100 hover:text-blue-300">{i.protection === 'sealed' && <span className="mr-1" title="Sealed: end-to-end encrypted">🔐</span>}{i.title}{i.is_public && !data.publicOnly && <PublicBadge />}</a>
              {tagsOf(i).map(t => (
                <button key={t.id} type="button" onClick={() => setTagFilter(f => (f.includes(t.id) ? f : [...f, t.id]))}
                  title={`Show documents tagged “${t.name}”`} className="max-w-full shrink-0 rounded-full">
                  <Chip s={t} />
                </button>
              ))}
              </div>
              <p className="truncate text-xs text-slate-500">
                {i.kind === 'link' ? (i.url?.startsWith('http') ? new URL(i.url).hostname : '') : i.kind === 'note' ? 'Note' : i.file_name}
                {i.uploader ? ` · @${i.uploader}` : ''}
                {i.description ? ` · ${i.description}` : ''}
              </p>
              {versioned(i) && (i.checked_out_handle || i.checked_in_handle || i.updated_at || (i.version ?? 1) > 1) && (
                <p className="truncate text-[11px] text-slate-500">
                  {i.checked_out_handle
                    ? <span className="text-amber-300">🔒 Checked out by {i.checked_out_by === data.me ? 'you' : `@${i.checked_out_handle}`} · {dayTime(i.checked_out_at!)}</span>
                    : i.checked_in_handle
                      ? <span className="text-emerald-300/90">Checked in by @{i.checked_in_handle} · {dayTime(i.checked_in_at!)}</span>
                      : i.updated_at ? <span>Updated {dayTime(i.updated_at)}{i.updated_by_handle ? ` by @${i.updated_by_handle}` : ''}</span> : null}
                  {(i.version ?? 1) > 1 && <span> · version {i.version}</span>}
                </p>
              )}
              {inFind && (
                <button type="button" onClick={() => { clearFind(); goFolder(i.folder_id ?? null); }} title="Open this folder"
                  className="block max-w-full truncate text-left text-[11px] text-amber-300/80 hover:text-amber-200 hover:underline">
                  📁 {i.folder_path || 'Documents (top level)'}
                </button>
              )}
            </div>
          </div>
          {/* On phones these show as a compact line under the name */}
          <span className="hidden sm:block text-xs text-slate-400">{i.kind === 'file' ? bytes(i.size_bytes) : i.kind === 'note' ? 'Note' : 'Link'}</span>
          <span className="hidden sm:block text-xs text-slate-400">{day(i.created_at)}</span>
          <span className="hidden sm:block text-right text-xs text-slate-300 tabular-nums">{i.open_count}</span>
          <span className="hidden sm:block text-right text-xs text-slate-300 tabular-nums">{i.kind === 'file' ? i.download_count : '—'}</span>
          <p className="sm:hidden mt-1 pl-12 text-[11px] text-slate-500">
            {i.kind === 'file' ? `${bytes(i.size_bytes)} · ` : ''}{day(i.created_at)} · {i.open_count} opens{i.kind === 'file' ? ` · ${i.download_count} downloads` : ''}
          </p>
          <span className="mt-1 flex flex-wrap justify-end gap-x-1 gap-y-1 pl-12 sm:mt-0 sm:pl-0">
            {data.canCollaborate && versioned(i) && !i.checked_out_by && (
              <IconAction icon="checkOut" label="Check out" hint="register yourself as working on it: nobody else can change it until you check it in"
                onClick={() => void checkOut(i)} className="text-amber-300 hover:text-amber-200" />
            )}
            {data.canCollaborate && versioned(i) && i.checked_out_by === data.me && (
              <IconAction icon="checkIn" label="Check in" onClick={() => setVersionsOf({ id: i.id, checkIn: true })} className="text-emerald-300 hover:text-emerald-200" />
            )}
            {!data.publicOnly && versioned(i) && (
              <IconAction icon="versions" label={`Versions${i.version_count ? ` (${i.version_count})` : ''}`} hint="details, status and earlier versions"
                onClick={() => setVersionsOf({ id: i.id })} className="text-slate-300 hover:text-slate-100">
                {(i.version_count ?? 0) > 1 && <span className="text-[10px] tabular-nums">{i.version_count}</span>}
              </IconAction>
            )}
            {i.kind === 'file' && i.protection === 'sealed' && (
              <IconAction icon="download" label="Download" onClick={() => downloadSealed(i)} className="text-blue-400 hover:text-blue-300" />
            )}
            {i.kind === 'file' && i.protection !== 'sealed' && (
              <IconAction icon="download" label="Download" onClick={() => startDownload(i)} className="text-blue-400 hover:text-blue-300" />
            )}
            {data.canMarkPublic && i.protection !== 'sealed' && (
              <IconAction icon={i.is_public ? 'lock' : 'globe'} label={i.is_public ? 'Make private' : 'Make Public'}
                hint={i.is_public ? 'only signed-in people can see it' : 'let anyone see it, signed in or not'}
                onClick={() => setPublic(i, !i.is_public)} className="text-slate-400 hover:text-emerald-300" />
            )}
            {!data.publicOnly && (
              <IconAction icon="share" label={i.share_count ? `Shared: ${i.share_count} active link${i.share_count === 1 ? '' : 's'}` : 'Share'}
                onClick={() => setSharing(i)}
                className={`text-emerald-300 hover:text-emerald-200${i.share_count ? ' rounded-full! ring-1 ring-emerald-400/80' : ''}`}
                hint={i.share_count ? 'people outside this Society can open it; manage or revoke the links here'
                  : shareOutside(i) ? 'reference it in a note, event or discussion, or make a link for people outside this Society' : 'reference it in a note, event or discussion'} />
            )}
            {!!data.pushTo && data.canModerate && !hereRoot && !i.seal_root && i.protection !== 'sealed' && (
              <PushButton societyId={societyId} kind="document" id={i.id} name={i.title} state={i.pushed} onChanged={() => void load()} className="text-sky-300" />
            )}
            {canSend && !hereRoot && i.protection !== 'sealed' && (
              <IconAction icon="move" label="Move / copy" onClick={() => startSend({ type: 'doc', id: i.id, name: i.title })} className="text-violet-300 hover:text-violet-200" />
            )}
            {data.canTag && i.protection !== 'sealed' && (
              <IconAction icon="tag" label="Tags" hint="put the Society’s document tags on it, so members can filter by them"
                onClick={() => setTagging(tagging === i.id ? null : i.id)} className={tagging === i.id ? 'text-blue-300' : 'text-slate-400 hover:text-slate-200'} />
            )}
            {canEdit(i) && canWriteHere && (
              <IconAction icon="edit" label="Edit" onClick={() => (i.kind === 'note' ? void editNote(i.id) : startEdit(i))} className="text-slate-400 hover:text-slate-200" />
            )}
            {canDelete(i) && <IconAction icon="trash" label="Delete" onClick={() => remove(i)} className="text-rose-400 hover:text-rose-300" />}
            {i.uploaded_by !== data.me && (
              <ReportButton kind="document" id={i.id} what={i.kind === 'note' ? 'this note' : 'this document'} sealed={i.protection === 'sealed'}
                label="" className={`${iconBtn} text-slate-500 hover:text-amber-300`}
                shown={() => [i.title, i.description, i.kind === 'file' ? i.file_name : i.url].filter(Boolean).join('\n')} />
            )}
          </span>
        </div>
      )}
      {tagging === i.id && (
        <div className="mt-2 rounded-xl border border-slate-700/70 bg-slate-900/60 px-3 py-2 sm:ml-12">
          {(data.tags ?? []).length ? (
            <div role="group" aria-label={`Tags for ${i.title}`} className="flex flex-wrap items-center gap-1.5">
              <span className="mr-0.5 text-xs text-slate-500">Tags:</span>
              {(data.tags ?? []).map(t => {
                const on = (i.tag_ids ?? []).includes(t.id);
                return (
                  <button key={t.id} type="button" aria-pressed={on}
                    onClick={() => void setDocTags(i, on ? (i.tag_ids ?? []).filter(x => x !== t.id) : [...(i.tag_ids ?? []), t.id])}
                    className={`rounded-full transition-opacity ${on ? '' : 'opacity-45 hover:opacity-90'}`}
                    style={on ? { boxShadow: `0 0 0 2px ${t.color}` } : undefined}>
                    <Chip s={{ name: `${on ? '✓ ' : ''}${t.name}`, color: t.color }} />
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-400">This Society has no document tags yet.{data.canModerate ? '' : ' Ask a Society Admin to add some.'}</p>
          )}
          <div className="mt-2 flex items-center gap-3 text-xs">
            <button type="button" onClick={() => setTagging(null)} className="rounded bg-blue-600 px-3 py-1 font-semibold text-white hover:bg-blue-500">Done</button>
            {data.canModerate && <button type="button" onClick={() => void openTagManager()} className="text-blue-400 hover:underline">Add or change tags…</button>}
          </div>
        </div>
      )}
    </li>
  );

  const finding = !!findKey;
  const findReady = !!found && found.key === findKey;
  const results = findReady ? sortItems(found!.items) : [];
  const here = data.path[data.path.length - 1]?.name;
  const showFindBar = !data.publicOnly && !hereRoot && ((data.tags ?? []).length > 0 || (data.linkedTags ?? []).length > 0 || data.canModerate || data.folders.length > 0 || data.items.length > 0);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-400">Upload from your device or create links or notes online for sharing in the society.</p>
      {viewing && (
        <DocViewer title={viewing.title} fileName={viewing.file_name} mime={viewing.mime_type}
          src={viewing.protection === 'sealed' && viewUrl ? viewUrl : `${base}/documents/${viewing.id}/file`} localFile={viewing.protection === 'sealed'}
          onClose={() => { setViewing(null); if (viewUrl) { URL.revokeObjectURL(viewUrl); setViewUrl(null); } void load(); }} />
      )}
      {docParam && (
        <RefPopup r={{ society: societyId, kind: 'doc', id: docParam }}
          onClose={() => router.replace(`/society/${societyId}/documents${folder ? `?folder=${folder}` : ''}`)} />
      )}
      {noteView && (
        <NoteViewer title={noteView.title} html={noteView.body} byline={noteView.byline} sealed={noteView.sealed} onClose={closeNote}
          onEdit={noteView.canEdit ? () => void editNote(noteView.id) : undefined} />
      )}
      {noteEdit && (
        <NoteEditor key={noteEdit.id ?? 'new'} society={societyId} noteId={noteEdit.id ?? undefined} isNew={!noteEdit.id} sealed={!!(noteEdit.sealRoot || (!noteEdit.id && hereRoot))}
          initial={{ title: noteEdit.title, body: noteEdit.body, folderId: noteEdit.folderId }}
          folders={noteEdit.id && !noteEdit.sealRoot ? allFolders.filter(f => !(f as { sealed?: boolean }).sealed) : null}
          onSave={saveNote} onClose={() => setNoteEdit(null)} />
      )}
      {dialog && <SecureAccessDialog mode={dialog} onDone={() => setDialog(null)} onClose={() => setDialog(null)} />}
      {hereRoot && (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-xs text-slate-300">
          <span className="font-semibold text-emerald-300">🔐 </span>{SEALED_FOLDER}
          {access.status === 'none' && <> <button onClick={() => setDialog('setup')} className="font-semibold text-blue-300 hover:underline">Set up secure access</button> to read it.</>}
          {access.status === 'locked' && <> <button onClick={() => setDialog('unlock')} className="font-semibold text-blue-300 hover:underline">Unlock secure access</button> on this device to read it.</>}
          {access.status === 'ready' && hereKeys && !hereKeys.keys.size && <span className="text-amber-200"> Waiting for access: another member’s browser shares the key next time they open this folder.</span>}
          {data.canModerate && hereKeys?.keys.size ? (
            <span className="ml-1 inline-flex gap-3">
              {(data.sealed?.pending ?? 0) > 0 && <button onClick={finishSealing} disabled={!!converting} className="font-semibold text-amber-300 hover:underline">Finish sealing ({data.sealed!.pending} left)</button>}
              {data.path[data.path.length - 1]?.id === hereRoot && <button onClick={unsealFolder} disabled={!!converting} className="text-slate-400 hover:text-slate-200 hover:underline">Unseal</button>}
            </span>
          ) : null}
        </div>
      )}
      {converting && <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{converting} Keep this page open.</p>}
      {/* Breadcrumb + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap items-center gap-1 text-sm">
          <button onClick={() => goFolder(null)} className={data.path.length ? 'text-blue-400 hover:underline' : 'font-semibold text-slate-200'}>Documents</button>
          {data.path.map((p, i) => (
            <span key={p.id} className="flex items-center gap-1">
              <span className="text-slate-600">/</span>
              {i === data.path.length - 1
                ? <span className="font-semibold text-slate-200">{p.name}</span>
                : <button onClick={() => goFolder(p.id)} className="text-blue-400 hover:underline">{p.name}</button>}
            </span>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          {/* Filter by tag: one or several (documents with all of them), through the folders inside this one */}
          {showFindBar && filterTags.length > 0 && (
            <div role="group" aria-label="Show documents with these tags" className="flex flex-wrap items-center gap-1.5">
              {filterTags.map(t => {
                const on = activeTags.includes(t.id);
                return (
                  <button key={t.id} type="button" onClick={() => toggleTagFilter(t.id)} aria-pressed={on}
                    title={(on ? `Stop filtering by “${t.name}”` : `Show documents tagged “${t.name}”`) + (t.from ? ` (a tag from ${t.from}, on documents it shared)` : '')}
                    className={`rounded-full transition-opacity ${on ? '' : 'opacity-60 hover:opacity-100'}`}
                    style={on ? { boxShadow: `0 0 0 2px ${t.color}` } : undefined}>
                    <Chip s={t.from ? { ...t, name: `↘ ${t.name}` } : t} />
                  </button>
                );
              })}
              {activeTags.length > 0 && <button type="button" onClick={() => setTagFilter([])} className="text-xs text-blue-400 hover:underline">Clear</button>}
            </div>
          )}
          <select value={sort} onChange={e => setSort(e.target.value as 'name' | 'date')} aria-label="Sort"
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-300">
            <option value="date">Newest first</option>
            <option value="name">Name A–Z</option>
          </select>
          {data.canModerate && canWriteHere && (
            <button onClick={() => setPanel(panel === 'folder' ? 'none' : 'folder')} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-500">+ Folder</button>
          )}
          {data.canPost && canWriteHere && (
            <>
              <button onClick={() => { setPanel('none'); setNoteEdit({ id: null, title: '', body: '', folderId: data.folderId ?? 'root', sealRoot: null }); }} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-500">+ Note</button>
              <button onClick={() => setPanel(panel === 'link' ? 'none' : 'link')} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-500">+ Link</button>
              <button onClick={() => setPanel(panel === 'upload' ? 'none' : 'upload')} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500">Upload</button>
            </>
          )}
        </div>
      </div>

      {error && <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>}
      {notice && <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">{notice}</p>}

      {sending && targets && (
        <form onSubmit={doSend} className="space-y-3 rounded-2xl border border-violet-500/30 bg-violet-500/5 p-4">
          <p className="text-sm text-slate-200">Move or copy {sending.type === 'folder' ? 'the folder' : ''} “{sending.name}”{sending.type === 'folder' ? ' and everything in it' : ''}</p>
          <div className="flex gap-2">
            {(['copy', 'move'] as const).map(m => (
              <button key={m} type="button" onClick={() => setSendTo(v => ({ ...v, mode: m }))}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${sendTo.mode === m ? 'border-violet-500/60 bg-violet-500/15 text-violet-200' : 'border-slate-700 text-slate-400'}`}>
                {m === 'copy' ? 'Copy (keep it here too)' : 'Move (take it from here)'}
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <select value={sendTo.society} onChange={e => setSendTo(v => ({ ...v, society: e.target.value, folder: '' }))} required className={inputCls}>
              <option value="">To which Society?</option>
              {targets.societies.map(x => <option key={x.id} value={x.id}>{x.current ? `This Society (${x.name})` : x.name}</option>)}
            </select>
            <select value={sendTo.folder} onChange={e => setSendTo(v => ({ ...v, folder: e.target.value }))} disabled={!sendTo.society} className={inputCls}>
              <option value="">Documents (top level)</option>
              {targets.folders.filter(x => String(x.customer_id) === sendTo.society && !(sending.type === 'folder' && x.id === sending.id)).map(x => <option key={x.id} value={x.id}>{x.full_path}</option>)}
            </select>
          </div>
          <p className="text-[11px] text-slate-500">Copies start with fresh open and download counts; moved items keep theirs.</p>
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !sendTo.society} className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50">
              {busy ? 'Working…' : sendTo.mode === 'copy' ? 'Copy' : 'Move'}
            </button>
            <button type="button" onClick={() => setSending(null)} className="px-2 text-sm text-slate-500 hover:text-slate-300">Cancel</button>
          </div>
        </form>
      )}

      {/* Add panels */}
      {panel === 'upload' && (
        <form onSubmit={upload} className="rounded-2xl border border-slate-800 bg-dr-card p-4 space-y-3">
          <input ref={fileRef} type="file" onChange={e => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !form.title) setForm(v => ({ ...v, title: f.name })); }}
            className="block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-1.5 file:text-sm file:text-slate-100" />
          {file && file.size > data.maxBytes && (
            <p className="text-xs text-amber-300">This file is {bytes(file.size)}; the limit is {data.maxLabel}. Store it elsewhere and <button type="button" onClick={() => setPanel('link')} className="underline">add a link</button> instead.</p>
          )}
          <input value={form.title} onChange={e => setForm(v => ({ ...v, title: e.target.value }))} maxLength={200} placeholder="Title" className={inputCls} />
          <textarea value={form.description} onChange={e => setForm(v => ({ ...v, description: e.target.value }))} rows={2} maxLength={2000} placeholder="Description (optional)" className={inputCls} />
          <p className="text-[11px] text-slate-500">
            Up to {data.maxLabel}. {hereRoot ? 'This folder is sealed: the file is encrypted in your browser before it’s uploaded.' : 'For sensitive documents, a Society Admin can seal the folder: files are then encrypted in members’ browsers.'}
          </p>
          {progress != null && (
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-blue-500 transition-all" style={{ width: `${progress}%` }} /></div>
          )}
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !file || file.size > data.maxBytes} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">
              {busy ? `Uploading${progress != null ? ` ${progress}%` : '…'}` : 'Upload'}
            </button>
            <button type="button" onClick={reset} className="text-sm text-slate-500 hover:text-slate-300 px-2">Cancel</button>
          </div>
        </form>
      )}
      {panel === 'link' && (
        <form onSubmit={addLink} className="rounded-2xl border border-slate-800 bg-dr-card p-4 space-y-3">
          <input value={form.url} onChange={e => setForm(v => ({ ...v, url: e.target.value }))} type="url" required placeholder="https://…" className={inputCls} autoFocus />
          <input value={form.title} onChange={e => setForm(v => ({ ...v, title: e.target.value }))} maxLength={200} placeholder="Title (optional)" className={inputCls} />
          <textarea value={form.description} onChange={e => setForm(v => ({ ...v, description: e.target.value }))} rows={2} maxLength={2000} placeholder="Description (optional)" className={inputCls} />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">{busy ? 'Adding…' : 'Add link'}</button>
            <button type="button" onClick={reset} className="text-sm text-slate-500 hover:text-slate-300 px-2">Cancel</button>
          </div>
        </form>
      )}
      {panel === 'folder' && (
        <form onSubmit={addFolder} className="flex flex-wrap gap-2 rounded-2xl border border-slate-800 bg-dr-card p-4">
          <input value={form.folderName} onChange={e => setForm(v => ({ ...v, folderName: e.target.value }))} maxLength={120} required autoFocus
            placeholder={data.path.length ? `New folder inside ${data.path[data.path.length - 1].name}` : 'New folder name'} className={`${inputCls} flex-1 min-w-[12rem]`} />
          {data.canSeal && !hereRoot && (
            <label className="flex w-full items-start gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={sealIt} onChange={e => setSealIt(e.target.checked)} className="mt-0.5 accent-emerald-500" />
              <span><span className="font-semibold text-slate-100">🔐 Seal this folder</span>: {SEALED_FOLDER}</span>
            </label>
          )}
          <button type="submit" disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">Create folder</button>
          <button type="button" onClick={reset} className="text-sm text-slate-500 hover:text-slate-300 px-2">Cancel</button>
        </form>
      )}

      {data.publicOnly && <PublicOnlyNote what="documents" />}

      {/* Find: words and/or tags, through this folder and every folder inside it */}
      {showFindBar && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input type="search" value={q} onChange={e => setQ(e.target.value)} maxLength={100} aria-label="Find documents"
              placeholder={here ? `Find in “${here}” and the folders inside it` : 'Find in all folders'}
              className={`${inputCls} min-w-[12rem] flex-1 py-1.5`} />
            {data.canModerate && (
              <button type="button" onClick={() => void openTagManager()} title="Add, rename, recolour or delete this Society’s document tags"
                className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-500">Document tags</button>
            )}
          </div>
        </div>
      )}

      {/* Listing: Find results, or this folder's folders and documents */}
      {finding ? (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-dr-card">
          <p className="border-b border-slate-800 px-4 py-2 text-xs text-slate-400" aria-live="polite">
            {!findReady ? 'Searching…' : <>
              {found!.total === 0 ? 'Nothing found' : `${found!.total} found`} in {here ? <>“{here}” and the folders inside it</> : 'all folders'}
              {activeTags.length > 0 && <> with {activeTags.length === 1 ? 'the tag' : 'all the tags'} {activeTags.map(id => tagById.get(id)?.name).join(', ')}</>}
              {q.trim() && <> matching “{q.trim()}”</>}
              {found!.total > found!.limit && <>, showing the first {found!.limit}</>}
              . <span className="text-slate-500">Sealed folders aren’t searched.</span>
              {' '}<button type="button" onClick={clearFind} className="text-blue-400 hover:underline">Clear</button>
            </>}
          </p>
          {results.length > 0 && <ul className="divide-y divide-slate-800/60">{results.map(i => itemRow(i, true))}</ul>}
        </div>
      ) : null}
      {/* Find at the top level also searches what linked Societies pushed here (tags match by name) */}
      {finding && !data.path.length && !data.publicOnly && (
        <LinkedDocuments societyId={societyId} find={{ q: q.trim(), tags: activeTags.map(id => tagById.get(id)?.name ?? '').filter(Boolean) }} />
      )}
      {finding ? null : data.folders.length === 0 && sorted.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-dr-card p-10 text-center text-sm text-slate-500">
          {data.publicOnly ? 'This Society hasn’t made any documents Public.' : data.path.length ? 'This folder is empty.' : 'No documents yet.'}
          {data.canPost ? ' Upload a file, add a link or write a note.' : ''}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-dr-card">
          <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_5rem_6.5rem_3.5rem_5rem_17rem] gap-3 border-b border-slate-800 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <span>Name</span><span>Size</span><span>Added</span><span className="text-right">Opens</span><span className="text-right">Downloads</span><span />
          </div>
          <ul className="divide-y divide-slate-800/60">
            {data.folders.map(f => (
              <li key={f.id} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-800/30">
                <button onClick={() => goFolder(f.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300">
                    <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" /></svg>
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-100">{f.seal_root && <span className="mr-1" title="Sealed: end-to-end encrypted">🔐</span>}{f.name}</span>
                    <span className="text-xs text-slate-500">{f.item_count} item{f.item_count === 1 ? '' : 's'}</span>
                  </span>
                </button>
                {data.canModerate && (
                  <span className="flex gap-1">
                    {!!data.pushTo && !f.seal_root && <PushButton societyId={societyId} kind="folder" id={f.id} name={f.name} state={f.pushed} onChanged={() => void load()} />}
                    {canSend && !f.seal_root && <IconAction icon="move" label="Move / copy" onClick={() => startSend({ type: 'folder', id: f.id, name: f.name })} className="text-violet-300 hover:text-violet-200" />}
                    {data.canSeal && !f.seal_root && !hereRoot && <IconAction icon="seal" label="Seal" hint="end-to-end encrypt this folder" onClick={() => sealFolder(f)} disabled={!!converting} className="text-emerald-300 hover:text-emerald-200" />}
                    {(!f.seal_root || rootKeys.get(f.seal_root)?.keys.size) && <IconAction icon="edit" label="Rename" onClick={() => renameFolder(f)} className="text-slate-400 hover:text-slate-200" />}
                    <IconAction icon="trash" label="Delete" onClick={() => deleteFolder(f)} className="text-rose-400 hover:text-rose-300" />
                  </span>
                )}
              </li>
            ))}
            {sorted.map(i => itemRow(i))}
          </ul>
        </div>
      )}

      {/* Linked Societies: what they have pushed to this one, at the top level */}
      {!data.publicOnly && !data.path.length && !finding && <LinkedDocuments societyId={societyId} />}

      {managingTags && (
        <SwatchManager title="Document tags" url={`${base}/documents/tags`} items={data.tags ?? []} counts={managingTags.counts}
          noun="document" openLabel=""
          intro="Members put these tags on documents, notes and links, and everyone can filter the folder list by them. Changes save as you make them."
          onChanged={() => void load()} onClose={() => setManagingTags(null)} />
      )}
      {versionsOf && (
        <VersionsDialog base={base} docId={versionsOf.id} canModerate={data.canModerate} startCheckIn={versionsOf.checkIn}
          onEditNote={() => { const id = versionsOf.id; setVersionsOf(null); void editNote(id); }}
          onClose={() => setVersionsOf(null)} onChanged={() => void load()} />
      )}
      {downloadAsk && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px]" onClick={() => setDownloadAsk(null)} />
          <div role="dialog" aria-modal="true" aria-labelledby="dl-ask-title"
            className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-dr-card text-left shadow-2xl">
            <div className="space-y-3 px-5 py-4">
              <p id="dl-ask-title" className="text-sm font-semibold text-slate-100">Going to edit “{downloadAsk.title}”?</p>
              <p className="text-sm leading-relaxed text-slate-300">
                If you plan to change it and upload it again, check it out first. Others will see you’re working on it,
                and nobody else can change it until you check it back in with your new version.
              </p>
              <p className="text-xs text-slate-500">Just want a copy to read or keep? Download it without checking out.</p>
              <label className="flex items-center gap-2 text-xs text-slate-400">
                <input type="checkbox" checked={skipAsk} onChange={e => setSkipAsk(e.target.checked)} className="accent-blue-500" />
                Don’t ask me again on this device
              </label>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button onClick={() => void finishDownload(true)} autoFocus
                  className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400">Check out and download</button>
                <button onClick={() => void finishDownload(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800">Just download</button>
                <button onClick={() => setDownloadAsk(null)} className="px-2 text-sm text-slate-500 hover:text-slate-300">Cancel</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {sharing && <ShareDialog base={base} society={societyId} outside={shareOutside(sharing)} doc={sharing} plainBytes={() => plainBytes(sharing)} onClose={() => { setSharing(null); void load(); }} />}

      {!data.canPost && !data.publicOnly && (
        <p className="text-xs text-slate-500">
          <Link href="/login" className="text-blue-400 hover:underline">Log in</Link> and join this Society to add documents.
        </p>
      )}
    </div>
  );
}
