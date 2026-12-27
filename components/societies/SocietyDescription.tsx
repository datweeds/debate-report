'use client';

import RefHtml from '@/components/refs/RefHtml';
import { looksLikeHtml } from '@/lib/richText';

// A Society's description on its About page: rich text (cleaned, with references as chips), or,
// for one written before descriptions were rich, the plain text as it was.
export default function SocietyDescription({ text }: { text: string }) {
  if (!looksLikeHtml(text)) return <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{text}</p>;
  return <RefHtml html={text} />;
}
