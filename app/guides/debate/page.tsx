import Link from 'next/link';
import type { Metadata } from 'next';
import GuideShell, { Item, List, Note, P, Steps, Sub, type GuideSection } from '@/components/guides/GuideShell';

// The Debate guide: how structured debate works on new.vote, from reading a debate to running one.
// Replaces the old stand-alone guide at debate.support. Public: anyone can read it.

export const metadata: Metadata = {
  title: 'Debate guide',
  description: 'How structured debate works on new.vote: the parts of an argument, reading a debate, voting, adding arguments, spotting fallacies and running a debate.',
};

const a = (href: string, text: string) => <Link href={href} className="text-blue-400 underline underline-offset-2 hover:text-blue-300">{text}</Link>;
const B = ({ children }: { children: React.ReactNode }) => <strong className="font-semibold text-slate-100">{children}</strong>;

// A simple accessible table: a caption, column headers, and rows of cells.
function Table({ caption, head, rows }: { caption: string; head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-blue-900/30">
      <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-slate-900/60">
          <tr>{head.map(h => <th key={h} scope="col" className="px-3 py-2.5 font-semibold text-slate-200">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-blue-900/20 align-top">
              {r.map((c, j) => j === 0
                ? <th key={j} scope="row" className="px-3 py-2.5 font-semibold text-slate-100">{c}</th>
                : <td key={j} className="px-3 py-2.5 leading-relaxed text-slate-300">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Statement types: what each is, which side it takes, and what can be attached to it
const TYPES: React.ReactNode[][] = [
  ['Resolution', 'The motion being debated, e.g. “This house believes that remote work should be the standard.” Written by a Society Admin and fixed for the whole debate.', 'Neither', 'Framework, Claim'],
  ['Framework', 'How the resolution should be judged: the lens or criteria, e.g. cost and benefit, or human rights. At most one per debate.', 'Neither', 'Warrant, Evidence, Rebuttal'],
  ['Claim', 'A clear point that supports or opposes the resolution, e.g. “Remote work increases productivity.”', 'You choose', 'Warrant, Evidence, Impact, Rebuttal'],
  ['Warrant', 'The reasoning: why the evidence proves the claim.', 'You choose', 'Evidence, Rebuttal'],
  ['Evidence', 'The facts behind the reasoning: data, a study, an example or expert testimony, with its source.', 'Neither', 'Rebuttal'],
  ['Impact', 'Why the point matters: the harm or benefit that follows if it’s true.', 'You choose', 'Warrant, Evidence, Rebuttal'],
  ['Rebuttal', 'A challenge to another statement, explaining why it’s wrong or weak. A rebuttal that disproves the statement is a refutation.', 'Always against what it answers', 'Warrant, Evidence, Turn, Rebuttal'],
  ['Turn', 'Accepts the other side’s point but shows it actually helps your side.', 'You choose', 'Warrant, Evidence, Rebuttal'],
];

// Fallacies, alphabetical. Formal = a fault in the argument's shape; informal = a fault in its content.
const FALLACIES: [string, 'Formal' | 'Informal', string, string][] = [
  ['Ad hominem', 'Informal', 'Attacks the person instead of their argument.', '“You can’t trust his climate data, he’s an activist.”'],
  ['Affirming the consequent', 'Formal', 'If P then Q; Q; so P. Reverses a conditional.', '“If it rains the street is wet. The street is wet, so it rained.” (It could be a sprinkler.)'],
  ['Appeal to authority', 'Informal', 'True because an expert or celebrity says so, without evidence or relevant expertise.', '“This supplement works: a celebrity doctor recommends it.”'],
  ['Appeal to consequences', 'Informal', 'True or false depending on whether we like the result.', '“If that were true life would be meaningless, so it must be false.”'],
  ['Appeal to emotion', 'Informal', 'Uses fear, pity or anger in place of reasons.', '“Think of the suffering children if you don’t support this!”'],
  ['Appeal to ignorance', 'Informal', 'Treats a lack of evidence as proof.', '“No one has proved aliens don’t visit us, so they do.”'],
  ['Appeal to nature', 'Informal', 'Good because natural, bad because unnatural.', '“GM crops are bad because they’re unnatural.”'],
  ['Appeal to novelty', 'Informal', 'Better because it’s new.', '“This theory is the latest, so it beats the old ones.”'],
  ['Appeal to pity', 'Informal', 'Asks for sympathy instead of giving evidence.', '“Don’t fail me, my family depends on this degree.”'],
  ['Appeal to tradition', 'Informal', 'Right because it’s how things have always been done.', '“We’ve always done it this way.”'],
  ['Argument from incredulity', 'Informal', 'False because it’s hard to imagine.', '“I can’t see how that could happen naturally, so it didn’t.”'],
  ['Bandwagon', 'Informal', 'True or good because many people believe or do it.', '“Billions use this app, so it must be the best.”'],
  ['Base rate fallacy', 'Informal', 'Ignores how common something is to begin with.', '“The test is 99% accurate and I tested positive, so I must have this rare disease.”'],
  ['Burden of proof shift', 'Informal', 'Demands the other side disprove a claim instead of proving it.', '“Prove it isn’t true; until you do, it is.”'],
  ['Circular reasoning (begging the question)', 'Informal', 'Uses the conclusion as one of its own reasons.', '“This book is true because it says it is true.”'],
  ['Composition', 'Informal', 'True of the parts, so true of the whole.', '“Each atom is invisible, so the table is invisible.”'],
  ['Conjunction fallacy', 'Informal', 'Judges a detailed story more likely than a simpler one it contains.', '“Linda is a bank clerk and a campaigner” judged likelier than “Linda is a bank clerk”.'],
  ['Continuum fallacy', 'Informal', 'No sharp dividing line, so no real difference.', '“There’s no exact point someone becomes bald, so no one is bald.”'],
  ['Denying the antecedent', 'Formal', 'If P then Q; not P; so not Q.', '“If you study you’ll pass. You didn’t study, so you won’t pass.”'],
  ['Division', 'Informal', 'True of the whole, so true of every part.', '“The team is great, so every player is great.”'],
  ['Ecological fallacy', 'Informal', 'Applies a group average to one person.', '“That country’s average is high, so you must be too.”'],
  ['Equivocation', 'Informal', 'Changes the meaning of a word part-way through.', '“A river has banks. Money is kept in banks. So money is kept in rivers.”'],
  ['Existential fallacy', 'Formal', 'Concludes that something exists from statements that don’t say so.', '“All unicorns have horns, so some unicorns have horns.”'],
  ['Fallacy fallacy', 'Informal', 'Decides a conclusion is false because the argument for it was flawed.', '“You used a straw man, so your position is wrong.”'],
  ['False cause', 'Informal', 'Treats a coincidence or weak link as cause and effect.', '“The policy started and the economy grew, so the policy caused it.”'],
  ['False dilemma', 'Informal', 'Offers only two options when there are more.', '“You’re either with us or against us.”'],
  ['Gambler’s fallacy', 'Informal', 'Thinks past random events change future odds.', '“Ten heads in a row, so tails is due.”'],
  ['Genetic fallacy', 'Informal', 'Judges a claim by where it came from, not its merits.', '“That came from a biased outlet, so it’s false.”'],
  ['Hasty generalisation', 'Informal', 'A broad conclusion from a small or unrepresentative sample.', '“Two bad flights with that airline: they’re all terrible.”'],
  ['Illicit major', 'Formal', 'A syllogism whose conclusion says more than its premises.', '“All A are B. No C are A. So no C are B.”'],
  ['Loaded question', 'Informal', 'A question that assumes something disputed.', '“Have you stopped cheating on your taxes?”'],
  ['Ludic fallacy', 'Informal', 'Treats messy real life as if it were a game of dice.', '“The model predicts the market as neatly as a coin toss.”'],
  ['Masked man', 'Formal', 'Swaps identical things where knowledge or belief is involved.', '“I know Clark Kent. Clark Kent is Superman. So I know Superman.”'],
  ['Moving the goalposts', 'Informal', 'Raises the bar once the evidence arrives.', '“Show me one example. Fine, now show me ten.”'],
  ['Nirvana fallacy', 'Informal', 'Rejects a good solution because it isn’t perfect.', '“Vaccines don’t stop every case, so they’re useless.”'],
  ['No true Scotsman', 'Informal', 'Redefines a group to shut out counter-examples.', '“No true patriot would criticise the country.”'],
  ['Poisoning the well', 'Informal', 'Discredits someone before they’ve spoken.', '“Don’t listen to her, she’s biased.”'],
  ['Post hoc', 'Informal', 'A happened before B, so A caused B.', '“I wore my lucky socks and we won.”'],
  ['Red herring', 'Informal', 'Changes the subject to distract.', '“Why worry about pollution when jobs matter more?”'],
  ['Reification', 'Informal', 'Treats an idea as if it were a real thing that acts.', '“Society demands obedience.”'],
  ['Slippery slope', 'Informal', 'Claims one step will lead to disaster, without showing how.', '“If we allow this, society will collapse.”'],
  ['Special pleading', 'Informal', 'Applies a rule to everyone except yourself, without reason.', '“The rules apply to everyone, but my case is different.”'],
  ['Straw man', 'Informal', 'Distorts the other side’s view to make it easier to attack.', '“She wants gun regulation, so she wants to ban all guns.”'],
  ['Sunk cost', 'Informal', 'Carries on because of what’s already been spent.', '“We’ve spent millions, so we must keep going.”'],
  ['Texas sharpshooter (cherry picking)', 'Informal', 'Picks only the data that fits and ignores the rest.', '“Look at my winning stock picks!” (hiding the losers)'],
  ['Tu quoque (you too)', 'Informal', 'Dismisses criticism because the critic does the same.', '“You criticise speeding, but you’ve sped too.”'],
  ['Undistributed middle', 'Formal', 'Two things share a feature, so they must be the same.', '“All dogs are mammals. All cats are mammals. So all dogs are cats.”'],
];

const SECTIONS: GuideSection[] = [
  { id: 'start', title: 'Start here', short: 'Start', body: <>
    <P>
      A debate on new.vote is a map of arguments for and against one <B>resolution</B>. Instead of a long thread of replies,
      every point is a separate <B>statement</B> linked to the point it supports or challenges. You can see at a glance which
      arguments have evidence, which have been answered, and where support lies.
    </P>
    <P>
      Debating well sharpens your thinking. It makes you look at both sides, weigh the evidence and say clearly what you think.
      You don’t have to argue in every debate: pick the ones that matter most to you, and for the rest read the arguments and vote.
    </P>
    <Note>
      <B>How to use this guide.</B> Read it in order the first time: what each role can do, how a debate is built, how to read
      one, then how to vote and argue. The later sections on reasoning and fallacies are there to come back to. Society Admins
      will find how to start and close a debate at the end.
    </Note>
  </> },

  { id: 'roles', title: 'Who can do what', short: 'Roles', body: <>
    <P>Choose your role in {a('/profile', 'your profile')}. Every role is free, and you can change it at any time.</P>
    <Table caption="Debate roles and what each can do" head={['Role', 'What you can do']} rows={[
      ['Visitor (not signed in)', 'Read debates in public Societies. You can’t vote, chat or add arguments.'],
      ['Follower', 'Read debates and follow Societies.'],
      ['Voter', 'Everything a Follower can do, plus vote on statements and take part in the chat.'],
      ['Debater', 'Everything a Voter can do, plus add statements and use the Argument Assistant.'],
      ['Society Admin', 'Runs a Society: starts and closes its debates, sets who can see them, and reviews flags. You become one by starting a Society.'],
    ]} />
    <P>In a private Society you also need to be a member to see its debates.</P>
  </> },

  { id: 'structure', title: 'How a debate is built', short: 'Structure', body: <>
    <P>
      Every debate follows the same structure, so it reads the same way whoever wrote it. At the top is the resolution. Under it
      are claims for and against. Each claim should be backed by a <B>warrant</B> (the reasoning) and <B>evidence</B> (the facts),
      and may have an <B>impact</B> saying why it matters. Anyone can challenge a point with a <B>rebuttal</B> or a <B>turn</B>.
    </P>
    <Table caption="The types of statement" head={['Statement', 'What it is', 'Side', 'Can have attached']} rows={TYPES} />
    <Sub title="The rules that keep it fair">
      <List items={[
        <>The resolution never changes once the debate starts. To change it, a Society Admin starts a new debate.</>,
        <>A good debate has at least one claim on each side.</>,
        <>A complete argument is <B>claim → warrant → evidence</B>. A claim with no evidence is easy to knock down.</>,
        <>Check for an existing claim before adding a new one. If yours is similar, add evidence or a warrant to it instead.</>,
        <>The resolution can’t be rebutted. Every other statement can.</>,
      ]} />
    </Sub>
  </> },

  { id: 'reading', title: 'Reading a debate', short: 'Reading', body: <>
    <Sub title="Finding a debate">
      <P>
        Open a debate from its Society’s Debate tab, or choose <B>Switch Debate</B> in the chamber. There you can search, and
        filter by Society or topic. Use the heart to add a debate to your favourites.
      </P>
    </Sub>
    <Sub title="The chamber">
      <P>Each debate opens in the chamber, which shows the same arguments in three ways:</P>
      <List items={[
        <Item name="The graph:">the arguments as a map. Statements for the resolution have a <B>green</B> border, those against have a <B>red</B> one, and neutral ones (the resolution, framework and evidence) are blue. Drag statements to rearrange them, zoom in and out, or export the graph as an image.</Item>,
        <Item name="The list:">the same statements as a table you can filter and sort, with votes for and against. Choose <B>Show metrics</B> for more columns, such as average impact. A tick shows a statement has a scientific analysis.</Item>,
        <Item name="The detail panel:">opens when you select a statement. It shows the full text, the votes, the chat about that statement, any flags and any scientific analysis.</Item>,
      ]} />
    </Sub>
    <Sub title="Statement codes">
      <P>
        Each statement has a short code: <B>CF</B> for a claim for, <B>CA</B> for a claim against, <B>FW</B> framework, <B>W</B>
        warrant, <B>E</B> evidence, <B>I</B> impact, <B>RB</B> rebuttal and <B>T</B> turn, followed by a number (for example CF2 or E14).
        Type a code in your own statement and it becomes a link to that statement.
      </P>
    </Sub>
    <Note>
      <B>Read before you vote.</B> Look for claims with no evidence, rebuttals no one has answered, and reasoning that doesn’t
      quite connect. The graph makes these easy to spot.
    </Note>
  </> },

  { id: 'voting', title: 'Voting', short: 'Voting', body: <>
    <P>You can vote on any statement once you’re a Voter, Debater or Society Admin.</P>
    <Steps items={[
      <>Select the statement and open <B>Vote</B> in the detail panel.</>,
      <>Choose <B>Agree</B> or <B>Disagree</B>.</>,
      <>Rate its <B>impact</B> from 1 (negligible) to 10 (critical): how much it matters to the debate as a whole.</>,
      <>Optionally, add a short <B>rationale</B> explaining your vote (up to 500 characters).</>,
      <>Choose <B>Confirm Vote</B>.</>,
    ]} />
    <List items={[
      <>You can change or remove your vote at any time while the debate is open. Come back to it when new evidence appears.</>,
      <>Other people see the totals, not how you voted.</>,
      <>Votes add up through the map. Agreeing with a statement that supports the resolution counts towards the <B>for</B> total of every statement above it, right up to the resolution. Agreeing with one against the resolution counts towards the <B>against</B> totals.</>,
    ]} />
  </> },

  { id: 'arguing', title: 'Adding your arguments', short: 'Arguing', body: <>
    <P>As a Debater you can add statements anywhere the structure allows.</P>
    <Steps items={[
      <>Select the statement you want to respond to: the resolution for a new claim, or any statement lower down to support or challenge it.</>,
      <>Choose the type of statement to add. Only the types allowed in that place are offered.</>,
      <>Pick a side (<B>For</B> or <B>Against</B> the resolution) where the type needs one.</>,
      <>Give it a one-sentence <B>title</B> that states your point, then add <B>detail</B>: context, reasoning and sources.</>,
      <>When adding a claim, use <B>Add Warrant + Evidence</B> to write the complete argument in one go.</>,
    ]} />
    <Sub title="Writing a strong statement">
      <List items={[
        <Item name="Be specific.">“AI reduces diagnostic errors” is better than “AI is good”.</Item>,
        <Item name="Show your reasoning.">A warrant explains why the evidence proves the claim; don’t leave readers to guess.</Item>,
        <Item name="Cite your sources.">Name the author, date and publication, or include a link.</Item>,
        <Item name="Say why it matters.">An impact statement helps voters weigh your point against others.</Item>,
        <Item name="One point per statement.">Split separate ideas into separate statements.</Item>,
      ]} />
      <P>As you write, new.vote checks your draft and warns you about common problems, such as evidence without a source or a claim that repeats one already made.</P>
    </Sub>
    <Sub title="Challenging an argument">
      <List items={[
        <Item name="Rebuttal:">explain why a statement is wrong, unsupported or irrelevant. Rebuttals can themselves be rebutted.</Item>,
        <Item name="Turn:">accept the other side’s point, then show it actually helps your side. A link turn shows the cause leads the other way; an impact turn shows the result is good for you, not bad.</Item>,
        <Item name="Counter-claim:">if your opposing point isn’t on the map yet, add a claim on the other side of the resolution, with its own warrant and evidence.</Item>,
      ]} />
    </Sub>
    <Sub title="Getting help from AI">
      <P>
        The <B>Argument Assistant</B> (the sparkle button on a statement) researches arguments for you, laid out as
        claim, evidence and warrant. Choose the ones worth adding, then check and edit them: they’re your statements once added.
        <B> Scientific analysis</B> searches peer-reviewed research about a claim and summarises the evidence for and against,
        with links to the papers. AI can be wrong, so treat both as a starting point.
        Both are on the Team and Network plans. In a Society on the free plan the buttons are still there, and explain how to get them.
      </P>
    </Sub>
    <Sub title="Changing your mind">
      <List items={[
        <Item name="Edit:">open your statement and choose Update. Once others have responded to it, only a Society Admin can change it, so the debate stays fair.</Item>,
        <Item name="Retract:">withdraw a statement you no longer stand by. Statements that support it are retracted too. Retracted statements are hidden unless someone chooses to show them.</Item>,
      ]} />
    </Sub>
  </> },

  { id: 'chat', title: 'Chat, flags and good conduct', short: 'Chat & flags', body: <>
    <Sub title="Chat">
      <P>
        Each statement has its own chat, in the detail panel, for questions and comments that aren’t arguments in themselves:
        “Can you clarify how this applies to rural areas?” Voters, Debaters and Society Admins can take part.
      </P>
    </Sub>
    <Sub title="Flags">
      <P>
        If a statement breaks the rules, flag it and choose a reason: personal data, hate speech, harassment, offensive language,
        or spam. The Society Admins review every flag. You can withdraw your own flag. Text is also checked automatically, and
        anything that fails is held for review.
      </P>
    </Sub>
    <Sub title="Good conduct">
      <List items={[
        <>Argue against ideas, never people.</>,
        <>Represent the other side fairly before you answer it.</>,
        <>Stay on the resolution. Off-topic statements may be removed.</>,
        <>Keep personal information out of debates, yours and other people’s.</>,
        <>If something of yours is removed and you think that’s wrong, ask the Society Admins, or {a('/contact', 'contact us')}.</>,
      ]} />
    </Sub>
  </> },

  { id: 'reasoning', title: 'Good reasoning', short: 'Reasoning', body: <>
    <P>Most arguments are one of two kinds, and they’re judged differently.</P>
    <Table caption="Deductive and inductive arguments" head={['Kind', 'Aims for', 'A good one is', 'Example']} rows={[
      ['Deductive', 'Certainty: if the reasons are true, the conclusion must be.', 'Valid (the conclusion follows) and sound (valid, with true reasons).', '“All mammals breathe air. Whales are mammals. So whales breathe air.”'],
      ['Inductive', 'Probability: the reasons make the conclusion likely.', 'Strong (the reasons make it likely) and cogent (strong, with true reasons).', '“Every study so far finds X, so X is probably true.”'],
    ]} />
    <P>
      Most debate arguments are inductive: evidence makes a claim more or less likely. That’s why evidence, and the warrant
      linking it to the claim, matter so much.
    </P>
  </> },

  { id: 'fallacies', title: 'Spotting fallacies', short: 'Fallacies', body: <>
    <P>
      A fallacy is a flaw in reasoning. It can make a weak argument look persuasive even when the conclusion happens to be true.
      Naming a fallacy brings a debate back to evidence and reasons, and helps everyone reading judge the argument fairly.
      If you spot one, rebut the statement and name the fallacy.
    </P>
    <List items={[
      <Item name="Formal fallacies">are faults in the shape of an argument. The conclusion doesn’t follow, whatever the words mean.</Item>,
      <Item name="Informal fallacies">are faults in the content: irrelevant points, emotional pressure, ambiguity or false assumptions. They’re far more common.</Item>,
    ]} />
    <details className="dr-panel rounded-xl px-4 py-3">
      <summary className="cursor-pointer font-semibold text-slate-100">Show all {FALLACIES.length} fallacies, A to Z</summary>
      <div className="mt-4">
        <Table caption="Fallacies, alphabetical" head={['Fallacy', 'Type', 'How to spot it', 'Example']}
          rows={FALLACIES.map(([n, t, d, e]) => [n, t, d, e])} />
      </div>
    </details>
  </> },

  { id: 'example', title: 'A worked example', short: 'Example', body: <>
    <P>Here’s how a complete argument for one side fits together.</P>
    <Table caption="Example argument" head={['Statement', 'Text']} rows={[
      ['Resolution', 'This house believes that remote work should be the standard for office jobs.'],
      ['Framework', 'Judge by the economic and social benefits to workers and employers.'],
      ['Claim (for)', 'Remote work increases productivity.'],
      ['Warrant', 'Flexible hours let people work when they’re most effective, and there’s no commute to tire them.'],
      ['Evidence', 'A published study of remote workers found a measurable rise in productivity (cite the author, year and link).'],
      ['Impact', 'Higher productivity benefits employers and improves workers’ wellbeing, so remote work should be the default.'],
      ['Rebuttal (from the other side)', 'Remote work harms collaboration and the training of new staff.'],
      ['Rebuttal to that', 'Video calls and shared tools keep teams working well together; cite evidence.'],
    ]} />
  </> },

  { id: 'tips', title: 'Tips and common mistakes', short: 'Tips', body: <>
    <Sub title="Do">
      <List items={[
        <>Research properly and check your facts against more than one source.</>,
        <>Keep it short. Clear, focused statements persuade more than long ones.</>,
        <>Come back. Debates stay open for weeks or months, so answer the rebuttals to your points.</>,
        <>Read the strongest arguments on the other side, not just the weakest.</>,
      ]} />
    </Sub>
    <Sub title="Avoid">
      <List items={[
        <>Weak or one-sided sources.</>,
        <>Ignoring rebuttals: an unanswered rebuttal weakens your point.</>,
        <>Repeating a claim someone has already made.</>,
        <>Emotion in place of evidence.</>,
        <>Fallacies, in your own arguments or unchallenged in others’.</>,
      ]} />
    </Sub>
  </> },

  { id: 'admins', title: 'Running a debate (Society Admins)', short: 'Running', body: <>
    <Sub title="Starting a debate">
      <Steps items={[
        <>Go to <B>Dashboard → Debates → New debate</B>.</>,
        <>Choose the Society it belongs to.</>,
        <>Write the resolution as one clear, balanced statement, e.g. “This house believes that…”. It can’t be changed later.</>,
        <>Pick a topic, and add a description with background reading or context. You can add an image.</>,
        <>Create it. The debate appears in the Society’s Debate tab, ready for arguments.</>,
      ]} />
      <P>Consider adding a <B>framework</B> straight away, so everyone knows how the debate will be judged.</P>
    </Sub>
    <Sub title="Getting it going">
      <List items={[
        <Item name="AI argument generator">(Dashboard → Debates): drafts a set of claims, evidence and warrants on both sides. Review and edit them, then add the ones you want. Use it sparingly: the aim is to get members thinking, not to fill the debate for them. It’s on the Team and Network plans.</Item>,
        <Item name="Invite:">share the debate with people from the chamber.</Item>,
        <Item name="Visibility:">choose who can see the debate, such as anyone, or only signed-in users.</Item>,
      ]} />
    </Sub>
    <Sub title="Keeping it healthy">
      <List items={[
        <Item name="Flags and alerts:">review flagged statements and automatic scan results in Dashboard → Alerts & Flags.</Item>,
        <Item name="Debate quality:">Dashboard → Debates → Debate quality lists problems such as claims with no evidence or duplicate statements.</Item>,
        <Item name="Analysis:">the chamber’s analysis view charts statements and chat over time.</Item>,
        <Item name="Retracted statements:">you can permanently delete them once they’re no longer needed.</Item>,
      ]} />
    </Sub>
    <Sub title="Closing a debate">
      <P>
        In <B>Dashboard → Debates → Manage</B>, close the debate and record a decision (for, against or a draw) with your
        rationale. The final vote totals are published alongside your decision. A closed debate stays readable, but no one can
        add statements or vote unless you reopen it.
      </P>
    </Sub>
    <Note>Running a Society? The {a('/guides/admin', 'Admin guide')} covers everything else a Society Admin does.</Note>
  </> },
];

export default function DebateGuide() {
  return (
    <GuideShell kicker="Debate" title="Debate guide"
      lead={<>How structured debate works on new.vote: the parts of an argument, reading a debate, voting, adding your own arguments, and spotting weak reasoning.</>}
      sections={SECTIONS}
      others={[{ href: '/guides/member', label: 'Member guide' }, { href: '/guides/admin', label: 'Admin guide' }, { href: '/guides/guest', label: 'Guest guide' }]} />
  );
}
