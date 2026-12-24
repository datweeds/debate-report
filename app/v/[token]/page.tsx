import type { Metadata } from 'next';
import Link from 'next/link';
import { readFile } from 'fs/promises';
import { getSession } from '@/lib/auth';
import { publishedVideo } from '@/lib/video/published';
import { assetFor } from '@/lib/video/files';
import EmbedCode from '@/components/video/EmbedCode';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ token: string }> };

const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
const BASE = (process.env.NEXT_PUBLIC_BASE_URL ?? 'https://new.vote').replace(/\/$/, '');

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const v = await publishedVideo((await params).token, null);
  if (!v || v.visibility !== 'public') return { title: 'Video', robots: { index: false, follow: false } };
  const url = `${BASE}/v/${(await params).token}`;
  return {
    title: v.title, description: `A narrated summary of a debate in ${v.societyName}, as of ${day(v.capturedAt)}. ${v.narrator}.`,
    robots: { index: false, follow: true },
    openGraph: { type: 'video.other', title: v.title, url, images: [{ url: `${url.replace('/v/', '/api/v/')}/poster`, width: 1280, height: 720 }],
      videos: [{ url: `${url.replace('/v/', '/api/v/')}/video`, type: 'video/mp4', width: 1920, height: 1080 }] },
  };
}

// A published video, opened by its link
export default async function VideoPage({ params }: Props) {
  const { token } = await params;
  const session = await getSession().catch(() => null);
  const v = await publishedVideo(token, session);
  if (!v) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-100">This video isn’t available</h1>
        <p className="mt-2 text-sm text-slate-400">It may have been unpublished by the Society that made it.</p>
        <Link href="/" className="mt-4 inline-block text-sm text-blue-400 hover:underline">new.vote</Link>
      </div>
    );
  }
  if (!v.canWatch) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-100">This video is for members of {v.societyName}</h1>
        <p className="mt-2 text-sm text-slate-400">{session ? 'Join the Society to watch it.' : 'Log in to watch it.'}</p>
        <Link href={session ? `/society/${v.societySlug || v.societyId}/about` : `/login?next=/v/${token}`} className="mt-4 inline-block text-sm text-blue-400 hover:underline">
          {session ? `About ${v.societyName}` : 'Log in'}
        </Link>
      </div>
    );
  }
  const t = await assetFor(v.versionId, 'transcript');
  const transcript = t ? await readFile(t.file, 'utf8').catch(() => '') : '';
  const src = `/api/v/${token}`;
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <p className="text-xs uppercase tracking-wide text-slate-500">
        <Link href={`/society/${v.societySlug || v.societyId}`} className="hover:text-slate-300">{v.societyName}</Link> · Video
      </p>
      <h1 className="mt-1 text-2xl font-semibold text-slate-100">{v.title}</h1>
      <video controls preload="metadata" poster={`${src}/poster`} className="mt-4 w-full rounded-lg border border-slate-800 bg-black">
        <source src={`${src}/video`} type="video/mp4" />
        <track kind="captions" src={`${src}/captions`} srcLang="en" label="English" default />
      </video>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link href={`/chamber?resolution=${v.debateId}`} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500">Join the debate →</Link>
        <span className="text-sm text-slate-400">Read every argument, add your own, or vote.</span>
      </div>
      <p className="mt-3 text-sm text-slate-400">
        {v.narrator}. Based on the debate as of {day(v.capturedAt)}; it may have moved on since.
      </p>
      {transcript && (
        <details className="mt-6 rounded-lg border border-slate-800 bg-slate-900/40 p-4">
          <summary className="cursor-pointer text-sm font-medium text-slate-200">Transcript</summary>
          <div className="mt-3 space-y-2 text-sm leading-relaxed text-slate-300">
            {transcript.split('\n').filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}
          </div>
        </details>
      )}
      {v.visibility === 'public' && <EmbedCode url={`${BASE}/v/${token}`} />}
    </div>
  );
}
