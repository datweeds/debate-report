'use client';

import { useEffect, useState, type ReactNode } from 'react';

// An email link put together in the browser once the page has loaded, so the address
// isn't in the page's source (its HTML or Next's page data) for address harvesters,
// which rarely run JavaScript. Until then, or without JavaScript, it reads
// "contact (at) new.vote"; a button-style link (with children) goes to the Contact page.
// Pass the address in parts: <Email user="contact" /> or <Email {...CONTACT_EMAIL} />.
export default function Email({ user, domain = 'new.vote', className, children }: {
  user: string; domain?: string; className?: string; children?: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) {
    return children
      ? <a href="/contact" className={className}>{children}</a>
      : <span className={className}>{user} (at) {domain}</span>;
  }
  const address = [user, domain].join('@');
  return <a href={`mailto:${address}`} className={className}>{children ?? address}</a>;
}
