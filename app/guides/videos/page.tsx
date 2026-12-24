import Link from 'next/link';
import type { Metadata } from 'next';
import GuideShell, { Item, List, Note, P, Steps, Sub, type GuideSection } from '@/components/guides/GuideShell';

// Video Studio is by invitation and unlisted during the beta, so its guide isn't indexed or listed
export const metadata: Metadata = {
  title: 'Video Studio guide',
  description: 'How a Society makes a narrated video of a debate on new.vote: choosing the arguments in focus, reviewing the script, narrating it yourself or with the generated voice, approving, publishing and sharing.',
  robots: { index: false, follow: true },
};

const a = (href: string, text: string) => <Link href={href} className="text-blue-400 underline underline-offset-2 hover:text-blue-300">{text}</Link>;

const SECTIONS: GuideSection[] = [
  { id: 'what', title: 'What Video Studio is', short: 'What', body: <>
    <P>
      Video Studio is an {a('/extensions/videos', 'extension')} that turns a debate into a short narrated video, for members or for anyone, which a
      Society Admin reviews and approves twice before anyone sees it: once as a script, and again as the finished video.
    </P>
    <Note>Video Studio is in beta and available by invitation: the new.vote team switches it on for a Society. Videos can be made of Public debates in Public Societies. A sealed debate can never be made into a video.</Note>
  </> },

  { id: 'start', title: 'Getting started', short: 'Start', body: <>
    <List items={[
      <span key="s1">Once Video Studio is on, the Society has a <strong>Videos</strong> tab. Society Admins see their videos and a <strong>New video</strong> tab there; members see the videos published to them.</span>,
      <span key="s2">In the Chamber, Society Admins also have a <strong>Create video</strong> button, which starts a video of the debate they’re looking at.</span>,
      <span key="s3">The <strong>Settings</strong> tab holds the Society’s defaults: voice, length, who videos are for, whether one or two Society Admins must approve each step, and pronunciation fixes for names the voice gets wrong.</span>,
    ]} />
  </> },

  { id: 'make', title: 'Making a video, step by step', short: 'Steps', body: <>
    <Steps items={[
      <span key="m1"><strong>New video</strong>: choose the debate, the length (about 2, 3½, 5 or 9 minutes), who narrates it (the generated voice, or you), and who it’s for. new.vote takes a snapshot of the debate as it stands, so later changes don’t alter this video.</span>,
      <span key="m2"><strong>Script</strong>: in about a minute new.vote proposes which arguments to focus on and writes the narration. Nothing is voiced yet.</span>,
      <span key="m3"><strong>Script review</strong>: change the arguments in focus, edit the narration, deal with anything under <strong>Needs attention</strong>, and, if you’re narrating it yourself, record each scene. Then choose <strong>Approve script and make the video</strong>.</span>,
      <span key="m4"><strong>Making the video</strong>: the voice, pictures and captions are put together on new.vote’s own server. Usually 5 to 15 minutes; a 9-minute video, or one with your own recordings, can take 20 to 30. You can leave the page.</span>,
      <span key="m5"><strong>Final review</strong>: watch it all the way through, with the captions, and approve it, or request changes (back to script review).</span>,
      <span key="m6"><strong>Publish</strong>: to members, or to anyone with the link. Nothing is published until you press Publish.</span>,
    ]} />
  </> },

  { id: 'contents', title: 'What’s in a video', short: 'Contents', body: <>
    <List items={[
      <Item key="c1" name="Introduction:">new.vote, how to get in touch, and what the video covers.</Item>,
      <Item key="c2" name="The question:">the debate’s resolution and its Society, and why it matters (from a framework statement or the debate’s description), over the argument map.</Item>,
      <Item key="c3" name="All the arguments:">every claim at a glance in two columns, For and Against, with the ones in focus highlighted.</Item>,
      <Item key="c4" name="The arguments in focus:">each one with its best warrant, evidence and impact (two pieces of evidence in a 9-minute video), shown on screen in the members’ own words.</Item>,
      <Item key="c5" name="Key exchanges:">claims and the rebuttals or turns that answer them.</Item>,
      <Item key="c6" name="Votes and who’s winning:">the vote totals, and which side is ahead on votes and argument completeness, or that it’s too early to tell.</Item>,
      <Item key="c7" name="Finish:">a link and QR code to the debate, and who narrates the video.</Item>,
    ]} />
  </> },

  { id: 'focus', title: 'How the arguments are chosen', short: 'Focus', body: <>
    <P>
      A video looks briefly at every argument, then closely at the most debated: 2, 4, 6 or 8 claims, depending on its length. A claim’s
      <strong> activity</strong> counts everything in its branch of the debate (the claim and the statements under it):
    </P>
    <List items={[
      <span key="f1">1 for each vote, agree or disagree alike, so engagement counts, not popularity;</span>,
      <span key="f2">1 for each chat message (only the number is read, never the messages);</span>,
      <span key="f3">3 for each rebuttal or turn, where the sides answer each other;</span>,
      <span key="f4">1 for each other statement under it (warrants, evidence, impacts).</span>,
    ]} />
    <P>
      Each side always gets its most active claim; the other places go to the most active claims on either side. Ties go to the more complete
      argument. If the focus ends up uneven, the script review says so, and you accept it with a reason or change the focus.
    </P>
    <P>
      To change it, open <strong>Arguments in focus</strong> in script review. Every claim is listed with its activity; tick the ones you want and save.
      Scenes for claims you keep stay as they are; scenes for new ones are written for you (by AI, or from the debate’s own words if AI is off),
      and the exchanges and the overview follow.
    </P>
  </> },

  { id: 'script', title: 'Reviewing the script', short: 'Script', body: <>
    <List items={[
      <Item key="r1" name="Scenes:">on the left. Reorder them, hide any you don’t want, or restore them.</Item>,
      <Item key="r2" name="Narration:">edit, add or remove lines. Each line cites the statements it draws on: every factual line must cite one shown in its scene.</Item>,
      <Item key="r3" name="Rewrite with AI:">writes one scene again. The cost is shown first.</Item>,
      <Item key="r4" name="Needs attention:">the checks run on every version. <strong>Blocking</strong> items (a number that isn’t in the statements, a line with no source, a statement since retracted) must be fixed. <strong>Advisory</strong> items (unsourced evidence, an uneven balance, few voters) can be accepted with a reason.</Item>,
      <Item key="r5" name="Check the meaning:">asks the AI whether any line goes beyond or distorts what its statements say. It’s advice for you, never a decision.</Item>,
      <Item key="r6" name="Voice and narration:">the voice and its pace, pronunciation fixes, and whether you narrate it yourself.</Item>,
    ]} />
    <P>Every save is a new version, and older versions can be viewed and restored. If two Society Admins edit at once, the second is asked to reload rather than overwrite the first.</P>
  </> },

  { id: 'record', title: 'Narrating it yourself', short: 'Recording', body: <>
    <P>
      Choose <strong>My own recording</strong> when you start the video, or under Voice and narration. A <strong>Your recordings</strong> panel then lists
      every scene with its words. Each scene needs one take before the script can be approved.
    </P>
    <List items={[
      <Item key="t1" name="Record here:">choose Record: your camera (or only your microphone) starts, with the scene’s words beside the preview as a teleprompter. After a countdown, read it, stop, play it back, and use it or record again.</Item>,
      <Item key="t2" name="Or upload:">a file from your phone or camera: MP4, MOV, WebM, M4A, MP3 or WAV, up to 99 MB and 3 minutes a scene.</Item>,
      <Item key="t3" name="On camera:">you fill the screen for the introduction, with your name if you give one, then move to a circle in the corner while the debate is shown. With a sound file, only your voice is used.</Item>,
      <Item key="t4" name="Changing the words:">a recording made before a scene’s words changed is marked. Record it again, or keep it if it still fits.</Item>,
    ]} />
    <Sub title="Tips">
      <List items={[
        <span key="p1">Record all the scenes in one sitting: same place, light and clothes. Face a window or a lamp, not away from one.</span>,
        <span key="p2">Camera at eye level, in landscape, with your head and shoulders in the middle (inside the dotted circle). A phone or clip-on microphone close to you sounds far better than a laptop’s.</span>,
        <span key="p3">Leave a second of quiet before and after you speak: it’s trimmed off. If you stumble, pause and say the sentence again, or record the take again.</span>,
        <span key="p4">Captions show the script, so keep to the words.</span>,
      ]} />
    </Sub>
  </> },

  { id: 'winning', title: 'Who’s winning', short: 'Winning', body: <>
    <P>The video shows three measures, worked out by new.vote from the snapshot, not by AI:</P>
    <List items={[
      <Item key="w1" name="Votes:">the balance of votes across the arguments.</Item>,
      <Item key="w2" name="Argument completeness:">each claim earns a point each for a warrant, evidence and an impact behind it, and half a point more if the evidence has a source.</Item>,
      <Item key="w3" name="Overall:">half votes, half completeness. A side with 55% or more is ahead; otherwise the sides are level.</Item>,
    ]} />
    <P>
      While the debate is open, this is always described as “on these measures” and “not a verdict”. If fewer than 3 members have voted and there
      have been fewer than 2 rebuttals or turns, the video says it’s <strong>too early to tell</strong>, and ends by asking viewers to join in: “Click the link
      below this video, or scan the code.” The video’s page has a <strong>Join the debate</strong> button under the player.
    </P>
  </> },

  { id: 'publish', title: 'Publishing and sharing', short: 'Sharing', body: <>
    <List items={[
      <Item key="u1" name="Members only:">members watch it in the Videos tab, or by its link after logging in.</Item>,
      <Item key="u2" name="Anyone with the link:">for debates anyone can read. You get a link to share and code to embed it on your website.</Item>,
      <Item key="u3" name="Unpublish:">at any time; the link and embeds stop working at once. Downloaded copies can’t be recalled.</Item>,
      <Item key="u4" name="Out of date:">if the debate changes after the snapshot, the video is marked, with a button to make a new version from the debate as it is now. The published version stays up until you publish the new one.</Item>,
      <Item key="u5" name="Moderation:">if a statement featured in a video is removed or hidden by moderation, a published video is unpublished automatically and Society Admins are told. If one is retracted or flagged, they’re alerted.</Item>,
    ]} />
  </> },

  { id: 'fair', title: 'Fairness, privacy and cost', short: 'Fairness', body: <>
    <List items={[
      <span key="x1">Everything shown on screen is the debate’s own words. The AI writes only narration, from the statements selected, and every line is traced to its sources.</span>,
      <span key="x2">Members are never named, and individual votes are never read: only totals and the number of people who voted. With fewer than 5 voters, the script review warns that totals could show how someone voted.</span>,
      <span key="x3">Every video says who narrates it, an AI voice or a person, and gives the date of the snapshot. It always has captions and a transcript.</span>,
      <span key="x4">Writing scripts uses the Society’s AI, within its monthly allowance or its own AI account; the cost is shown before you start. The voice and the pictures are made on new.vote’s own server, free during the beta.</span>,
    ]} />
    <P>See the {a('/extensions/videos', 'Video Studio extension page')} for what it stores, or the {a('/guides/admin', 'Admin guide')} for running a Society.</P>
  </> },
];

export default function VideoGuide() {
  return (
    <GuideShell kicker="Video Studio" title="Video Studio guide"
      lead={<>How a Society turns a debate into a narrated video: choosing what to focus on, reviewing the script, narrating it, approving and sharing it.</>}
      sections={SECTIONS}
      others={[{ href: '/guides/admin', label: 'Admin guide' }, { href: '/guides/debate', label: 'Debate guide' }]} />
  );
}
