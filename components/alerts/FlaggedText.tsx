// The text an alert is about. When the scanner can say which words caused it,
// those are shown in context and highlighted; otherwise the start of the text.

export type Excerpt = { flag: string; before: string; match: string; after: string };

const WHY: Record<string, string> = {
  profanity: 'Bad language',
  pii: 'Personal data',
  hate_speech: 'Hostile or abusive',
};

// Notes are stored as HTML: show them as plain words
export function plainText(s: string | null | undefined) {
  if (!s) return '';
  if (!/^\s*</.test(s)) return s;
  return s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
}

export default function FlaggedText({ text, excerpts, max = 140 }: {
  text: string | null | undefined; excerpts?: Excerpt[] | null; max?: number;
}) {
  const plain = plainText(text);
  if (excerpts?.length) {
    return (
      <div className="space-y-1.5">
        {excerpts.map((e, i) => (
          <blockquote key={i} className="rounded-lg border-l-2 border-rose-500/50 bg-slate-900/50 px-3 py-2 text-sm text-slate-300 leading-relaxed">
            <span className="mr-2 text-[10px] font-semibold uppercase tracking-wide text-rose-300 not-italic">{WHY[e.flag] ?? e.flag}</span>
            <span className="italic">{e.before}</span>
            <mark className="rounded bg-rose-500/30 px-0.5 font-semibold text-rose-100 not-italic">{e.match}</mark>
            <span className="italic">{e.after}</span>
          </blockquote>
        ))}
      </div>
    );
  }
  return (
    <>
      <blockquote className="rounded-lg border-l-2 border-slate-700 bg-slate-900/50 px-3 py-2 text-sm text-slate-300 leading-relaxed italic">
        {plain.length > max ? plain.slice(0, max) + '…' : plain}
      </blockquote>
      {excerpts && !excerpts.length && plain.length > max && (
        <p className="text-xs text-slate-500">The scanner couldn’t point to the exact words in the copy kept with this alert: open the item to read it in full.</p>
      )}
    </>
  );
}
