// Every email LawDB sends: the one design (src/lib/email-look.js), the invitation to book a call, and who is emailed when a firm submits, is approved or becomes Featured.
//   node --no-warnings scripts/test-emails.mjs
import { readFileSync, existsSync } from 'node:fs';
import * as E from '../src/lib/email.js';
import { cardOf, firmCard, initialsOf } from '../src/lib/email-look.js';
import { PALETTE } from './palette.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');
const o = 'https://lawdb.ca', firmName = 'Maple & Co <Legal>', slug = 'maple', endsAt = '2027-01-05 15:00:00', price = '$199 / month', n = { views: 1, clicks: 2, enquiries: 3 };
const card = { name: firmName, place: 'Ottawa, Ontario', path: '/maple', logo: 'images/logos/maple.png', cover: 'images/covers/maple.jpg' };
const lead = { name: 'Taylor <b>Example</b>', email: 'taylor@example.com', phone: '613-555-0142', message: 'Line one\nLine <i>two</i>' };
const inquiry = { practiceAreaLabel: 'Family Law', city: 'Ottawa', province: 'ON', urgencyLabel: 'This week', price: 40, summary: 'A parent needs help.' };
const link = `${o}/admin/verify.html#token=abc`;

const FEATURED = {
  'Featured, switched on by hand': E.featuredOnEmail(o, { firmName, paid: false, card }), 'Featured, paid': E.featuredOnEmail(o, { firmName, card }),
  'free week from the admin': E.trialStartedEmail(o, { firmName, slug, endsAt, gift: true, card }), 'free week started by the owner': E.trialStartedEmail(o, { firmName, slug, endsAt, card }),
};
const FIRM = {
  ...FEATURED, listing: E.listingReceivedEmail(o, { name: 'Jordan Example', firmName, isNew: true, card }), claim: E.listingReceivedEmail(o, { name: 'Jordan Example', firmName, isNew: false }),
  approved: E.decisionEmail(o, { firmName, approved: true, offerCall: true, name: 'Jordan Example', isNew: true, card }), welcome: E.welcomeEmail(o, { name: 'Jordan' }), invite: E.inviteEmail(link, { firmName, days: 14 }),
  enquiry: E.leadEmail(o, firmName, lead), 'enquiry, Basic': E.leadTeaserEmail(o, firmName), digest: E.leadDigestEmail(o, { firmName, week: 2, fresh: 1, featured: false }),
  'week ending': E.trialEndingEmail(o, { firmName, slug, endsAt, daysLeft: 2, price, numbers: n }), 'week ended': E.trialEndedEmail(o, { firmName, slug, price, numbers: n }),
  weekly: E.weeklyReportEmail(o, { firmName, slug, price, featured: true, trialDaysLeft: null, top: null, n: { ...n, previousViews: 0, visitors: 1 } }), verified: E.verifiedEmail(o, { firmName, slug, card }),
  'Featured ended': E.featuredOffEmail(o, { firmName }), 'payment failed': E.paymentFailedEmail(o, { firmName }), marketplace: E.marketplaceAlertEmail(o, { firmName, slug, leads: [inquiry] }),
  report: E.marketplaceReportDecisionEmail(o, { firmName, slug, leadId: 4, approved: true, credits: 40 }), 'sign in': E.loginEmail(link), confirm: E.confirmEmail(link),
};
const PERSON = { 'to a client': E.marketplaceReceivedEmail(o, { name: 'Taylor', practiceAreaLabel: 'Family Law', intakeUrl: `${o}/your-request#a` }) };
const ADMIN = {
  approval: E.newClaimEmail(o, { email: 'j@example.com', contactName: 'Jordan', jobTitle: 'Partner', firmName, city: 'Ottawa', isNew: true }), 'pass on': E.passOnEmail(o, firmName, '613-555-0100', lead),
  reported: E.reportEmail(o, { slug, reason: 'Wrong', name: 'T', email: 't@example.com', message: 'x' }), comment: E.commentEmail(o, { slug, firmName, stars: 5, comment: 'Good' }), payment: E.paymentReviewEmail(o, { email: 'j@example.com', firmName }),
  verification: E.verificationRequestEmail(o, { firmName, slug, society: 'LSO', registrant: 'J', email: 'j@example.com' }), 'lawyer plan': E.lawyerPlanEmail(o, { result: 'on', lawyerName: 'J', firmName, firm: slug }), held: E.marketplaceHeldEmail(o, { id: 1, reason: 'x', practiceAreaLabel: 'Family Law', province: 'ON' }),
};
const ALL = { ...FIRM, ...PERSON, ...ADMIN }, each = (set, f) => Object.entries(set).filter(([, m]) => !f(m)).map(([k]) => k);
const none = (list, label) => ok(!list.length, label + (list.length ? `: ${list.join(', ')}` : ''));

