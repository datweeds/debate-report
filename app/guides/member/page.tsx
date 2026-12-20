import Link from 'next/link';
import type { Metadata } from 'next';
import { getSession } from '@/lib/auth';
import GuideShell, { Item, List, LoginForGuide, Note, P, Steps, Sub, type GuideSection } from '@/components/guides/GuideShell';

export const metadata: Metadata = { title: 'Member guide', robots: { index: false } };

const a = (href: string, text: string) => <Link href={href} className="text-blue-400 underline underline-offset-2 hover:text-blue-300">{text}</Link>;

const SECTIONS: GuideSection[] = [
  { id: 'welcome', title: 'Welcome', body: <>
    <P>
      new.vote is where communities debate with evidence, decide together and organise. Each community is a
      <strong className="text-slate-100"> Society</strong>. As a member you can take part in its debates and polls, talk,
      meet, share material and help with its projects, whichever of these tools your Society has switched on.
    </P>
  </> },

  { id: 'account', title: 'Your account', short: 'Account', body: <>
    <List items={[
      <>You sign in with a <strong className="text-slate-100">passkey</strong>: your fingerprint, face or device PIN. There’s no password to remember or leak.</>,
      <>Keep your <strong className="text-slate-100">recovery words</strong> somewhere safe; they let you in if you lose your device. Add passkeys for other devices in {a('/profile', 'your profile')}.</>,
      <>Your username can be anonymous. An email address is optional.</>,
    ]} />
  </> },

  { id: 'joining', title: 'Joining a Society', short: 'Joining', body: <>
    <List items={[
      <Item name="Public Societies:">join with one click.</Item>,
      <Item name="Apply Societies:">ask to join; a Society Admin approves your request.</Item>,
      <Item name="Invite Societies:">join through an invite link from a member or Society Admin.</Item>,
    ]} />
    <P>Societies you belong to appear in the menu, with a badge for anything new since you last looked.</P>
  </> },

  { id: 'debate', title: 'Taking part in debates', short: 'Debate', body: <>
    <P>A debate centres on a motion. Arguments for and against are laid out as a map, so you can follow how each point supports or challenges it.</P>
    <List items={[
      <Item name="Add a statement:">a claim, a warrant (the reasoning), evidence, an impact, a rebuttal or a turn, each connected to the point it answers.</Item>,
      <Item name="Vote:">agree or disagree with individual statements; together they show where the debate stands.</Item>,
      <Item name="Back it up:">cite sources. Quality checks flag unsupported points, and may warn you as you write.</Item>,
      <Item name="Flag:">report a statement that breaks the rules, with a reason.</Item>,
    ]} />
    <P>New to structured debate? Read {a('/how-it-works', 'how debate works')}.</P>
  </> },

  { id: 'polls', title: 'Voting in polls', short: 'Polls', body: <>
    <Steps items={[
      <>Open the poll from the Polls tab and answer each question; you’ll see your choices for review before you vote.</>,
      <>Cast your vote. You get a <strong className="text-slate-100">receipt</strong>: copy it somewhere safe.</>,
      <>Paste your receipt into the poll’s <strong className="text-slate-100">audit log</strong> at any time to check your ballot was counted.</>,
    ]} />
    <List items={[
      <>In a <em>secret</em> poll no one, including the Society Admins and new.vote, can tell how you voted. In a <em>named</em> poll the Society Admins can; the poll tells you which it is.</>,
      <>If the poll allows it, you can change your vote until it closes. Your new ballot replaces the old one.</>,
    ]} />
  </> },

  { id: 'talk', title: 'Discussions and calls', short: 'Talk', body: <>
    <Sub title="Discussions">
      <P>Start a thread or reply in one, react to posts, and edit or delete your own. If something crosses a line, use <strong className="text-slate-100">Report</strong>: the Society Admins are told, and your report is kept private.</P>
    </Sub>
    <Sub title="Meet">
      <P>Join a room from the Meet tab with your microphone and camera. In an end-to-end encrypted room you’ll need the passphrase your Society shares; calls there can’t be seen or heard by anyone else, including us. Calls are never recorded.</P>
    </Sub>
  </> },

  { id: 'together', title: 'Working together', short: 'Organise', body: <>
    <List items={[
      <Item name="Documents:">open and download shared files and links; upload your own (up to 10 MB each). To work on a file or note together, <strong>Check out</strong> it: it’s registered as yours and nobody else can change it until you <strong>Check in</strong> the new version. The version it replaces goes to the archive, named with the date and time; <strong>Versions</strong> lists every earlier version to view, download or restore. (Not in sealed folders.) Put the Society’s colour-coded <strong>tags</strong> on any document, note or link with its tag button (Society Admins choose the tags); then click a tag, or type in <strong>Find</strong>, to search the folder you’re in and every folder inside it, with each result showing where it is.</Item>,
      <Item name="Events:">see what’s coming up, filter by tag or by your response (attending, not attending, not responded), and add any event to your own calendar.</Item>,
      <Item name="Projects:">see the plan, update the tasks you’re allocated, file status reports, and log risks and issues.</Item>,
      <Item name="Principles:">read the rules your Society runs by, ask for a principle to be reviewed, discuss it, or debate it.</Item>,
      <Item name="News:">read the Society’s magazine of stories on its topics.</Item>,
      <Item name="Tasks:">your own to-do list in each Society, outside Projects: add a task with a due date, sort it into your own categories, pin the urgent ones to the top, and mark it Complete or Cancelled. Tasks are private unless you share them. When one grows into real work, <strong>Convert to project task…</strong> moves it into a project.</Item>,
      <Item name="Pins and categories:">pin any task or project task to keep it at the top of your list. Pins and categories are yours alone; nobody else sees them.</Item>,
    ]} />
    <Sub title="Events in your own calendar app">
      <P>If your Society’s admins allow calendar links, you can have all its events appear in Proton, Apple, Google or Outlook calendars, kept up to date.</P>
      <Steps items={[
        <>In the Society’s Events tab, choose <strong className="text-slate-100">Subscribe</strong>.</>,
        <>Read why the link must stay private, tick to agree, and choose <strong className="text-slate-100">Make my link</strong>. Copy it straight away: it’s shown only once.</>,
        <>In your calendar app, add it as a subscription: in Proton Calendar, next to “Other calendars” choose + → Add calendar from URL; in Apple Calendar, New Calendar Subscription; in Google Calendar, Other calendars → + → From URL; in Outlook, Add calendar → Subscribe from web.</>,
      ]} />
      <Note>Anyone who has your link can read every event, including places and meeting links, without signing in. Keep it to your own calendar app. If it might have been shared, choose Subscribe → Make a new link, and the old one stops working. Apps check for changes every few hours, and the link stops working if you leave the Society.</Note>
    </Sub>
  </> },

  { id: 'mystuff', title: 'My Stuff', short: 'My Stuff', body: <>
    <P>{a('/my-stuff', 'My Stuff')} gathers what’s yours from every Society you belong to: the discussions, events, documents, polls and debate statements you started or took part in, your tasks and project tasks, projects you run, and your requests to join.</P>
    <List items={[
      <>Filter by type, Society and period, by a task’s status (New, In progress, Paused, Complete or Cancelled), or show only your 📌 pinned tasks.</>,
      <>Choose any row to open it where it lives.</>,
    ]} />
  </> },

  { id: 'linking', title: 'Links, sharing and sealing', short: 'Links', body: <>
    <Sub title="Linking one item to another">
      <P>Choose <strong className="text-slate-100">📎</strong> by the text box in a discussion, an event, a task or a note, and pick a note, document, event or discussion of the Society. Readers see it as a named chip that opens a preview. Pasting the address of one of these works too. People only see what they’re allowed to open. A project task can also have a linked document, and a principle can be discussed or put to a debate from the Principles tab.</P>
    </Sub>
    <Sub title="Sharing a document outside the Society">
      <P>Society Admins can make a share link for one file, for someone without an account: choose the share icon on the document, choose how long it lasts (or Never), and copy the link straight away, as it’s shown only once. A share icon with a ring means the document has live links. A link can be revoked at any time.</P>
    </Sub>
    <Sub title="Sealed items">
      <P>A sealed discussion, folder, poll or project is end-to-end encrypted in members’ browsers, so only members with the key can read it, not new.vote. Once a Society Admin allows sealing (Manage Societies → Privacy), tick <strong className="text-slate-100">🔐 Seal this…</strong> when you create the item. You’ll set up <strong className="text-slate-100">secure access</strong> first, in your profile: keep its recovery phrase safe, because new.vote can’t recover a lost key.</P>
      <Note>Sealed items have no AI features, no automatic abuse scanning, and no emergency access by the new.vote team.</Note>
    </Sub>
  </> },

  { id: 'privacy', title: 'Your privacy', short: 'Privacy', body: <>
    <List items={[
      <>Private Societies are encrypted with their own key, and poll ballots always are.</>,
      <>new.vote’s team has no routine access to private Societies; any emergency access is logged and shown to the Society’s admins.</>,
      <>No ads, no tracking. Read the {a('/privacy', 'privacy policy')} for the details.</>,
    ]} />
  </> },

  { id: 'etiquette', title: 'Taking part well', short: 'Etiquette', body: <>
    <List items={[
      <>Debate the argument, not the person.</>,
      <>Back claims with evidence, and say when something is your opinion.</>,
      <>Represent other views fairly before answering them.</>,
      <>Respect privacy: don’t share personal information, or private Society content, without permission.</>,
      <>Follow your Society’s principles; they’re on its Principles tab.</>,
    ]} />
    <Note>Want to run your own Society? Start one from {a('/dashboard/societies', 'Manage Societies')}, then read the {a('/guides/admin', 'Admin guide')}.</Note>
  </> },
];

export default async function MemberGuide() {
  if (!(await getSession().catch(() => null))) return <LoginForGuide name="Member guide" />;
  return (
    <GuideShell kicker="Member" title="Member guide"
      lead={<>How to take part in a Society on new.vote: joining, debating, voting, talking and working together.</>}
      sections={SECTIONS}
      others={[{ href: '/guides/admin', label: 'Admin guide' }, { href: '/guides/guest', label: 'Guest guide' }]} />
  );
}
