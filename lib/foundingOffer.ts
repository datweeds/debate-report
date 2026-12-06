// The Founding members offer: everyone who creates an account by the end of 31 January 2027
// (UK time) gets the Network plan free for as long as their account is open, with AI on a
// fair-use basis (Terms, section 9). Shared by server and browser.

export const FOUNDING_OFFER_ENDS = new Date('2027-02-01T00:00:00Z');   // midnight at the end of 31 January, UK time (GMT)
export const FOUNDING_OFFER_DEADLINE = '31 January 2027';
export const FOUNDING_REASON = 'Founding members offer: Network free for life (joined by 31 January 2027)';

export const foundingOfferOpen = (now: Date = new Date()) => now < FOUNDING_OFFER_ENDS;
