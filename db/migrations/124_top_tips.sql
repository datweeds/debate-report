-- Top tips: short popups on Home about Society tools, menu options and features,
-- maintained by the Sys Admin. Each member can switch them off; once they've seen
-- every tip, they stop until switched back on (from the footer).
CREATE TABLE IF NOT EXISTS tips (
    id           SERIAL      PRIMARY KEY,
    kind         TEXT        NOT NULL CHECK (kind IN ('item', 'menu', 'feature')),
    target       TEXT        NOT NULL,
    audience     TEXT        NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'admin')),
    title        TEXT        NOT NULL,
    body         TEXT        NOT NULL,
    guide_href   TEXT,
    guide_label  TEXT,
    sort_order   INT         NOT NULL DEFAULT 0,
    active       BOOLEAN     NOT NULL DEFAULT true,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_tip_state (
    user_id     UUID        PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    tips_off    BOOLEAN     NOT NULL DEFAULT false,
    seen        INT[]       NOT NULL DEFAULT '{}',
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The first tips (only into an empty table)
INSERT INTO tips (kind, target, audience, title, body, guide_href, guide_label, sort_order)
SELECT * FROM (VALUES
  ($tip$menu$tip$, $tip$home$tip$, $tip$all$tip$, $tip$Welcome to Top tips$tip$,
   $tip$Each time you open Home, a tip shows you something new.vote can do for your Society, with an example of when it helps and a link to the guide for more. Choose Next tip to see another, or close this and pick up where you left off next time.

Tick No more tips to stop them. You can switch them back on at any time from Top tips at the bottom of every page.$tip$,
   $tip$/guides/member#welcome$tip$, $tip$Member guide$tip$, 10),
  ($tip$item$tip$, $tip$discussions$tip$, $tip$all$tip$, $tip$Discussions: keep the conversation in one place$tip$,
   $tip$Your book club needs to choose next month’s title. Instead of a group chat where suggestions get buried, someone starts a discussion, members reply with their picks, and reactions show which ideas have support. Newcomers can read back and catch up.

To start one, open the Discussions tab and choose + Start a discussion. Give it a title and say what you want to talk about. Use the 📎 button by the text box to link a document, note, event or another discussion: readers see it as a chip that opens a preview.$tip$,
   $tip$/guides/member#talk$tip$, $tip$Member guide: Discussions and calls$tip$, 20),
  ($tip$item$tip$, $tip$events$tip$, $tip$all$tip$, $tip$Events: one calendar for the whole Society$tip$,
   $tip$Your running club meets every Saturday and has a 10K race in the spring. Put them in Events and every member sees what’s coming up, says whether they’re going, and can add any event to their own calendar.

Society Admins add events from the Events tab with + Add event, including repeating series such as a weekly meeting. Use 📎 in the description to link the agenda in Documents or the discussion where the event was planned. Project task deadlines appear on the calendar too.$tip$,
   $tip$/guides/member#together$tip$, $tip$Member guide: Working together$tip$, 30),
  ($tip$item$tip$, $tip$documents$tip$, $tip$all$tip$, $tip$Documents: the shared filing cabinet$tip$,
   $tip$The committee is updating its constitution. The secretary uploads the draft to Documents so everyone works from the same copy, not three different email attachments, and earlier versions are kept in the archive.

Open the Documents tab, choose Upload for a file (up to 10 MB for members) or write a note, and use Create folder to keep things tidy. To point to a document from a discussion, event, task or note, use the 📎 button there and pick it; a project task can also have a linked document.$tip$,
   $tip$/guides/member#together$tip$, $tip$Member guide: Working together$tip$, 40),
  ($tip$item$tip$, $tip$polls$tip$, $tip$all$tip$, $tip$Polls: decide fairly, even in secret$tip$,
   $tip$Your residents’ association must choose between two plans for the community garden. A secret poll lets every member vote without anyone, Society Admins included, seeing who chose what, and every voter gets a receipt to check their ballot was counted.

Society Admins create a poll from the Polls tab with New poll. Add questions of eight kinds, choose a secret or named ballot and who sees the results, then open voting. It starts as a draft, so you can check it first. Link to the poll from a discussion or event by pasting its address.$tip$,
   $tip$/guides/member#polls$tip$, $tip$Member guide: Voting in polls$tip$, 50),
  ($tip$item$tip$, $tip$debates$tip$, $tip$all$tip$, $tip$Debate: argue it out on the evidence$tip$,
   $tip$Should the club move its meetings online? Rather than a heated thread, hold a debate on the motion. Each argument for or against becomes its own statement, linked to the point it answers, so everyone can see which claims have evidence and which have gone unanswered.

Society Admins start a debate from the Debate tab or Society Admin → Debates, with a clear motion and a short description. Members then add statements: choose the point you’re answering, pick the kind (claim, evidence, rebuttal…) and cite your sources. A principle can be put to a debate straight from the Principles tab.$tip$,
   $tip$/guides/debate#start$tip$, $tip$Debate guide$tip$, 60),
  ($tip$item$tip$, $tip$projects$tip$, $tip$all$tip$, $tip$Projects: turn a decision into a plan$tip$,
   $tip$Your Society has voted to hold a summer fair. A project breaks the work into tasks: who does what, by when, and what has to happen first. The Project Manager sees everyone’s workload, and each person finds their tasks in My Stuff.

Society Admins create a project from the Projects tab or Society Admin → Projects and appoint any member as Project Manager, who adds tasks with + Add project task. Give a task a linked document (the plan, a booking form), set which tasks it depends on, and its deadline appears on the Society calendar.$tip$,
   $tip$/guides/projects#why$tip$, $tip$Project Manager’s guide$tip$, 70),
  ($tip$item$tip$, $tip$news$tip$, $tip$all$tip$, $tip$News: your Society’s own magazine$tip$,
   $tip$A local history group wants to keep up with heritage stories in their area without everyone hunting for them. News collects matching stories into a regular edition for every member to read.

Society Admins set it up in the News tab’s News settings: switch it on, choose how often editions appear, and add sections with search phrases and places. Preview the results before saving. A story worth talking about can start a discussion or a debate.$tip$,
   $tip$/guides/admin#running$tip$, $tip$Admin guide: Running each tool$tip$, 80),
  ($tip$item$tip$, $tip$meet$tip$, $tip$all$tip$, $tip$Meet: talk face to face$tip$,
   $tip$The trustees need a quick call before Thursday’s meeting. Everyone joins a room from the Meet tab with their microphone and camera, with no other app or account needed. Calls are never recorded.

Society Admins create rooms with + New room, and can make a room end-to-end encrypted for sensitive conversations: members then enter a passphrase the Society shares. Put the room’s address in an event’s description so people can join from the calendar.$tip$,
   $tip$/guides/member#talk$tip$, $tip$Member guide: Discussions and calls$tip$, 90),
  ($tip$item$tip$, $tip$tasks$tip$, $tip$all$tip$, $tip$Tasks: your own to-do list, next to the work$tip$,
   $tip$You’ve promised to book the hall and chase two speakers. Add each as a task in the Society’s Tasks tab, with a due date, and pin the urgent ones to the top. Your tasks are private unless you share them with everyone or with chosen members.

Choose + New task, give it a title and a due date, and add it to your own categories. Use 📎 in its notes to link the document, event or discussion it’s about. Mark it Complete when it’s done, or Cancelled if it’s no longer needed.$tip$,
   $tip$/guides/member#together$tip$, $tip$Member guide: Working together$tip$, 100),
  ($tip$item$tip$, $tip$principles$tip$, $tip$all$tip$, $tip$Principles: the rules you run by$tip$,
   $tip$A new member wonders how decisions are made and what behaviour is expected. Your Society’s Principles set it out, with the reason behind each one, in versions so everyone can see what changed and when.

Society Admins add principles with + Add principle, or start from a library, then publish a new version with notes on what changed. Any member can choose Request a review on a principle, start a discussion about it, or put it to a debate.$tip$,
   $tip$/guides/member#together$tip$, $tip$Member guide: Working together$tip$, 110),
  ($tip$feature$tip$, $tip$references$tip$, $tip$all$tip$, $tip$Link one item to another$tip$,
   $tip$You’re planning the AGM in a discussion and want everyone to read the draft agenda. Rather than pasting a long address, add a reference: it shows as a named chip that opens a preview of the document, without leaving the page.

Choose 📎 by the text box in a discussion, an event, a task or a note, then pick the note, document, event or discussion to link. You can also paste any new.vote address of one of these; it becomes a chip too. People only see what they’re allowed to open.$tip$,
   $tip$/guides/member#linking$tip$, $tip$Member guide: Links, sharing and sealing$tip$, 120),
  ($tip$feature$tip$, $tip$sharing$tip$, $tip$admin$tip$, $tip$Share a document with people who aren’t members$tip$,
   $tip$The treasurer needs to send the annual accounts to the bank, which has no new.vote account. A share link lets anyone with it download that one file, without seeing anything else in the Society.

In Documents, choose the share icon on the file, pick how long the link lasts (or Never), and save. Copy the link straight away: it is shown only once. A ringed share icon marks documents that have live links, and you can revoke a link at any time.$tip$,
   $tip$/guides/admin#running$tip$, $tip$Admin guide: Running each tool$tip$, 130),
  ($tip$feature$tip$, $tip$sealing$tip$, $tip$all$tip$, $tip$Sealed items: for your eyes only$tip$,
   $tip$The welfare team needs to discuss a member’s personal situation. A sealed discussion is end-to-end encrypted in members’ browsers, so only members with the key can read it: not new.vote, not a server administrator.

Once a Society Admin has allowed sealing (Manage Societies → Privacy), tick 🔐 Seal this… when you create a discussion, folder, poll or project. Each member sets up secure access first: a recovery phrase shown once, kept safe. Sealed items have no AI features, no automatic abuse scanning and no emergency access.$tip$,
   $tip$/guides/member#linking$tip$, $tip$Member guide: Links, sharing and sealing$tip$, 140),
  ($tip$feature$tip$, $tip$privacy$tip$, $tip$all$tip$, $tip$Private Societies are encrypted$tip$,
   $tip$A support group wants to talk openly without its conversations being readable by anyone outside. In a private (Apply or Invite) Society, debates, polls, discussions, documents, events, projects and principles are stored encrypted with the Society’s own key.

Society Admins choose who can see the Society in Manage Societies; switching between public and private re-encrypts everything automatically. The new.vote team has no routine access, and any emergency access is logged and shown to the Society’s admins.$tip$,
   $tip$/guides/member#privacy$tip$, $tip$Member guide: Your privacy$tip$, 150),
  ($tip$feature$tip$, $tip$check-out$tip$, $tip$all$tip$, $tip$Check out a document so edits don’t collide$tip$,
   $tip$Two committee members both want to edit the newsletter. Whoever checks it out first has it registered as theirs, so the other can’t overwrite their changes until it’s checked back in.

In Documents, choose Check out on the file or note, edit your copy, then Check in the new version. The old one goes to the archive, named with the date and time; Versions lists every earlier version to view, download or restore.$tip$,
   $tip$/guides/member#together$tip$, $tip$Member guide: Working together$tip$, 160),
  ($tip$feature$tip$, $tip$calendar-feed$tip$, $tip$all$tip$, $tip$See your Society’s events in your own calendar$tip$,
   $tip$You live by your phone’s calendar and keep missing Society events. Subscribe once, and every event appears there, kept up to date when times or places change.

In the Events tab choose Subscribe, agree to keep the link private, then Make my link and copy it. Add it in Proton, Apple, Google or Outlook calendar as a subscription. Your Society Admins must allow calendar links first (Manage Societies → Privacy).$tip$,
   $tip$/guides/member#together$tip$, $tip$Member guide: Working together$tip$, 170),
  ($tip$feature$tip$, $tip$invites$tip$, $tip$admin$tip$, $tip$Invite people with a link$tip$,
   $tip$You’ve started a Society for your allotment holders and want the twenty plot-holders in quickly. One invite link, shared in your existing email list, lets each of them join after choosing a username.

In Manage Societies, make an invite link, with a label and an expiry if you like, share it, and revoke it when you’re done. For an Apply Society, approve or decline each request to join under Society Admin → Users.$tip$,
   $tip$/guides/admin#members$tip$, $tip$Admin guide: Members and Society Admins$tip$, 180),
  ($tip$feature$tip$, $tip$pins$tip$, $tip$all$tip$, $tip$Pin what matters, sort the rest$tip$,
   $tip$You have thirty tasks across two Societies and three of them are urgent this week. Pin those three and they stay at the top of your Tasks list; group the rest with your own categories, such as Fundraising or Admin.

Choose the pin on any task or project task to pin it; it’s personal, so only you see your pins. Manage your categories from the Tasks tab. In My Stuff, the 📌 Pinned filter shows just your pinned tasks.$tip$,
   $tip$/guides/member#together$tip$, $tip$Member guide: Working together$tip$, 190),
  ($tip$feature$tip$, $tip$convert$tip$, $tip$all$tip$, $tip$Turn a task into a Project Task$tip$,
   $tip$Your note-to-self to “sort out the raffle” has grown into real work that others need to see. Convert it into a task in the fair’s project, so it gets dates, people and a place in the plan.

Open the task and choose Convert to project task…, then pick the project (one you manage, or any, if you’re a Society Admin).$tip$,
   $tip$/guides/projects#tasks$tip$, $tip$Project Manager’s guide: Tasks$tip$, 200),
  ($tip$feature$tip$, $tip$reporting$tip$, $tip$all$tip$, $tip$Report something that crosses a line$tip$,
   $tip$A post in a discussion is abusive towards another member. Reporting it tells the Society Admins straight away, and your report is kept private.

Choose Report on the post or statement and give a reason. New contributions are also checked automatically for abuse. Society Admins review reports in Alerts & Flags; if they hide something, the author is told why and can appeal.$tip$,
   $tip$/guides/member#talk$tip$, $tip$Member guide: Discussions and calls$tip$, 210),
  ($tip$feature$tip$, $tip$ai-planner$tip$, $tip$admin$tip$, $tip$Let the AI draft a project plan$tip$,
   $tip$You know what the summer fair needs but not how to schedule it. Describe it, list the team and the hours each can give, and the AI Project Planner drafts 5 to 20 tasks with effort, owners and dependencies; new.vote then works out the dates.

In Society Admin → Projects choose New project, then the AI Project Planner. Edit anything in the preview before choosing Create project. The AI never sees anyone’s name. It’s on the Team and Network plans, and can’t be used for sealed projects.$tip$,
   $tip$/guides/projects#start$tip$, $tip$Project Manager’s guide: Starting a project$tip$, 220),
  ($tip$feature$tip$, $tip$live-polls$tip$, $tip$all$tip$, $tip$Run a poll live in a meeting$tip$,
   $tip$At the AGM you want a show of hands that is properly counted, including people at home. Open the poll’s questions one at a time and put the results on the big screen as votes arrive.

Society Admins choose Present live ↗ on the poll. Every voter gets a receipt; pasting it into the poll’s audit log shows their ballot was counted, and Verify recounts every ballot.$tip$,
   $tip$/guides/member#polls$tip$, $tip$Member guide: Voting in polls$tip$, 230),
  ($tip$feature$tip$, $tip$move-copy$tip$, $tip$admin$tip$, $tip$Move or copy between your Societies$tip$,
   $tip$You run a federation and its local branches, and a branch’s policy paper should be shared with the federation. Copy it across instead of downloading and uploading it again.

In Documents, choose move on a file or folder and pick the Society and folder, and whether to move or copy. Debates and projects can be moved or copied to another Society you run too.$tip$,
   $tip$/guides/admin#running$tip$, $tip$Admin guide: Running each tool$tip$, 240),
  ($tip$feature$tip$, $tip$notifications$tip$, $tip$all$tip$, $tip$Get told when something happens$tip$,
   $tip$You’re given a task, or a debate you follow gets a reply, while you’re away from your desk. Notifications tell you, so nothing waits days for you to look.

Choose what you’re told about in Profile & Billing. On iPhone and iPad, add new.vote to your Home Screen first (Share → Add to Home Screen) so notifications can reach you.$tip$,
   $tip$/guides/member#account$tip$, $tip$Member guide: Your account$tip$, 250),
  ($tip$menu$tip$, $tip$my-stuff$tip$, $tip$all$tip$, $tip$My Stuff: everything of yours in one list$tip$,
   $tip$You belong to three Societies and can’t remember where you left that task, or which poll you still need to vote in. My Stuff gathers your discussions, events, documents, polls, debate statements, tasks, projects and requests from every Society into one list.

Filter by type, Society, period, status, or just your 📌 pinned tasks, and choose any row to open it where it lives.$tip$,
   $tip$/guides/member#mystuff$tip$, $tip$Member guide: My Stuff$tip$, 260),
  ($tip$menu$tip$, $tip$find-society$tip$, $tip$all$tip$, $tip$Find a Society$tip$,
   $tip$You’ve moved to a new town and want a local walking group. Use Find a Society in the menu: pick a topic, narrow it to your area, or type a name. Browse all Societies shows the full list.

Public Societies let you join with one click; Apply Societies ask you to request to join; Invite Societies are joined through a link from a member.$tip$,
   $tip$/guides/member#joining$tip$, $tip$Member guide: Joining a Society$tip$, 270),
  ($tip$menu$tip$, $tip$start-society$tip$, $tip$all$tip$, $tip$Start a Society$tip$,
   $tip$Your choir organises everything by email and it’s getting messy. Give it a Society: one place for its discussions, rehearsal calendar, music files and decisions. No approval is needed, and the Pod plan is free for up to three Societies.

Choose Start a Society in the menu, then + New Society. Fill in its name and description, choose who can see it, switch on only the tools you need, and invite your members.$tip$,
   $tip$/guides/admin#start$tip$, $tip$Admin guide: Getting started$tip$, 280),
  ($tip$menu$tip$, $tip$alerts$tip$, $tip$admin$tip$, $tip$Alerts & Flags: keep your Society safe$tip$,
   $tip$A member has reported a post, or the automatic checks have flagged a statement. Alerts & Flags lists everything waiting for a decision in the Societies you run.

Pass an item if it’s fine, or mask it with a reason: it’s hidden, the author is told and can appeal. Reports involving under-18s go to the top. Review alerts and appeals promptly.$tip$,
   $tip$/guides/admin#moderation$tip$, $tip$Admin guide: Moderation and safety$tip$, 290),
  ($tip$menu$tip$, $tip$manage-societies$tip$, $tip$admin$tip$, $tip$Societies: your Society’s settings$tip$,
   $tip$Your Society has grown: it needs a second admin, and nobody uses Meet. Manage Societies is where you change who can see it, switch tools on and off (nothing is deleted), make invite links and appoint co-admins.

Open Society Admin → Societies and choose the Society. Share the load: a Society should never depend on one person.$tip$,
   $tip$/guides/admin#features$tip$, $tip$Admin guide: Choosing your tools$tip$, 300),
  ($tip$menu$tip$, $tip$billing$tip$, $tip$admin$tip$, $tip$Plans & billing$tip$,
   $tip$Your Society now wants longer calls and formal ballots. Plans & billing shows your current plan and lets you move up to Team or Network for more Societies, more room, longer calls and formal ballots.

Open Society Admin → Plans & billing. Pricing explains what each plan includes.$tip$,
   $tip$/guides/admin#start$tip$, $tip$Admin guide: Getting started$tip$, 310),
  ($tip$menu$tip$, $tip$analytics$tip$, $tip$admin$tip$, $tip$Analytics: see how your Society is doing$tip$,
   $tip$Before the AGM you want to report how active the Society has been this year. Analytics shows activity in the Societies you run, together or one at a time, so you can see which tools members use and which are quiet.

Open Society Admin → Analytics and choose a Society. Each Society’s About page also shows totals and recent activity over a period you choose.$tip$,
   $tip$/guides/admin#activity$tip$, $tip$Admin guide: Keeping an eye on activity$tip$, 320),
  ($tip$menu$tip$, $tip$manage-debates$tip$, $tip$admin$tip$, $tip$Debates: start and steer debates$tip$,
   $tip$Members keep arguing about raising subscriptions. Start a debate with a clear, arguable motion, choose who can see it and invite members. A Debate Quality report finds weak links, repetition and possible fallacies.

Open Society Admin → Debates to start one or manage the rest. When a debate has run its course, close it with a decision (for, against or a draw) and a written rationale.$tip$,
   $tip$/guides/debate#admins$tip$, $tip$Debate guide: Running a debate$tip$, 330),
  ($tip$menu$tip$, $tip$manage-projects$tip$, $tip$admin$tip$, $tip$Projects: start and oversee projects$tip$,
   $tip$The fair committee needs a plan, and you need to see which projects are slipping. Society Admin → Projects lists every project in your Societies, with open and overdue tasks.

Choose New project to start one, blank or drafted by the AI Project Planner, and appoint any member as its Project Manager.$tip$,
   $tip$/guides/projects#start$tip$, $tip$Project Manager’s guide: Starting a project$tip$, 340),
  ($tip$menu$tip$, $tip$users$tip$, $tip$admin$tip$, $tip$Users: let people in$tip$,
   $tip$Three people have asked to join your Apply Society. Society Admin → Users lists requests to join your Societies, so you can approve or decline each one.

Members aged under 18 are marked so you know who you’re admitting. To bring people in without a request, send an invite link from Manage Societies.$tip$,
   $tip$/guides/admin#members$tip$, $tip$Admin guide: Members and Society Admins$tip$, 350),
  ($tip$menu$tip$, $tip$profile$tip$, $tip$all$tip$, $tip$Profile & Billing: your account$tip$,
   $tip$You’ve got a new phone. In Profile & Billing, add a passkey for it, so you can sign in with your fingerprint or face, and check you still have your recovery words somewhere safe.

Here you also choose your notifications, set up secure access for sealed items, and manage your own plan.$tip$,
   $tip$/guides/member#account$tip$, $tip$Member guide: Your account$tip$, 360),
  ($tip$menu$tip$, $tip$my-data$tip$, $tip$all$tip$, $tip$Your data & account$tip$,
   $tip$You want a copy of everything you’ve contributed, or you’re leaving. Your data & account lets you download your personal data and, if you choose, delete your account.

If you run a Society, it’s listed there too, so you can hand it to another admin first.$tip$,
   $tip$/guides/member#privacy$tip$, $tip$Member guide: Your privacy$tip$, 370)
) AS v(kind, target, audience, title, body, guide_href, guide_label, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM tips);
