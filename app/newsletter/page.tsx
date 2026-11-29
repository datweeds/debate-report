import { permanentRedirect } from 'next/navigation';

// Issues are listed on the Newsletter page
export default function NewsletterIndex() { permanentRedirect('/blog'); }
