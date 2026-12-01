// The company behind new.vote, as shown on the legal and contact pages.
// A self-hosted install replaces these with its own operator's details.
export const COMPANY = {
  name: 'Debate Report Limited',
  number: 'SC858643',
  registeredIn: 'Scotland',
  contactEmail: 'contact@new.vote',
  // As at Companies House; shown once filled in
  registeredOffice: 'Summit House, 4–5 Mitchell Street, Edinburgh, EH6 7BD' as string | null,
  icoNumber: 'ZC128698' as string | null,
};

// The contact address in parts, for <Email {...CONTACT_EMAIL} /> (components/Email.tsx),
// so pages don't carry it whole for address harvesters
const [contactUser, contactDomain] = COMPANY.contactEmail.split('@');
export const CONTACT_EMAIL = { user: contactUser, domain: contactDomain };