// ---- one design
none(each(ALL, (m) => m.subject && m.text && m.html.startsWith('<!DOCTYPE html>') && m.html.includes('images/logo-icon.png') && (m.html.match(/<h1/g) || []).length === 1 && m.html.includes('max-width:560px')), 'every email has the logo, one headline, and a text version');
none(each(ALL, (m) => !/undefined|\bnull\b|\[object|NaN/.test(m.subject + m.text + m.html)), 'no email has a hole in it');
const known = new Set(Object.values(PALETTE).map((c) => c.toLowerCase()));
none(each(ALL, (m) => (m.html.match(/#[0-9a-f]{6}\b/gi) || []).every((c) => known.has(c.toLowerCase()))), 'only the site\'s own colours are used');
none(each(ALL, (m) => /^<!DOCTYPE html>.*<body style="margin:0;padding:0;background:#ffffff/s.test(m.html)), 'on a white page, never cream');
none(each(ALL, (m) => [...m.html.matchAll(/<img[^>]*src="([^"]*)"/g)].every(([, s]) => /^https:\/\//.test(s)) && !/<script|<svg|[^-]position:|margin:-|display:flex/.test(m.html)), 'pictures have full addresses, and nothing is used that Gmail or Outlook ignore');
none(each(ALL, (m) => m.html.length < 90000), 'none is long enough for Gmail to cut off');
none(each(ALL, (m) => !m.html.includes('<Legal>') && !m.html.includes('<b>Example') && !m.html.includes('<i>two')), 'what a person typed is never read as HTML');
ok(existsSync('images/email/acxel-turton.jpg') && existsSync('images/logo-icon.png'), 'the pictures are on the site');

// ---- the invitation to book a call (the owner, 28 December 2026: "attached to all of them", most of all once a firm is Featured)
const call = /\/book-a-call\?utm_source=email&(?:amp;)?utm_medium=lawdb|\/account\/#setup/;
none(each(FIRM, (m) => call.test(m.html)), 'every email to a firm invites them to book a call');
none(each(PERSON, (m) => !call.test(m.html + m.text)), 'an email to somebody looking for a lawyer does not');
none(each(ADMIN, (m) => !call.test(m.html + m.text)), 'nor do the admin\'s own');
none(each(FEATURED, (m) => m.html.includes('Book my free call') && m.html.indexOf('Book my free call') < m.html.indexOf('What you have now') && (m.html.match(/font:600 16px\/1\.2/g) || []).length === 1 && /book-a-call\?utm_source=email/.test(m.text)), 'once a firm is Featured the call comes first, and it is the only button');
ok(/payment went through/.test(FEATURED['Featured, paid'].text) && !/payment/i.test(FEATURED['Featured, switched on by hand'].html + FEATURED['Featured, switched on by hand'].text), 'a firm switched on by hand is not told about a payment');
{ const g = FEATURED['free week from the admin']; ok(!/your free week/i.test(g.subject + g.html + g.text) && /for free/.test(g.html) && /January 5, 2027/.test(g.html) && /nothing will be charged/.test(g.html), 'free time given by the admin can be any length: it says until when, and that nothing is charged'); }

// ---- after submitting, and after the approval
ok(/I check every firm myself/.test(FIRM.listing.text) && FIRM.listing.html.includes('Hi Jordan,') && FIRM.listing.html.includes('In review') && FIRM.listing.html.includes(`${o}/account/#setup`), 'a firm that was listed is thanked, and offered the setup call');
{ const b = E.listingReceivedEmail(o, { name: 'Owner', firmName, isNew: true, callBooked: true }); ok(!b.html.includes('#setup') && !b.text.includes('#setup') && /call is booked/.test(b.text) && b.text.startsWith('Hi,'), 'the call is left out when it is booked, and nobody is greeted as "Hi Owner"'); }
ok(FIRM.approved.html.includes(`${o}/maple"`) && FIRM.approved.html.includes('images/covers/maple.jpg') && FIRM.approved.html.includes('images/logos/maple.png'), 'the approval shows the firm\'s own logo and cover and links to its page');
ok(!/svg/.test(firmCard({ ...card, logo: 'images/logos/a.svg' })) && firmCard({ ...card, logo: 'images/logos/a.svg' }).includes('>MC<') && initialsOf('Maple Legal LLP') === 'ML', 'a logo that email apps cannot draw becomes the firm\'s initials');
ok(await cardOf({ DB: { prepare() { throw new Error('down'); } } }, 'x') === null && firmCard(null) === '', 'and an email still goes out when the card cannot be read');

// ---- who is emailed, and when
const admin = read('src/routes/admin.js'), account = read('src/routes/account.js'), trial = read('src/lib/trial.js'), ui = read('admin/ui.js');
ok(/changed\.includes\('featured'\) && firm\.featured && status === 'live'/.test(admin) && /paid: false, card/.test(admin), 'switching a live firm to Featured by hand emails the people who manage it');
ok(/gift: source === 'admin'/.test(trial) && /await mailOwners\(env, exec, slug, trialStartedEmail/.test(trial), 'so does a free week, from either side');
ok((account.match(/await thankLister\(/g) || []).length === 2, 'a new listing and a request to manage one are both answered');
ok(/Nobody at this firm manages its page yet/.test(ui) && ['admin/profile-editor.js', 'admin/firm-analytics.js'].every((f) => /toldFirm\(res\.emailed\)/.test(read(f))), 'the admin is told whether anybody at the firm was emailed');

console.log(bad ? `\n${bad} FAILED` : '\nemail checks passed');
process.exit(bad ? 1 : 0);
