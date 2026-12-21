import Link from 'next/link';
import type { Metadata } from 'next';
import GuideShell, { Item, List, Note, P, Steps, type GuideSection } from '@/components/guides/GuideShell';

export const metadata: Metadata = {
  title: 'Library guide',
  description: 'How a Society runs a lending library on new.vote: switching it on, cataloguing books by ISBN or by hand, lending and taking back, reservations, reminders, the library link, import from LibraryThing and analytics.',
};

const a = (href: string, text: string) => <Link href={href} className="text-blue-400 underline underline-offset-2 hover:text-blue-300">{text}</Link>;

const SECTIONS: GuideSection[] = [
  { id: 'what', title: 'What the Library is', short: 'What', body: <>
    <P>
      The Library is an {a('/extensions', 'extension')}: an optional part of a Society that a Society Admin switches on. It gives the Society a
      catalogue of its books (and magazines, pamphlets or ebooks), lets librarians lend them to members and take them back, and lets members
      search the catalogue, reserve books and see what they have out.
    </P>
  </> },

  { id: 'start', title: 'Switching it on', short: 'Start', body: <>
    <Steps items={[
      <span key="s1">A Society Admin opens <strong>Manage society → Extensions</strong> and switches on <strong>Library</strong>. A Library tab appears in the Society’s menu.</span>,
      <span key="s2">In the Library tab, open <strong>Manage</strong>: set the library’s rules (how long books are lent for, how many a member may have out, renewals, how long a reserved book is kept) and choose the librarians.</span>,
      <span key="s3">Add the books: one at a time, or all at once by importing a file (see below).</span>,
      <span key="s4">Make a library link to share, so people can browse the catalogue before they join.</span>,
    ]} />
  </> },

  { id: 'roles', title: 'Who does what', short: 'Roles', body: <>
    <List items={[
      <Item key="Society Admins:" name="Society Admins:">switch the Library on and off, set its rules and choose the librarians. They are always librarians too.</Item>,
      <Item key="Librarians:" name="Librarians:">members a Society Admin has chosen. They add and edit books, lend and take back copies, renew loans, see who has what, contact borrowers, import and export, and see the analytics.</Item>,
      <Item key="Members:" name="Members:">search the catalogue, reserve books, and see their own loans and reservations. They never see who else has borrowed a book.</Item>,
      <Item key="Anyone with the library link:" name="Anyone with the library link:">can search the catalogue and see what’s available, without an account. To borrow, they join the Society.</Item>,
    ]} />
  </> },

  { id: 'add', title: 'Adding books', short: 'Adding', body: <>
    <List items={[
      <Item key="By ISBN:" name="By ISBN:">choose <strong>+ Add a book</strong>, type the ISBN (from the back of the book or its copyright page) and choose Look up. The title, authors, publisher, year, pages, subjects, description and cover are filled in from Open Library, with Google Books as a back-up. Check them, add tags, say how many copies and who owns them, and save. A USB barcode scanner types the ISBN for you.</Item>,
      <Item key="By title or author:" name="By title or author:">for books without an ISBN, search Open Library by title and author and pick the right one. Change the year to your copy’s if it differs.</Item>,
      <Item key="By hand:" name="By hand:">for privately printed books, pamphlets and magazines. Add a cover by taking a photo of it with your phone, or choosing a picture.</Item>,
    ]} />
    <Note>Only the ISBN, or the title and author you type, is sent to Open Library or Google Books. Covers are copied to new.vote, so members’ browsers never contact those sites.</Note>
  </> },

  { id: 'copies', title: 'Copies, owners and in-house reading', short: 'Copies', body: <>
    <P>
      A book can have several copies. Each copy has its own owner (the Society, or a member or friend who has lent it to the library), a shelf or
      location, a note for librarians (such as “a few pages missing”), and whether it can be borrowed or is for <strong>in-house reading only</strong>.
      Mark a copy Missing or Withdrawn rather than deleting it, so its history stays in the figures.
    </P>
  </> },

  { id: 'lending', title: 'Lending and taking back', short: 'Lending', body: <>
    <Steps items={[
      <span key="s5">Open the book and choose <strong>Lend</strong> beside a copy. Find the member, check the due date (set by the library’s rules), and confirm. Only members can borrow: anyone else joins the Society first.</span>,
      <span key="s6">When it comes back, choose <strong>Take back</strong>, on the book or in the <strong>Loans</strong> tab. If someone has reserved it, it’s set aside for them and they’re told.</span>,
      <span key="s7">To give someone longer, choose <strong>Renew</strong>. new.vote asks before going past the renewal limit, or renewing a book others are waiting for.</span>,
    ]} />
    <P>
      The <strong>Loans</strong> tab lists every book out, who has it and when it’s due, with overdue books first. It also shows whether each borrower can be
      reached by email or notification. Choose <strong>Message</strong> to write to them: it’s sent by email if they have a confirmed address, and as a notification
      on their devices. Your own email address isn’t shared. If they can be reached neither way, contact them in person.
    </P>
  </> },

  { id: 'reminders', title: 'Reservations and reminders', short: 'Reminders', body: <>
    <List items={[
      <span key="s8">Members reserve a book from its page. If a copy is on the shelf it’s set aside for them; if not, they join the queue and are told when one comes back.</span>,
      <span key="s9">A reserved book is kept for the number of days in the rules, then offered to the next person.</span>,
      <span key="s10">Borrowers are reminded two days before a book is due, on the day, and then 1, 7 and 28 days late: by notification, and by email if they allow reminder emails. A Society Admin can switch reminders off in the rules.</span>,
    ]} />
  </> },

  { id: 'messages', title: 'Messages', short: 'Messages', body: <>
    <List items={[
      <span key="m1">Members can <strong>ask the librarian about a book</strong> from its page, add a note when they reserve one, or write from <strong>My books</strong>. Anyone with the library link can ask a question too, giving an email address for the reply.</span>,
      <span key="m2">Messages arrive in the Library’s <strong>Messages</strong> tab, which every librarian sees: search them, archive those that are dealt with, and mark one unread to come back to it. Librarians are notified of new ones.</span>,
      <span key="m3">A librarian’s reply is sent by email (if the member has a confirmed address, or to the address a visitor gave), and as a notification on their devices. Emails come from new.vote, in the librarian’s name; when the member replies to the email, it goes to the librarian’s own address.</span>,
      <span key="m4">Librarians can also start a message to one member, several, or everyone.</span>,
    ]} />
  </> },

  { id: 'link', title: 'The library link', short: 'Link', body: <>
    <P>
      In <strong>Manage</strong>, make a library link and share it on a poster, in a newsletter or on your website. Anyone with it can search the catalogue
      and see what’s available, without an account. They never see who has a book or anything else in the Society. To borrow, they open a book and
      join the Society from there. You choose how long the link works; making a new one stops the old one, and you can switch it off at any time.
    </P>
  </> },

  { id: 'import', title: 'Importing and exporting', short: 'Import', body: <>
    <Steps items={[
      <span key="s11">On LibraryThing, sign in as the library’s account and choose <strong>Import/Export → Export</strong>, as Excel, CSV or tab-separated, with all columns.</span>,
      <span key="s12">In the Library’s <strong>Manage</strong> tab, choose the file. new.vote shows what it will add before anything changes: how many books and copies, new tags, and rows it will skip (such as books already in the catalogue).</span>,
      <span key="s13">LibraryThing’s collections are read as the library’s rules: <em>For Borrowing</em> and <em>In-house Reading Only</em> set whether copies can be borrowed; <em>Owner – …</em> says who owns them (choose which owner is the Society; the others are shown as lenders); <em>First Edition</em> and <em>Privately Printed</em> are kept as details. Other collections become tags.</span>,
      <span key="s14">Choose Import. Descriptions and covers are then filled in from Open Library, one book at a time, for books with an ISBN.</span>,
    ]} />
    <Note>Loans and private comments in the file are never imported, because they name people. Books on loan in LibraryThing are listed, so you can lend them again here once the borrower has joined. Importing the same file again skips the books already added.</Note>
    <P><strong>Covers in bulk</strong>: to add many covers at once (scans, photos, or images saved from LibraryThing), name each image file with the book’s LibraryThing book ID (the export’s “Book ID” column, also in new.vote’s CSV export), its ISBN or its title, and choose them all together. new.vote shows which book each file matches, lets you correct any, and skips books that already have a cover unless you say otherwise.</P>
    <P><strong>Export as CSV</strong> gives the whole catalogue (without loans or borrowers) as a spreadsheet, which can be imported again.</P>
  </> },

  { id: 'analytics', title: 'Analytics', short: 'Analytics', body: <>
    <P>
      Librarians’ <strong>Analytics</strong> tab shows the number of books and copies; books on loan, overdue and due soon; returns on time and late;
      reservations; books never borrowed; and charts of loans by month, books borrowed most, and loans by tag.
    </P>
  </> },

  { id: 'privacy', title: 'Privacy', short: 'Privacy', body: <>
    <List items={[
      <span key="s15">What someone reads can be personal. Members see only their own loans. Librarians see who has a book while it’s out.</span>,
      <span key="s16">After a book is returned, who borrowed it is kept for 30 days (a Society Admin can change this), then forgotten. The dates are kept, so the figures stay complete.</span>,
      <span key="s17">In a private Society the catalogue is encrypted at rest, like everything else.</span>,
      <span key="s18">Messages to borrowers aren’t kept: only when one was sent, and how.</span>,
    ]} />
    <P>See the {a('/extensions/library', 'Library extension page')} for what it stores, or the {a('/guides/admin', 'Admin guide')} for running a Society.</P>
  </> },
];

export default function LibraryGuide() {
  return (
    <GuideShell kicker="Library" title="Library guide"
      lead={<>How a Society runs a lending library on new.vote: from switching it on to lending, reminders and the yearly figures.</>}
      sections={SECTIONS}
      others={[{ href: '/guides/admin', label: 'Admin guide' }, { href: '/guides/member', label: 'Member guide' }]} />
  );
}
