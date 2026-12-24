'use client';

import { useState } from 'react';

// The code to embed a public video on another website
export default function EmbedCode({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const code = `<iframe src="${url}/embed" width="640" height="360" title="Video from new.vote" style="border:0;max-width:100%;aspect-ratio:16/9;height:auto" allow="fullscreen" loading="lazy"></iframe>`;
  return (
    <details className="mt-4 rounded-lg border border-slate-800 p-3">
      <summary className="cursor-pointer text-sm text-slate-200">Embed on a website</summary>
      <textarea readOnly rows={3} value={code} onFocus={e => e.currentTarget.select()} aria-label="Embed code"
        className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 p-2 font-mono text-xs text-slate-300" />
      <button type="button" className="text-xs text-blue-300 hover:underline" onClick={() => { void navigator.clipboard?.writeText(code); setCopied(true); }}>{copied ? 'Copied' : 'Copy the code'}</button>
    </details>
  );
}
