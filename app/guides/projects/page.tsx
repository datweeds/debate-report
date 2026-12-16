import Link from 'next/link';
import type { Metadata } from 'next';
import GuideShell, { Item, List, Note, P, Steps, Sub, type GuideSection } from '@/components/guides/GuideShell';

export const metadata: Metadata = {
  title: 'Project Manager’s guide',
  description: 'How to plan and run a project on new.vote: the AI Project Planner, tasks and sub-tasks, the team and its workload, dependencies, milestones, the Gantt chart and status reports.',
};

const a = (href: string, text: string) => <Link href={href} className="text-blue-400 underline underline-offset-2 hover:text-blue-300">{text}</Link>;
const b = (t: string) => <strong className="text-slate-100">{t}</strong>;

const SECTIONS: GuideSection[] = [
  { id: 'why', title: 'What Projects are for', short: 'Why', body: <>
    <P>
      A Society talks things through in Discussions, settles them in Debates and Polls, and then has to get them done. Projects turn a
      decision into a plan: who does what, by when, and what has to happen first. Because the plan lives next to the conversation,
      everyone can see how the work is going without another app or spreadsheet.
    </P>
  </> },

  { id: 'roles', title: 'Who does what', short: 'Roles', body: <>
    <List items={[
      <Item name="Society Admins:">start projects, choose (or change) each project’s Project Manager, and can do everything a Project Manager can.</Item>,
      <Item name="The Project Manager:">any member of the Society. Runs the project: its tasks, team, dates and who works on what.</Item>,
      <Item name="Members on a task:">update its status, add comments, and file status reports on the tasks they’re working on.</Item>,
      <Item name="Every member:">can follow the project and add to its RAID log (risks, issues, dependencies and assumptions).</Item>,
    ]} />
  </> },

  { id: 'start', title: 'Starting a project', short: 'Start', body: <>
    <P>Go to {b('Society Admin → Projects')} in the menu ({a('/dashboard/projects', 'Projects')}) and choose {b('New project')}. You can start with a blank project, or let the AI Project Planner draft one.</P>
    <Sub title="With the AI Project Planner">
      <Steps items={[
        <>Choose the Society, give the project a name and a {b('description')}: what it’s for, when it must happen, and any limits. The more you say, the better the plan.</>,
        <>Set the {b('start date')}: when everyone can begin.</>,
        <>List the {b('team')}: each member, the role they’ll play (such as “Catering lead”) and the hours a week they can give, with any time away. Add {b('roles to fill')} for jobs nobody has yet; their tasks are created with nobody on them.</>,
        <>Choose {b('Draft the plan')}. The AI suggests 5 to 20 top-level tasks, grouped into areas, with an effort estimate and the best person for each, and which tasks have to come first.</>,
        <>new.vote then works out the {b('dates')}: each task gets its effort from the people on it, a working day at a time (Monday to Friday), around their hours and time away, after the tasks it waits for. Nobody is booked for more than they said they can give.</>,
        <>Edit anything in the preview: names, hours, who does what, links between tasks. Dates change as you go. Nothing is saved until you choose {b('Create project')}.</>,
      ]} />
      <Note>The AI sees the project’s name and description and each person’s role and hours, never anyone’s name. In a private Society, only describe what you’re happy to send to the AI provider. The AI Project Planner is on the Team and Network plans.</Note>
    </Sub>
  </> },

  { id: 'tasks', title: 'Areas, tasks and sub-tasks', short: 'Tasks', body: <>
    <List items={[
      <Item name="Areas (task groups):">workstreams such as Marketing, Catering or Facilities. Rename, reorder or add them from the Project tasks tab.</Item>,
      <Item name="Tasks:">a piece of work with start, end and due dates, an effort estimate in hours, a status, the people on it, comments and an optional linked document.</Item>,
      <Item name="Sub-tasks:">any task can be broken into sub-tasks, and those into more, as many levels as you need.</Item>,
    ]} />
    <Sub title="Parent tasks follow their sub-tasks">
      <P>Once a task has sub-tasks, new.vote works out its details from them, so the plan never disagrees with itself:</P>
      <List items={[
        <>its {b('dates')} run from its first sub-task’s start to its last sub-task’s end;</>,
        <>its {b('effort')} is its sub-tasks’ effort added up;</>,
        <>its {b('status')} is Complete when they all are, New or Paused when they all are, and In progress otherwise. Cancelled sub-tasks don’t count, and if they’re all cancelled, so is the parent.</>,
      ]} />
      <P>To change a parent task’s dates, change its sub-tasks.</P>
    </Sub>
  </> },

  { id: 'breakdown', title: 'Breaking a task down', short: 'Break down', body: <>
    <P>Big tasks are easier to run in smaller pieces. On any task (not a milestone) the Project Manager has two buttons:</P>
    <List items={[
      <Item name="+ Sub-task:">add a sub-task yourself.</Item>,
      <Item name="✨ Break down:">the AI Project Planner suggests 5 to 20 sub-tasks that together make up the task, with effort and the best person for each. If the task is too small to need 5, it says so rather than padding it out.</Item>,
    ]} />
    <P>As with a new plan, you see a preview with dates worked out from the team’s hours, and you can edit it before anything is added. If the sub-tasks need longer than the task was given, the preview says so: the task’s dates will follow its sub-tasks, and it lists the tasks that wait for it, which don’t move by themselves.</P>
    <Note>Breaking down uses the project’s saved team, so set it up first on the {b('Team & workload')} tab. Sealed projects can’t use the AI, because new.vote can’t read them; add sub-tasks by hand.</Note>
  </> },

  { id: 'dates', title: 'Dates, dependencies and milestones', short: 'Dates', body: <>
    <P>In a task’s form, under {b('Depends on')}, choose the task it waits for and how:</P>
    <List items={[
      <Item name="Starts after it finishes:">the usual case. Posters are designed before they’re put up.</Item>,
      <Item name="Starts once it starts:">the two run side by side. Setting up the bar starts once setting up the hall does.</Item>,
      <Item name="Ends after it finishes:">this one can’t be done until the other is. Tidying up can’t finish before the last guests have left.</Item>,
    ]} />
    <P>
      Each link can have {b('days')}, counted in working days (Monday to Friday). {b('2')} means wait two working days after (paint
      drying, a supplier’s lead time); {b('−1')} means it may begin a working day before (a little overlap). Leave it at 0 for
      straight after: a task may start on the day the other finishes.
    </P>
    <Sub title="When dates slip">
      <List items={[
        <Item name="Moving the tasks that wait:">change a task’s dates and, if that makes tasks that wait for it start too soon, new.vote shows you which tasks would move and by how much before you save. Choose {b('Save and move them')} to move them all later, and the tasks that wait for those, or {b('Save this task only')}.</Item>,
        <Item name="How they move:">only later, never earlier, by whole working days so each keeps its length. A parent task moves with all its sub-tasks. Complete tasks never move; the preview names any that will still clash.</Item>,
        <Item name="Breaking a task down:">if the sub-tasks need longer than the task had, the preview offers to move the tasks that wait for it too.</Item>,
        <Item name="Clash warnings:">a task dated sooner than its links allow is marked ⚠ in the list and in red on the Gantt chart. The task form has a button to move it to the soonest date that works, and the Project tasks tab has {b('Fix')}, to clear every clash in one go, with a preview first.</Item>,
      ]} />
    </Sub>
    <List items={[
      <Item name="Milestones:">a point in time, such as “Hall booked” or “Event day”, with one date and no work of its own. Tick Milestone when you add or edit a task; it shows as a purple ◆.</Item>,
    ]} />
  </> },

  { id: 'team', title: 'The team and its workload', short: 'Team', body: <>
    <P>The {b('Team & workload')} tab keeps the project’s team: each member’s role, the hours a week they can give and any time away, plus roles still to fill. A project made with the AI Project Planner keeps the team you entered; for any other project, set it up here.</P>
    <P>Below it, {b('Workload, week by week')} shows the hours booked for each person over the coming weeks. Each open task’s effort is spread over its dates and shared between the people on it, including their tasks in the Society’s other projects (marked *). A red week means more than the person said they can give: move a task, share it, or find more help.</P>
    <Note>Only tasks with an effort estimate and dates are counted; the table says how many of someone’s tasks have no estimate yet.</Note>
  </> },

  { id: 'running', title: 'Keeping it moving', short: 'Running', body: <>
    <List items={[
      <Item name="Status:">New, In progress, Paused, Complete or Cancelled. A cancelled task is never overdue and drops out of the progress count. The people on a task can change it, and the project’s progress bar follows.</Item>,
      <Item name="Status reports:">people on a task report progress, what’s next and what’s blocking. The Status report tab gathers the latest from every task, with what’s overdue, and prints neatly for a committee meeting.</Item>,
      <Item name="RAID log:">keep track of risks, issues, dependencies on others and assumptions, with impact, likelihood and status.</Item>,
      <Item name="The Gantt chart:">every task as a bar on a timeline, grouped by area, with dependency arrows, milestones, due dates and a line for today. Tap a bar to open the task. The Project Manager can drag a bar to move a task, or its right edge to change when it ends; if tasks that wait for it would start too soon, you’re asked whether to move them too.</Item>,
      <Item name="Reminders:">people on a task are reminded two days before it’s due, the day after it’s overdue, and again a week later, by notification and, if they’ve a verified email address, by email. The Project Manager gets a summary of what’s newly overdue. Each person can switch these off in Profile → Notifications. Emails about private Societies don’t include task names.</Item>,
      <Item name="Baseline:">once the plan is agreed, choose {b('Save baseline')} on the Status report tab. Each task’s dates are kept, so the report shows how many days each task, and the project, has slipped, and the Gantt chart shows the baseline as a thin grey bar under each task. Update it if the plan is formally changed.</Item>,
      <Item name="Joined up:">task deadlines appear on the Society calendar and in each person’s My Stuff, and people are told when they’re given a task.</Item>,
      <Item name="Linked documents:">attach a note, file or link from the Society’s Documents to a task, such as the quiz questions to “Write the rounds”.</Item>,
    ]} />
  </> },

  { id: 'again', title: 'Sharing, exporting and doing it again', short: 'Export', body: <>
    <List items={[
      <Item name="Export:">{b('Export')} at the top of a project gives a spreadsheet (CSV) of every task, for Excel, Numbers or Google Sheets, or a calendar file (.ics) of the tasks’ dates and milestones to import into Outlook, Google or Apple Calendar. The calendar file is a copy: export it again after changes.</Item>,
      <Item name="Copy:">a Society Admin can copy a project to run the same kind of thing again, like next year’s quiz night: the areas, tasks, sub-tasks, effort, milestones and dependencies come across, all marked New. Choose a start date and every date moves to match, keeping working days. Copy it within the Society (optionally keeping who does what) or into another Society you run.</Item>,
    ]} />
  </> },

  { id: 'tips', title: 'Tips for a good plan', short: 'Tips', body: <>
    <List items={[
      <>Keep the top level short: 5 to 20 tasks a Project Manager can keep in their head. Break the big ones down as you reach them, not all at once.</>,
      <>Be realistic about hours. Volunteers’ time is the scarcest thing; the workload view shows when you’re asking too much.</>,
      <>Add a milestone for the moments that matter, such as the day itself, so everyone can see what they’re working towards.</>,
      <>Link tasks rather than just dating them: when something slips, linked tasks can be moved for you; dated ones have to be moved by hand.</>,
      <>Link the decision to the plan: paste the address of the Discussion, Debate or Poll where it was agreed into the project’s description.</>,
      <>Ask for a status report before each committee meeting, then print the Status report tab.</>,
    ]} />
    <P>See all the project features on the {a('/features#projects', 'features page')}, or read the {a('/guides/admin', 'Admin guide')} for running a Society.</P>
  </> },
];

export default function ProjectGuide() {
  return (
    <GuideShell kicker="Projects" title="Project Manager’s guide"
      lead={<>How to plan and run a project on new.vote: from a first draft by the AI Project Planner to the day it’s done.</>}
      sections={SECTIONS}
      others={[{ href: '/guides/admin', label: 'Admin guide' }, { href: '/guides/member', label: 'Member guide' }]} />
  );
}
